const { ChatGoogleGenerativeAI } = require('@langchain/google-genai');
const { z } = require('zod');
const { incidentAnalysisPrompt } = require('../utils/promptTemplate');

const SeverityEnum = z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']);

const IncidentAnalysisSchema = z.object({
  incidentSummary: z.string().describe('Concise, evidence-grounded summary of the incident'),
  overallSeverity: SeverityEnum.describe('Overall incident severity: CRITICAL, HIGH, MEDIUM, or LOW'),
  missingInformation: z
    .array(z.string())
    .default([])
    .describe('Diagnostic data missing from the logs needed to confirm root cause'),
  timeline: z
    .array(
      z.object({
        timestamp: z.string().describe('Exact ISO timestamp from the log evidence or Unknown'),
        event: z.string().describe('Short event headline'),
        severity: SeverityEnum,
        description: z.string().describe('Evidence-based description of the event'),
      })
    )
    .describe('Chronological sequence of key incident events'),
  rootCauses: z
    .array(
      z.object({
        rank: z.number().int().min(1),
        title: z.string(),
        confidence: z.number().min(0).max(100),
        severity: SeverityEnum,
        evidence: z.array(z.string()),
        explanation: z.string(),
        suggestedActions: z.array(z.string()),
      })
    )
    .describe('Ranked AI root-cause hypotheses sorted from highest to lowest confidence'),
  nextSteps: z.array(z.string()).describe('Prioritized debugging actions for the on-call engineer'),
});

function normalizeSeverity(val) {
  if (!val) return 'MEDIUM';
  const upper = String(val).trim().toUpperCase();
  if (upper === 'CRITICAL' || upper === 'FATAL') return 'CRITICAL';
  if (upper === 'HIGH' || upper === 'ERROR') return 'HIGH';
  if (upper === 'MEDIUM' || upper === 'WARN' || upper === 'WARNING') return 'MEDIUM';
  if (upper === 'LOW' || upper === 'INFO' || upper === 'DEBUG') return 'LOW';
  return 'MEDIUM';
}

function normalizeAnalysisPayload(raw) {
  const timeline = Array.isArray(raw.timeline)
    ? raw.timeline.map((item) => ({
        timestamp: String(item.timestamp || 'Unknown'),
        event: String(item.event || 'Observed log event'),
        severity: normalizeSeverity(item.severity),
        description: String(item.description || ''),
      }))
    : [];

  // Ensure chronological order for valid timestamps
  timeline.sort((a, b) => {
    const ta = Date.parse(a.timestamp);
    const tb = Date.parse(b.timestamp);
    if (Number.isNaN(ta) && Number.isNaN(tb)) return 0;
    if (Number.isNaN(ta)) return 1;
    if (Number.isNaN(tb)) return -1;
    return ta - tb;
  });

  const rootCauses = Array.isArray(raw.rootCauses)
    ? [...raw.rootCauses]
        .sort((a, b) => Number(b.confidence || 0) - Number(a.confidence || 0))
        .map((rc, idx) => ({
          rank: idx + 1,
          title: String(rc.title || 'Unclassified incident hypothesis'),
          confidence: Math.max(0, Math.min(100, Math.round(Number(rc.confidence || 50)))),
          hypothesisStatus: 'AI_HYPOTHESIS',
          severity: normalizeSeverity(rc.severity),
          evidence: Array.isArray(rc.evidence) ? rc.evidence.map(String) : [],
          explanation: String(rc.explanation || ''),
          suggestedActions: Array.isArray(rc.suggestedActions) ? rc.suggestedActions.map(String) : [],
        }))
    : [];

  return {
    incidentSummary: String(raw.incidentSummary || 'Incident analysis completed from preprocessed logs.'),
    overallSeverity: normalizeSeverity(raw.overallSeverity),
    missingInformation: Array.isArray(raw.missingInformation) ? raw.missingInformation.map(String) : [],
    timeline,
    rootCauses,
    nextSteps: Array.isArray(raw.nextSteps) ? raw.nextSteps.map(String) : [],
  };
}

function hasValidGeminiApiKey() {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  return Boolean(key && key !== 'your_gemini_api_key_here' && !key.startsWith('REPLACE_'));
}

/**
 * Deterministic fallback analyzer used ONLY when GEMINI_API_KEY is not configured
 * and ALLOW_MOCK_AI !== 'false'. Clearly labeled as mock-fallback in responses and UI.
 */
