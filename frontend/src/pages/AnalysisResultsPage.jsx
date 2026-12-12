import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  Info,
  ShieldCheck,
  Sparkles,
  Square,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  fetchIncidentById,
  toggleNextStep,
  updateIncidentStatus,
} from '../services/api';
import SeverityBadge from '../components/SeverityBadge';
import StatusBadge from '../components/StatusBadge';

const LOG_BAR_COLORS = {
  CRITICAL: '#ef4444',
  ERROR: '#f97316',
  WARN: '#eab308',
  INFO: '#22c55e',
  DEBUG: '#38bdf8',
};

export default function AnalysisResultsPage() {
  const { id } = useParams();
  const [incident, setIncident] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expandedTimeline, setExpandedTimeline] = useState({});
  const [updatingStatus, setUpdatingStatus] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchIncidentById(id)
      .then((data) => {
        if (active) {
          setIncident(data);
          setError('');
          // Expand first timeline event by default
          if (data?.timeline?.length > 0) {
            setExpandedTimeline({ 0: true });
          }
        }
      })
      .catch((err) => {
        if (active) {
          setError(err.response?.data?.error || 'Failed to load incident analysis.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  async function handleStatusChange(newStatus) {
    setUpdatingStatus(true);
    try {
      const updated = await updateIncidentStatus(incident._id, newStatus);
      setIncident(updated);
    } catch (err) {
      console.error(err);
    } finally {
      setUpdatingStatus(false);
    }
  }

  async function handleToggleStep(idx, currentCompleted) {
    try {
      const updated = await toggleNextStep(incident._id, idx, !currentCompleted);
      setIncident(updated);
    } catch (err) {
      console.error(err);
    }
  }

  function toggleTimelineItem(idx) {
    setExpandedTimeline((prev) => ({ ...prev, [idx]: !prev[idx] }));
  }

  function setAllTimeline(open) {
    const next = {};
    (incident?.timeline || []).forEach((_, idx) => {
      next[idx] = open;
    });
    setExpandedTimeline(next);
  }

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-sm text-slate-400">
        Loading incident report...
      </div>
    );
  }

  if (error || !incident) {
    return (
      <div className="space-y-4">
        <Link
          to="/history"
          className="inline-flex items-center gap-1.5 text-sm text-sky-400 hover:text-sky-300"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Incident History
        </Link>
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-5 text-sm text-red-300">
          {error || 'Incident not found.'}
        </div>
      </div>
    );
  }

  const stats = incident.logStats || {};
  const chartData = [
    { name: 'CRITICAL', count: stats.critical || 0 },
    { name: 'ERROR', count: stats.error || 0 },
    { name: 'WARN', count: stats.warn || 0 },
    { name: 'INFO', count: stats.info || 0 },
    { name: 'DEBUG', count: stats.debug || 0 },
  ];

  const isMockMode = incident.analysisMode === 'mock-fallback';
  const tokenMetrics = incident.tokenMetrics || {};
  const actualUsage = tokenMetrics.actualUsage || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <Link
            to="/history"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-sky-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Incident History
          </Link>
          <h2 className="text-xl font-semibold tracking-tight text-slate-100">
            {incident.incidentName}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <SeverityBadge severity={incident.overallSeverity} />
          <StatusBadge status={incident.status} />
          <select
            aria-label="Update incident status"
            value={incident.status}
            disabled={updatingStatus}
            onChange={(e) => handleStatusChange(e.target.value)}
            className="rounded-md border border-[#334155] bg-[#151c28] px-2.5 py-1 text-xs font-medium text-slate-200 focus:border-sky-500 focus:outline-none"
          >
            <option value="OPEN">OPEN</option>
            <option value="INVESTIGATING">INVESTIGATING</option>
            <option value="RESOLVED">RESOLVED</option>
          </select>
        </div>
      </div>

      {/* Epistemic clarity banner: AI Hypothesis vs Confirmed Cause */}
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-sky-500/30 bg-sky-500/10 p-4 text-xs text-sky-200">
        <div className="flex items-start gap-2.5">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
          <div>
            <p className="font-semibold text-sky-100">
              AI Hypotheses vs. Confirmed Root Causes
            </p>
            <p className="mt-0.5 text-sky-200/80">
              All root causes below are ranked <strong>AI Hypotheses</strong> inferred strictly from
              the compressed log evidence. Verify against infrastructure metrics, traces, or
              deployment diffs before declaring a confirmed cause.
            </p>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium ${
            isMockMode
              ? 'border-yellow-500/40 bg-yellow-500/15 text-yellow-200'
              : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          {isMockMode ? 'Mock Fallback Mode (No API Key)' : `Gemini (${incident.modelUsed})`}
        </span>
      </div>

      {/* 1. Incident Overview */}
      <section className="rounded-xl border border-[#232c3d] bg-[#111827] p-5 sm:p-6">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
          1. Incident Overview
        </h3>
        <p className="mt-3 text-sm leading-relaxed text-slate-200">{incident.incidentSummary}</p>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-lg border border-[#232c3d] bg-[#0b0f17] p-3">
            <p className="text-[11px] uppercase text-slate-400">Service Name</p>
            <p className="mt-1 truncate font-mono text-sm font-medium text-slate-100">
              {incident.serviceName}
            </p>
          </div>
          <div className="rounded-lg border border-[#232c3d] bg-[#0b0f17] p-3">
            <p className="text-[11px] uppercase text-slate-400">Analysis Date</p>
            <p className="mt-1 text-xs font-medium text-slate-100">
              {new Date(incident.createdAt).toLocaleString()}
            </p>
          </div>
          <div className="rounded-lg border border-[#232c3d] bg-[#0b0f17] p-3">
            <p className="text-[11px] uppercase text-slate-400">Total Log Lines</p>
            <p className="mt-1 font-mono text-sm font-medium text-slate-100">
              {incident.rawLogLineCount}
            </p>
          </div>
          <div className="rounded-lg border border-[#232c3d] bg-[#0b0f17] p-3">
            <p className="text-[11px] uppercase text-slate-400">Unique Error Patterns</p>
            <p className="mt-1 font-mono text-sm font-medium text-orange-400">
              {incident.uniqueErrorCount}
            </p>
          </div>
          <div className="rounded-lg border border-[#232c3d] bg-[#0b0f17] p-3">
            <p className="text-[11px] uppercase text-slate-400">Compression</p>
            <p className="mt-1 font-mono text-sm font-medium text-emerald-400">
              {incident.compressionPercentage}%
            </p>
          </div>
          <div className="rounded-lg border border-[#232c3d] bg-[#0b0f17] p-3">
            <p className="text-[11px] uppercase text-slate-400">Est. Token Reduction</p>
            <p className="mt-1 font-mono text-sm font-medium text-sky-400">
              {tokenMetrics.estimatedTokenReductionPercentage ?? 0}%
            </p>
            <p className="mt-0.5 text-[10px] text-slate-500">
              {actualUsage.totalTokens
                ? `Actual AI tokens: ${actualUsage.totalTokens}`
                : `Est: ${tokenMetrics.estimatedRawTokens || 0} → ${tokenMetrics.estimatedCompressedTokens || 0}`}
            </p>
          </div>
        </div>

        {incident.missingInformation?.length > 0 && (
          <div className="mt-4 rounded-lg border border-yellow-500/30 bg-yellow-500/10 p-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-yellow-300">
              <AlertTriangle className="h-4 w-4" />
              Missing Diagnostic Information Identified
            </div>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-yellow-200/85">
              {incident.missingInformation.map((gap, i) => (
                <li key={i}>{gap}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* 2. Incident Timeline */}
      <section className="rounded-xl border border-[#232c3d] bg-[#111827] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
            2. Incident Timeline (Chronological)
          </h3>
          {incident.timeline?.length > 0 && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setAllTimeline(true)}
                className="rounded border border-[#334155] bg-[#151c28] px-2.5 py-1 text-xs text-slate-300 hover:text-white"
              >
                Expand All
              </button>
              <button
                type="button"
                onClick={() => setAllTimeline(false)}
                className="rounded border border-[#334155] bg-[#151c28] px-2.5 py-1 text-xs text-slate-300 hover:text-white"
              >
                Collapse All
              </button>
            </div>
          )}
        </div>

        {!incident.timeline?.length ? (
          <p className="mt-3 text-sm text-slate-400">No chronological events extracted.</p>
        ) : (
          <div className="mt-4 space-y-2.5">
            {incident.timeline.map((item, idx) => {
              const isOpen = Boolean(expandedTimeline[idx]);
              return (
                <div
                  key={idx}
                  className="rounded-lg border border-[#232c3d] bg-[#0b0f17] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => toggleTimelineItem(idx)}
                    className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#151c28]/70"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {isOpen ? (
                        <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                      ) : (
                        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                      )}
                      <span className="inline-flex items-center gap-1.5 font-mono text-xs text-sky-300 shrink-0">
                        <Clock className="h-3.5 w-3.5" />
                        {item.timestamp}
                      </span>
                      <span className="truncate text-sm font-medium text-slate-100">
                        {item.event}
                      </span>
                    </div>
                    <SeverityBadge severity={item.severity} />
                  </button>
                  {isOpen && (
                    <div className="border-t border-[#232c3d] bg-[#111827]/60 px-4 py-3 pl-11 text-xs leading-relaxed text-slate-300">
                      {item.description}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Likely Root Causes */}
      <section className="rounded-xl border border-[#232c3d] bg-[#111827] p-5 sm:p-6">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
          3. Likely Root Causes (Ranked AI Hypotheses)
        </h3>

        <div className="mt-4 space-y-4">
          {(incident.rootCauses || []).map((rc) => (
            <div
              key={rc.rank}
              className="rounded-xl border border-[#232c3d] bg-[#0b0f17] p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-[#1e293b] px-2 py-0.5 font-mono text-xs font-semibold text-sky-300">
                      Rank #{rc.rank}
                    </span>
                    <span className="rounded border border-purple-500/30 bg-purple-500/10 px-2 py-0.5 text-[11px] font-medium text-purple-300">
                      {rc.hypothesisStatus === 'CONFIRMED' ? 'Confirmed Cause' : 'AI Hypothesis (Unconfirmed)'}
                    </span>
                    <SeverityBadge severity={rc.severity} />
                  </div>
                  <h4 className="pt-1 text-base font-semibold text-slate-100">{rc.title}</h4>
                </div>

                <div className="min-w-[140px] text-right">
                  <div className="text-xs text-slate-400">Confidence</div>
                  <div className="font-mono text-lg font-semibold text-sky-400">
                    {rc.confidence}%
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#1e293b]">
                    <div
                      className="h-full rounded-full bg-sky-500"
                      style={{ width: `${Math.min(100, Math.max(0, rc.confidence))}%` }}
                    />
                  </div>
                </div>
              </div>

              <p className="mt-3 text-sm leading-relaxed text-slate-300">{rc.explanation}</p>

              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-lg border border-[#232c3d] bg-[#111827] p-3.5">
                  <h5 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Supporting Log Evidence
                  </h5>
                  {rc.evidence?.length ? (
                    <ul className="mt-2 space-y-1.5 font-mono text-xs text-slate-300">
                      {rc.evidence.map((ev, i) => (
                        <li key={i} className="break-words rounded bg-[#0b0f17] px-2.5 py-1.5 border border-[#1e293b]">
                          {ev}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500">No direct log lines cited.</p>
                  )}
                </div>

                <div className="rounded-lg border border-[#232c3d] bg-[#111827] p-3.5">
                  <h5 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Recommended Investigation Steps
                  </h5>
                  {rc.suggestedActions?.length ? (
                    <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs text-slate-300">
                      {rc.suggestedActions.map((act, i) => (
                        <li key={i}>{act}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500">No actions specified.</p>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 4. Suggested Next Steps */}
      <section className="rounded-xl border border-[#232c3d] bg-[#111827] p-5 sm:p-6">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
            4. Suggested Next Steps
          </h3>
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            {(incident.nextSteps || []).filter((s) => s.completed).length} /{' '}
            {(incident.nextSteps || []).length} completed
          </span>
        </div>

        <div className="mt-4 space-y-2">
          {(incident.nextSteps || []).map((step, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => handleToggleStep(idx, step.completed)}
              className={`flex w-full items-center gap-3 rounded-lg border px-4 py-3 text-left text-sm transition-colors ${
                step.completed
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-slate-400 line-through'
                  : 'border-[#232c3d] bg-[#0b0f17] text-slate-200 hover:border-[#334155]'
              }`}
            >
              {step.completed ? (
                <CheckSquare className="h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <Square className="h-4 w-4 shrink-0 text-slate-500" />
              )}
              <span>{step.text}</span>
            </button>
          ))}
        </div>
      </section>

      {/* 5. Log Statistics */}
      <section className="rounded-xl border border-[#232c3d] bg-[#111827] p-5 sm:p-6">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
          5. Log Statistics &amp; Deduplicated Patterns
        </h3>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-lg border border-[#232c3d] bg-[#0b0f17] p-3">
            <p className="text-[11px] uppercase text-slate-400">Total Logs</p>
            <p className="mt-1 font-mono text-base font-semibold text-slate-100">
              {stats.total ?? incident.rawLogLineCount}
            </p>
          </div>
          <div className="rounded-lg border border-[#232c3d] bg-[#0b0f17] p-3">
            <p className="text-[11px] uppercase text-slate-400">Error Count</p>
            <p className="mt-1 font-mono text-base font-semibold text-red-400">
              {stats.totalErrors ?? (stats.critical || 0) + (stats.error || 0)}
            </p>
          </div>
          <div className="rounded-lg border border-[#232c3d] bg-[#0b0f17] p-3">
            <p className="text-[11px] uppercase text-slate-400">Warning Count</p>
            <p className="mt-1 font-mono text-base font-semibold text-yellow-400">
              {stats.warn ?? 0}
            </p>
          </div>
          <div className="rounded-lg border border-[#232c3d] bg-[#0b0f17] p-3">
            <p className="text-[11px] uppercase text-slate-400">Information Count</p>
            <p className="mt-1 font-mono text-base font-semibold text-emerald-400">
              {stats.info ?? 0}
            </p>
          </div>
          <div className="rounded-lg border border-[#232c3d] bg-[#0b0f17] p-3">
            <p className="text-[11px] uppercase text-slate-400">Unique Patterns</p>
            <p className="mt-1 font-mono text-base font-semibold text-sky-400">
              {incident.uniquePatternCount || incident.processedLogLineCount}
            </p>
          </div>
          <div className="rounded-lg border border-[#232c3d] bg-[#0b0f17] p-3">
            <p className="text-[11px] uppercase text-slate-400">Compression</p>
            <p className="mt-1 font-mono text-base font-semibold text-emerald-400">
              {incident.compressionPercentage}%
            </p>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-5">
          <div className="h-56 lg:col-span-2 rounded-lg border border-[#232c3d] bg-[#0b0f17] p-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: -15, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#232c3d" vertical={false} />
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} tickLine={false} />
                <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#151c28',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    color: '#f1f5f9',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                  {chartData.map((item) => (
                    <Cell key={item.name} fill={LOG_BAR_COLORS[item.name] || '#64748b'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="lg:col-span-3 overflow-x-auto rounded-lg border border-[#232c3d] bg-[#0b0f17]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#232c3d] text-slate-400">
                  <th className="p-3 font-medium">Level</th>
                  <th className="p-3 font-medium">Count</th>
                  <th className="p-3 font-medium">Pattern Example</th>
                  <th className="p-3 font-medium">First / Last Seen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232c3d]">
                {(incident.topPatterns || []).slice(0, 8).map((pat) => (
                  <tr key={pat.patternId} className="hover:bg-[#151c28]/60">
                    <td className="p-3">
                      <SeverityBadge severity={pat.level} />
                    </td>
                    <td className="p-3 font-mono font-semibold text-slate-200">{pat.count}x</td>
                    <td className="p-3 font-mono text-slate-300 max-w-xs truncate" title={pat.representativeExample}>
                      {pat.representativeExample}
                    </td>
                    <td className="p-3 font-mono text-[11px] text-slate-400">
                      <div>{pat.firstOccurrence || 'N/A'}</div>
                      <div className="text-slate-500">{pat.lastOccurrence || 'N/A'}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
