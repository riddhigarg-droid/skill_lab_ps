const { parseLogs } = require('./logParser');

const SEVERITY_WEIGHT = {
  CRITICAL: 5,
  ERROR: 4,
  WARN: 2,
  INFO: 1,
  DEBUG: 0.5,
  UNKNOWN: 1,
};

const NOTABLE_INFO_REGEX =
  /\b(deploy|deployed|deployment|release|version|commit|rollback|restart|restarting|started|shutdown|terminating|sigterm|sigkill|oom|config|migration|pool|circuit|breaker|failover|healthcheck|unhealthy|degraded|connected|disconnected)\b/i;

const TIME_WINDOW_MS = {
  all: null,
  '15m': 15 * 60 * 1000,
  '1h': 60 * 60 * 1000,
  '6h': 6 * 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
};

/**
 * Normalize dynamic tokens (UUIDs, IPs, ports, request IDs, hex pointers, numbers)
 * so recurring error messages cluster cleanly under one pattern signature.
 */
function normalizeMessagePattern(message) {
  if (!message) return '';

  return String(message)
    // Remove embedded ISO timestamps
    .replace(/\b\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?(?:Z|[+-]\d{2}:?\d{2})?\b/g, '<TS>')
    // UUIDs
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi, '<UUID>')
    // IPv4 with optional port
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b/g, '<IP>')
    // URLs / paths with numeric IDs or UUID-like segments
    .replace(/\/[0-9]+(?=\/|\b|\?)/g, '/<NUM>')
    // Key-value request/trace/session/conn/pid IDs
    .replace(
      /\b(request_id|req_id|trace_id|correlation_id|session_id|tx_id|order_id|user_id|client_id|conn_id|pid|tid|worker)=[A-Za-z0-9._-]+/gi,
      '$1=<ID>'
    )
    // Prefixed IDs like req_12345, tx-99881, *5678, #42
    .replace(/\b(?:req|tx|trace|corr|span|job|pod|worker)[_-][A-Za-z0-9]+\b/gi, '<ID>')
    .replace(/(^|\s)\*\d+(?=\s|$)/g, '$1*<NUM>')
    .replace(/#\d+\b/g, '#<NUM>')
    // Hex addresses & long hashes
    .replace(/\b0x[0-9a-f]+\b/gi, '<HEX>')
    .replace(/\b[0-9a-f]{16,}\b/gi, '<HASH>')
    // Durations & byte sizes
    .replace(/\b\d+(?:\.\d+)?\s?(?:ms|s|sec|secs|us|ns|KB|MB|GB|B)\b/gi, '<DURATION_OR_SIZE>')
    // Standalone numbers
    .replace(/\b\d+(?:\.\d+)?\b/g, '<NUM>')
    // Collapse whitespace
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Sanitize untrusted log content before embedding in LLM prompts.
 * Strips ASCII control characters, code fences, and XML delimiter tags.
 */
function sanitizeLogText(text, maxLength = 300) {
  if (!text) return '';
  const cleaned = String(text)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/```/g, "'''")
    .replace(/<\/?UNTRUSTED_LOG_SUMMARY>/gi, '[REDACTED_TAG]')
    .trim();
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, maxLength)}... [truncated]`;
}

function estimateTokens(text) {
  if (!text) return 0;
  return Math.ceil(String(text).length / 4);
}

function filterEntriesByTimeWindow(entries, timeWindow = 'all') {
  const windowMs = TIME_WINDOW_MS[timeWindow];
  if (!windowMs) return entries;

  const timestamps = entries
    .map((e) => (e.timestamp ? Date.parse(e.timestamp) : NaN))
    .filter((t) => !Number.isNaN(t));

  if (timestamps.length === 0) return entries;

  const maxTs = Math.max(...timestamps);
  const cutoff = maxTs - windowMs;

  return entries.filter((entry) => {
    if (!entry.timestamp) return true;
    const t = Date.parse(entry.timestamp);
    return Number.isNaN(t) || t >= cutoff;
  });
}

/**
 * Core modular log preprocessing pipeline.
 * Deduplicates and groups log patterns while preserving frequency counts,
 * first/last occurrence timestamps, stack traces, and chronological timeline markers.
 */
function preprocessLogs(rawText, options = {}) {
  const {
    serviceName = 'unknown-service',
    timeWindow = 'all',
    topN = 15,
  } = options;

  const { entries: parsedEntries, rawLineCount } = parseLogs(rawText, serviceName);
  const entries = filterEntriesByTimeWindow(parsedEntries, timeWindow);

  const counts = {
    total: entries.length,
    rawTotal: rawLineCount,
    critical: 0,
    error: 0,
    warn: 0,
    info: 0,
    debug: 0,
    unknown: 0,
  };

  const patternMap = new Map();
  const stackTraceMap = new Map();
  const detectedServicesSet = new Set();
  const timestampedEntries = [];

  for (const entry of entries) {
    const lvl = entry.level || 'UNKNOWN';
    if (lvl === 'CRITICAL') counts.critical += 1;
    else if (lvl === 'ERROR') counts.error += 1;
    else if (lvl === 'WARN') counts.warn += 1;
    else if (lvl === 'INFO') counts.info += 1;
    else if (lvl === 'DEBUG') counts.debug += 1;
    else counts.unknown += 1;

    if (entry.service && entry.service !== 'unknown-service') {
      detectedServicesSet.add(entry.service);
    }
    if (entry.timestamp) {
      timestampedEntries.push(entry);
    }

    const normalizedSignature = sanitizeLogText(normalizeMessagePattern(entry.message), 220);
    const groupKey = `${lvl}::${entry.service}::${normalizedSignature}`;

    if (!patternMap.has(groupKey)) {
      patternMap.set(groupKey, {
        patternId: `PAT-${patternMap.size + 1}`,
        level: lvl,
        service: entry.service,
        signature: normalizedSignature,
        count: 0,
        firstOccurrence: entry.timestamp || null,
        lastOccurrence: entry.timestamp || null,
        firstLineNumber: entry.lineNumber,
        lastLineNumber: entry.lineNumber,
        representativeExample: sanitizeLogText(entry.message, 400),
        stackTrace: entry.stackTraceLines.length
          ? sanitizeLogText(entry.stackTraceLines.slice(0, 12).join('\n'), 1200)
          : null,
      });
    }

    const group = patternMap.get(groupKey);
    group.count += 1;
    group.lastLineNumber = entry.lineNumber;

    if (entry.timestamp) {
      if (!group.firstOccurrence || entry.timestamp < group.firstOccurrence) {
        group.firstOccurrence = entry.timestamp;
      }
      if (!group.lastOccurrence || entry.timestamp > group.lastOccurrence) {
        group.lastOccurrence = entry.timestamp;
      }
    }

    if (!group.stackTrace && entry.stackTraceLines.length > 0) {
      group.stackTrace = sanitizeLogText(entry.stackTraceLines.slice(0, 12).join('\n'), 1200);
    }

    // Deduplicate extracted stack traces
    if (entry.stackTraceLines.length > 0) {
      const traceText = sanitizeLogText(entry.stackTraceLines.slice(0, 15).join('\n'), 1500);
      const traceSignature = normalizeMessagePattern(entry.stackTraceLines[entry.stackTraceLines.length - 1]);
      if (!stackTraceMap.has(traceSignature)) {
        stackTraceMap.set(traceSignature, {
          exceptionSummary: sanitizeLogText(entry.stackTraceLines[entry.stackTraceLines.length - 1], 240),
          count: 0,
          firstOccurrence: entry.timestamp || null,
          lastOccurrence: entry.timestamp || null,
          trace: traceText,
        });
      }
      const st = stackTraceMap.get(traceSignature);
      st.count += 1;
      if (entry.timestamp) {
        if (!st.firstOccurrence || entry.timestamp < st.firstOccurrence) st.firstOccurrence = entry.timestamp;
        if (!st.lastOccurrence || entry.timestamp > st.lastOccurrence) st.lastOccurrence = entry.timestamp;
      }
    }
  }

  const allPatterns = Array.from(patternMap.values());
  const errorAndWarnPatterns = allPatterns.filter((p) =>
    ['CRITICAL', 'ERROR', 'WARN'].includes(p.level)
  );
  const errorOnlyPatterns = allPatterns.filter((p) => ['CRITICAL', 'ERROR'].includes(p.level));

  // Rank patterns by severity weight and log frequency
  const rankedPatterns = [...allPatterns].sort((a, b) => {
    const scoreA = (SEVERITY_WEIGHT[a.level] || 1) * Math.log2(a.count + 1);
    const scoreB = (SEVERITY_WEIGHT[b.level] || 1) * Math.log2(b.count + 1);
    if (scoreB !== scoreA) return scoreB - scoreA;
    return b.count - a.count;
  });

  const topPatterns = rankedPatterns.slice(0, topN);
  const topErrorPatterns = [...errorAndWarnPatterns]
    .sort((a, b) => {
      const scoreA = (SEVERITY_WEIGHT[a.level] || 1) * (a.count + 1);
      const scoreB = (SEVERITY_WEIGHT[b.level] || 1) * (b.count + 1);
      return scoreB - scoreA;
    })
    .slice(0, topN);

  // Build chronological timeline markers:
  // include first occurrence of every top error/warn pattern, last occurrence if repeated,
  // plus notable INFO lifecycle events (deployments, restarts, config changes).
  const timelineEvents = [];
  const seenTimelineKeys = new Set();

  for (const pat of topErrorPatterns) {
    if (pat.firstOccurrence) {
      const firstKey = `first::${pat.patternId}`;
      if (!seenTimelineKeys.has(firstKey)) {
        seenTimelineKeys.add(firstKey);
        timelineEvents.push({
          timestamp: pat.firstOccurrence,
          level: pat.level,
          service: pat.service,
          patternId: pat.patternId,
          marker: 'FIRST_SEEN',
          count: pat.count,
          message: sanitizeLogText(pat.representativeExample, 140),
        });
      }
      if (pat.count > 1 && pat.lastOccurrence && pat.lastOccurrence !== pat.firstOccurrence) {
        timelineEvents.push({
          timestamp: pat.lastOccurrence,
          level: pat.level,
          service: pat.service,
          patternId: pat.patternId,
          marker: 'LAST_SEEN',
          count: pat.count,
          message: `${pat.patternId} (${pat.count}x)`,
        });
      }
    }
  }

  for (const pat of allPatterns) {
    if (pat.level === 'INFO' && NOTABLE_INFO_REGEX.test(pat.representativeExample)) {
      timelineEvents.push({
        timestamp: pat.firstOccurrence || 'unknown-time',
        level: 'INFO',
        service: pat.service,
        patternId: pat.patternId,
        marker: 'STATE_CHANGE',
        count: pat.count,
        message: sanitizeLogText(pat.representativeExample, 140),
      });
    }
  }

  timelineEvents.sort((a, b) => {
    if (a.timestamp === 'unknown-time') return 1;
    if (b.timestamp === 'unknown-time') return -1;
    return a.timestamp.localeCompare(b.timestamp);
  });

  const compactTimeline = timelineEvents.slice(0, 40);

  // Time range calculation
  const sortedTimestamps = timestampedEntries
    .map((e) => e.timestamp)
    .sort((a, b) => a.localeCompare(b));
  const firstTimestamp = sortedTimestamps[0] || null;
  const lastTimestamp = sortedTimestamps[sortedTimestamps.length - 1] || null;
  const durationSeconds =
    firstTimestamp && lastTimestamp
      ? Math.max(0, Math.round((Date.parse(lastTimestamp) - Date.parse(firstTimestamp)) / 1000))
      : 0;

  const extractedStackTraces = Array.from(stackTraceMap.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  // Compressed Log Records = unique deduplicated pattern groups kept in summary (topPatterns)
  // Wait: if total patterns <= topN, compressed records = allPatterns.length.
  const compressedRecordCount = topPatterns.length;
  const baselineLines = entries.length > 0 ? entries.length : rawLineCount;
  const rawCompression =
    baselineLines > 0 ? ((baselineLines - compressedRecordCount) / baselineLines) * 100 : 0;
  const compressionPercentage = Number(Math.max(0, Math.min(100, rawCompression)).toFixed(2));

  const compressedSummaryObject = {
    service: serviceName,
    detectedServices: Array.from(detectedServicesSet),
    timeWindow,
    timeRange: { firstTimestamp, lastTimestamp, durationSeconds },
    stats: {
      rawLines: baselineLines,
      compressedRecords: compressedRecordCount,
      compressionPct: compressionPercentage,
      uniquePatterns: allPatterns.length,
      uniqueErrors: errorOnlyPatterns.length,
      levels: {
        CRITICAL: counts.critical,
        ERROR: counts.error,
        WARN: counts.warn,
        INFO: counts.info,
        DEBUG: counts.debug,
      },
    },
    timeline: compactTimeline.map(
      (m) =>
        `${m.timestamp} | ${m.level} | ${m.service} | ${m.marker} (${m.count}x) | ${
          m.marker === 'LAST_SEEN' ? m.patternId : sanitizeLogText(m.message, 110)
        }`
    ),
    patterns: topPatterns.map((p, idx) => {
      const entry = {
        id: p.patternId,
        lvl: p.level,
        svc: p.service,
        n: p.count,
        first: p.firstOccurrence,
        last: p.lastOccurrence,
        sig: sanitizeLogText(p.signature, 160),
      };
      if (idx < 3 && p.count > 1 && p.representativeExample !== p.signature) {
        entry.ex = sanitizeLogText(p.representativeExample, 160);
      }
      return entry;
    }),
    traces: extractedStackTraces.map((t) => ({
      ex: t.exceptionSummary,
      n: t.count,
      trace: sanitizeLogText(t.trace, 600),
    })),
  };

  const compressedSummaryText = JSON.stringify(compressedSummaryObject);

  const estimatedRawTokens = estimateTokens(rawText);
  const estimatedCompressedTokens = estimateTokens(compressedSummaryText);
  const tokenReductionPct =
    estimatedRawTokens > 0
      ? ((estimatedRawTokens - estimatedCompressedTokens) / estimatedRawTokens) * 100
      : 0;

  return {
    rawLogLineCount: baselineLines,
    totalInputLines: rawLineCount,
    processedLogLineCount: compressedRecordCount,
    uniquePatternCount: allPatterns.length,
    uniqueErrorCount: errorOnlyPatterns.length,
    uniqueErrorAndWarnCount: errorAndWarnPatterns.length,
    compressionPercentage,
    tokenMetrics: {
      estimatedRawTokens,
      estimatedCompressedTokens,
      estimatedTokenReductionPercentage: Number(Math.max(0, Math.min(100, tokenReductionPct)).toFixed(2)),
      isEstimated: true,
    },
    counts: {
      total: baselineLines,
      critical: counts.critical,
      error: counts.error,
      totalErrors: counts.critical + counts.error,
      warn: counts.warn,
      info: counts.info,
      debug: counts.debug,
      unknown: counts.unknown,
    },
    timeRange: {
      firstTimestamp,
      lastTimestamp,
      durationSeconds,
    },
    detectedServices: Array.from(detectedServicesSet),
    topPatterns,
    topErrorPatterns,
    timelineMilestones: compactTimeline,
    extractedStackTraces,
    compressedSummaryObject,
    compressedSummaryText,
  };
}

module.exports = {
  normalizeMessagePattern,
  sanitizeLogText,
  estimateTokens,
  filterEntriesByTimeWindow,
  preprocessLogs,
};