function generateMockAnalysis(preprocessed, serviceName) {
  const patterns = preprocessed.topErrorPatterns || [];
  const allText = patterns.map((p) => `${p.signature} ${p.representativeExample} ${p.stackTrace || ''}`).join('\n');
  const timelineMilestones = preprocessed.timelineMilestones || [];

  const hypotheses = [];

  if (/(pool|QueuePool|connection timeout|too many connections|max_connections|AcquireTimeout)/i.test(allText)) {
    const dbPatterns = patterns.filter((p) =>
      /(pool|QueuePool|connection|timeout|postgres|mysql|mongo|sql|db)/i.test(p.representativeExample)
    );
    hypotheses.push({
      title: 'Database connection pool exhaustion or upstream DB saturation',
      confidence: 88,
      severity: 'CRITICAL',
      evidence: dbPatterns.slice(0, 3).map((p) => `[${p.level}] ${p.count}x: ${p.representativeExample}`),
      explanation:
        'Preprocessed logs show repeated connection acquisition timeouts and pool saturation errors across the incident window. This pattern indicates workers are waiting on exhausted database connections, though DB server CPU/lock metrics are needed to confirm whether the bottleneck is slow queries or an undersized pool.',
      suggestedActions: [
        'Inspect active DB connections and pg_stat_activity / connection pool utilization metrics',
        'Check for long-running queries or uncommitted transactions holding connections open',
        'Review pool size, acquire timeout, and connection leak safeguards',
      ],
    });
  }

  if (/(deploy|deployed|v\d+\.\d+|release|AttributeError|KeyError|TypeError|ModuleNotFoundError|SchemaValidation|migration)/i.test(
    `${allText}\n${timelineMilestones.map((m) => m.message).join('\n')}`
  )) {
    const deployEvidence = [];
    const deployMilestone = timelineMilestones.find((m) => /(deploy|release|version|started)/i.test(m.message));
    if (deployMilestone) {
      deployEvidence.push(`[INFO @ ${deployMilestone.timestamp}] ${deployMilestone.message}`);
    }
    patterns.slice(0, 2).forEach((p) => {
      deployEvidence.push(`[${p.level}] ${p.count}x: ${p.representativeExample}`);
    });
    hypotheses.push({
      title: 'Regression introduced by recent deployment or configuration/schema change',
      confidence: deployMilestone ? 85 : 70,
      severity: 'HIGH',
      evidence: deployEvidence,
      explanation:
        'Application exceptions and HTTP 500 errors began clustering immediately after a deployment/startup event in the log timeline. Rollback or diff inspection of the deployed release is recommended to confirm.',
      suggestedActions: [
        'Compare the deployed commit/image tag against the previous healthy release',
        'Verify environment variables, feature flags, and database schema migrations',
        'Prepare or execute a canary rollback if error rate remains elevated',
      ],
    });
  }

  if (/(ECONNREFUSED|EHOSTUNREACH|ETIMEDOUT|upstream timed out|502 Bad Gateway|504 Gateway|DNS|ENOTFOUND|network|socket hang up)/i.test(allText)) {
    const netPatterns = patterns.filter((p) =>
      /(ECONNREFUSED|EHOSTUNREACH|ETIMEDOUT|upstream|502|504|DNS|ENOTFOUND|network|socket)/i.test(
        p.representativeExample
      )
    );
    hypotheses.push({
      title: 'Downstream network connectivity failure or upstream service unreachability',
      confidence: 82,
      severity: 'CRITICAL',
      evidence: netPatterns.slice(0, 3).map((p) => `[${p.level}] ${p.count}x: ${p.representativeExample}`),
      explanation:
        'Upstream timeouts, DNS/socket errors, and gateway 502/504 responses indicate packet drops, routing/security-group disruption, or an unresponsive downstream dependency.',
      suggestedActions: [
        'Check upstream pod/service health, readiness probes, and DNS resolution',
        'Inspect VPC/firewall/security group rules and NAT/load-balancer target health',
        'Verify retry/backoff and circuit-breaker configuration on outbound clients',
      ],
    });
  }

  if (hypotheses.length === 0) {
    const top = patterns[0] || preprocessed.topPatterns?.[0];
    hypotheses.push({
      title: top
        ? `Recurring ${top.level} failure in ${top.service}`
        : 'Elevated error rate detected in service logs',
      confidence: 55,
      severity: preprocessed.counts.totalErrors > 0 ? 'HIGH' : 'MEDIUM',
      evidence: patterns.slice(0, 3).map((p) => `[${p.level}] ${p.count}x: ${p.representativeExample}`),
      explanation:
        'Mock analysis grouped the highest-frequency error patterns from the compressed log summary. Live Gemini API analysis will provide deeper semantic correlation when GEMINI_API_KEY is configured.',
      suggestedActions: [
        'Inspect the top deduplicated error pattern and stack trace',
        'Correlate first-occurrence timestamp with recent infrastructure or code changes',
      ],
    });
  }

  // Add a lower-confidence secondary hypothesis if only one exists so ranking UI is meaningful
  if (hypotheses.length === 1) {
    hypotheses.push({
      title: 'Cascading downstream latency or resource contention under load',
      confidence: 42,
      severity: 'MEDIUM',
      evidence: [
        `${preprocessed.counts.totalErrors} total error/critical lines across ${preprocessed.uniqueErrorCount} unique error patterns`,
      ],
      explanation:
        'Secondary possibility: traffic burst or downstream slowdown amplified the primary failure mode. CPU, memory, and request-rate telemetry are needed to evaluate.',
      suggestedActions: [
        'Compare request volume (RPS) and p95 latency before and during the incident window',
      ],
    });
  }

  const timeline = timelineMilestones.slice(0, 12).map((m) => ({
    timestamp: m.timestamp || 'Unknown',
    event: `${m.service}: ${m.marker === 'STATE_CHANGE' ? 'Lifecycle / State Event' : `${m.level} (${m.count}x)`}`,
    severity: normalizeSeverity(m.level),
    description: m.message,
  }));

  const overallSeverity =
    preprocessed.counts.critical > 0 || hypotheses[0].severity === 'CRITICAL'
      ? 'CRITICAL'
      : preprocessed.counts.totalErrors > 0
      ? 'HIGH'
      : preprocessed.counts.warn > 0
      ? 'MEDIUM'
      : 'LOW';

  return normalizeAnalysisPayload({
    incidentSummary: `[Mock SRE Mode — GEMINI_API_KEY not configured] Analyzed ${preprocessed.rawLogLineCount} log lines for ${serviceName}, compressed into ${preprocessed.processedLogLineCount} deduplicated patterns (${preprocessed.compressionPercentage}% compression). Detected ${preprocessed.counts.totalErrors} error/critical events and ${preprocessed.counts.warn} warnings. Top hypothesis: ${hypotheses[0].title}.`,
    overallSeverity,
    missingInformation: [
      'Live Gemini LLM reasoning was skipped because GEMINI_API_KEY is not configured in backend/.env',
      'Infrastructure metrics (CPU, memory, DB active connections, network packet loss) are not included in raw logs',
    ],
    timeline,
    rootCauses: hypotheses.map((h, i) => ({ ...h, rank: i + 1 })),
    nextSteps: [
      'Configure GEMINI_API_KEY in backend/.env to enable live LangChain + Gemini 3.8 Flash analysis',
      ...(hypotheses[0]?.suggestedActions || []),
    ],
  });
}

/**
 * Analyze compressed log summary using LangChain.js + Google Gemini.
 * Falls back to clearly-labeled mock mode ONLY when GEMINI_API_KEY is missing and ALLOW_MOCK_AI=true.
 */
async function analyzeLogsWithGemini(preprocessed, options = {}) {
  const { serviceName = 'unknown-service', timeWindow = 'all' } = options;
  const modelName = (process.env.GEMINI_MODEL || 'gemini-3.8-flash').trim();
  const allowMock = String(process.env.ALLOW_MOCK_AI || 'true').toLowerCase() !== 'false';

  if (!hasValidGeminiApiKey()) {
    if (!allowMock) {
      const err = new Error(
        'GEMINI_API_KEY is not configured on the server and ALLOW_MOCK_AI is disabled.'
      );
      err.statusCode = 503;
      throw err;
    }

    return {
      analysis: generateMockAnalysis(preprocessed, serviceName),
      analysisMode: 'mock-fallback',
      modelUsed: 'mock-sre-heuristic',
      actualUsage: { inputTokens: null, outputTokens: null, totalTokens: null },
    };
  }

  try {
    const llm = new ChatGoogleGenerativeAI({
      apiKey: process.env.GEMINI_API_KEY.trim(),
      model: modelName,
      temperature: 0.1,
      maxRetries: 2,
    });

    const structuredLlm = llm.withStructuredOutput(IncidentAnalysisSchema, {
      includeRaw: true,
    });

    const formattedMessages = await incidentAnalysisPrompt.formatMessages({
      serviceName,
      timeWindow,
      compressedSummary: preprocessed.compressedSummaryText,
    });

    const response = await structuredLlm.invoke(formattedMessages);

    const parsedOutput = response?.parsed || response;
    const rawMsg = response?.raw;
    const usageMetadata = rawMsg?.usage_metadata || rawMsg?.response_metadata?.tokenUsage || null;

    const actualUsage = usageMetadata
      ? {
          inputTokens: usageMetadata.input_tokens ?? usageMetadata.promptTokens ?? null,
          outputTokens: usageMetadata.output_tokens ?? usageMetadata.completionTokens ?? null,
          totalTokens: usageMetadata.total_tokens ?? usageMetadata.totalTokens ?? null,
        }
      : { inputTokens: null, outputTokens: null, totalTokens: null };

    return {
      analysis: normalizeAnalysisPayload(parsedOutput),
      analysisMode: 'gemini-langchain',
      modelUsed: modelName,
      actualUsage,
    };
  } catch (error) {
    const wrapped = new Error(`Gemini AI analysis failed: ${error.message}`);
    wrapped.statusCode = 502;
    wrapped.cause = error;
    throw wrapped;
  }
}

module.exports = {
  IncidentAnalysisSchema,
  analyzeLogsWithGemini,
  generateMockAnalysis,
  hasValidGeminiApiKey,
  normalizeSeverity,
};
