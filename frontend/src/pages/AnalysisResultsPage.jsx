import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Square,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  fetchDashboardStats,
  fetchIncidentById,
  fetchIncidents,
  toggleNextStep,
  updateIncidentStatus,
} from '../services/api';
import SeverityBadge from '../components/SeverityBadge';
import StatusBadge from '../components/StatusBadge';
import { toIncidentSlug } from '../utils/formatters';

const LOG_BAR_COLORS = {
  CRIT: '#ff5c5c',
  ERROR: '#ff9340',
  WARN: '#facc15',
  INFO: '#9ca3af',
  DEBUG: '#4b5563',
};

export default function AnalysisResultsPage() {
  const { id } = useParams();
  const [incident, setIncident] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expandedTimeline, setExpandedTimeline] = useState({});
  const [selectedStatus, setSelectedStatus] = useState('OPEN');
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [showResolveConfirm, setShowResolveConfirm] = useState(false);
  const [statusToast, setStatusToast] = useState('');
  const [statusError, setStatusError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchIncidentById(id)
      .then((data) => {
        if (active) {
          setIncident(data);
          setSelectedStatus(data?.status || 'OPEN');
          setError('');
          if (data?.timeline?.length > 0) {
            setExpandedTimeline({ 0: true });
          }
        }
      })
      .catch((err) => {
        if (active) {
          setError(err.response?.data?.error || 'failed to load incident analysis.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    if (!statusToast) return undefined;
    const timer = setTimeout(() => setStatusToast(''), 3500);
    return () => clearTimeout(timer);
  }, [statusToast]);

  async function commitStatusUpdate(nextStatus) {
    setUpdatingStatus(true);
    setStatusError('');
    setStatusToast('');
    try {
      const updated = await updateIncidentStatus(incident._id, nextStatus);
      setIncident(updated);
      setSelectedStatus(updated.status);
      setShowResolveConfirm(false);
      setStatusToast(`Status updated to ${updated.status}`);

      // Refresh incident history and dashboard stats in background
      Promise.all([fetchDashboardStats(), fetchIncidents()]).catch(() => {});
      window.dispatchEvent(new CustomEvent('incident-status-updated', { detail: updated }));
    } catch (err) {
      setStatusError(
        err.response?.data?.error || err.message || 'Failed to update incident status.'
      );
    } finally {
      setUpdatingStatus(false);
    }
  }

  function handleStatusUpdateClick() {
    if (!incident || selectedStatus === incident.status) return;
    setStatusError('');
    if (selectedStatus === 'RESOLVED') {
      setShowResolveConfirm(true);
      return;
    }
    commitStatusUpdate(selectedStatus);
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
      <div className="flex min-h-[45vh] items-center justify-center text-xs text-[#8a998f]">
        <span className="mr-2 text-[#a3e635]">$</span> loading incident report...
      </div>
    );
  }

  if (error || !incident) {
    return (
      <div className="space-y-4">
        <Link to="/history" className="text-xs text-[#a3e635] hover:underline">
          &larr; cd /history
        </Link>
        <div className="rounded-[6px] border border-[#ff5c5c]/40 bg-[#ff5c5c]/10 p-4 text-xs text-[#ff5c5c]">
          [ERR] {error || 'incident not found.'}
        </div>
      </div>
    );
  }

  const stats = incident.logStats || {};
  const chartData = [
    { level: 'CRIT', count: stats.critical || 0 },
    { level: 'ERROR', count: stats.error || 0 },
    { level: 'WARN', count: stats.warn || 0 },
    { level: 'INFO', count: stats.info || 0 },
    { level: 'DEBUG', count: stats.debug || 0 },
  ];
  const maxChartVal = Math.max(1, ...chartData.map((d) => d.count));

  const isMockMode = incident.analysisMode === 'mock-fallback';
  const tokenMetrics = incident.tokenMetrics || {};
  const actualUsage = tokenMetrics.actualUsage || {};
  const slug = toIncidentSlug(incident.incidentName, incident.serviceName);

  return (
    <div className="space-y-3.5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 py-[6px]">
        <div>
          <Link to="/history" className="text-xs text-[#68786d] hover:text-[#a3e635]">
            &larr; cd /history
          </Link>
          <h2 className="mt-0.5 text-base font-semibold tracking-tight text-[#e5ece7] sm:text-lg">
            <span className="text-[#a3e635]">$</span> ops --inspect {slug}
            <span className="terminal-cursor" aria-hidden="true" />
          </h2>
          <p className="mt-0.5 text-xs text-[#68786d]">// {incident.incidentName}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SeverityBadge severity={incident.overallSeverity} />
          <StatusBadge status={incident.status} />
          <select
            aria-label="Select incident status"
            value={selectedStatus}
            disabled={updatingStatus}
            onChange={(e) => {
              setStatusError('');
              setSelectedStatus(e.target.value);
            }}
            className="rounded-[4px] border border-[#2c3a30] bg-[#101512] px-2.5 py-1 text-xs text-[#e5ece7] focus:border-[#a3e635] focus:outline-none disabled:opacity-50"
          >
            <option value="OPEN">OPEN</option>
            <option value="INVESTIGATING">INVESTIGATING</option>
            <option value="RESOLVED">RESOLVED</option>
          </select>
          <button
            type="button"
            disabled={updatingStatus || selectedStatus === incident.status}
            onClick={handleStatusUpdateClick}
            className="rounded-[4px] bg-[#a3e635] px-3 py-1 text-xs font-semibold text-[#090c0a] hover:bg-[#b7f052] disabled:cursor-not-allowed disabled:opacity-45 transition-colors"
          >
            {updatingStatus ? 'Updating...' : 'Update Status'}
          </button>
        </div>
      </div>

      {statusError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-[4px] border border-[#ff5c5c]/40 bg-[#ff5c5c]/10 px-3.5 py-2 text-xs text-[#ff5c5c]"
        >
          <span>[ERR] {statusError}</span>
          <button
            type="button"
            onClick={() => setStatusError('')}
            aria-label="Dismiss error"
            className="text-[#ff5c5c]/80 hover:text-[#ff5c5c]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {statusToast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-3 rounded-[6px] border border-[#a3e635]/50 bg-[#101512] px-4 py-2.5 text-xs font-medium text-[#a3e635] shadow-lg"
        >
          <span>[OK] {statusToast}</span>
          <button
            type="button"
            onClick={() => setStatusToast('')}
            aria-label="Dismiss toast"
            className="text-[#8a998f] hover:text-[#e5ece7]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {showResolveConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="resolve-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4"
        >
          <div className="w-full max-w-md rounded-[6px] border border-[#2c3a30] bg-[#101512] p-5 shadow-2xl">
            <h3 id="resolve-confirm-title" className="text-sm font-semibold text-[#e5ece7]">
              <span className="text-[#a3e635]">$</span> confirm --resolve
            </h3>
            <p className="mt-2 font-sans text-xs leading-relaxed text-[#9ca3af]">
              Are you sure you want to mark{' '}
              <span className="font-mono text-[#e5ece7]">{slug}</span> as{' '}
              <span className="font-mono font-semibold text-[#a3e635]">RESOLVED</span>? Incident
              severity ({incident.overallSeverity}) will remain unchanged.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() => setShowResolveConfirm(false)}
                className="rounded-[4px] border border-[#2c3a30] bg-[#0b0f0d] px-3 py-1.5 text-xs text-[#c7d4cb] hover:border-[#3d5243]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() => commitStatusUpdate('RESOLVED')}
                className="rounded-[4px] bg-[#a3e635] px-3.5 py-1.5 text-xs font-semibold text-[#090c0a] hover:bg-[#b7f052] disabled:opacity-50"
              >
                {updatingStatus ? 'Updating...' : 'Confirm Resolve'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dashed Epistemic Banner: AI Hypothesis vs Confirmed */}
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-[6px] border border-dashed border-[#2c3a30] bg-[#0b0f0d] p-4 text-xs">
        <div className="space-y-1 max-w-3xl">
          <p className="font-semibold text-[#a3e635]">
            // ai_hypotheses != confirmed_causes
          </p>
          <p className="font-sans text-xs leading-relaxed text-[#9ca3af]">
            Root causes below are ranked AI hypotheses inferred strictly from compressed log
            evidence. Verify with infrastructure telemetry, traces, or deployment diffs before
            confirming.
          </p>
        </div>
        <span
          className={`rounded-[4px] border px-2.5 py-1 text-[11px] font-medium ${
            isMockMode
              ? 'border-[#facc15]/40 bg-[#facc15]/10 text-[#facc15]'
              : 'border-[#a3e635]/40 bg-[#a3e635]/10 text-[#a3e635]'
          }`}
        >
          {isMockMode ? 'mode=mock-fallback' : `model=${incident.modelUsed}`}
        </span>
      </div>

      {/* 1. Incident Overview */}
      <section className="rounded-[6px] border border-[#1f2a22] bg-[#101512] p-4 sm:p-5">
        <h3 className="text-xs font-semibold text-[#8a998f]">// 01 incident_overview</h3>
        <p className="mt-2.5 font-sans text-sm leading-relaxed text-[#e5ece7]">
          {incident.incidentSummary}
        </p>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-[4px] border border-[#1f2a22] bg-[#0b0f0d] p-3">
            <p className="text-[11px] text-[#68786d]">service</p>
            <p className="mt-1 truncate text-xs font-semibold text-[#e5ece7]">
              {incident.serviceName}
            </p>
          </div>
          <div className="rounded-[4px] border border-[#1f2a22] bg-[#0b0f0d] p-3">
            <p className="text-[11px] text-[#68786d]">analyzed_at</p>
            <p className="mt-1 text-[11px] text-[#c7d4cb]">
              {new Date(incident.createdAt).toLocaleString()}
            </p>
          </div>
          <div className="rounded-[4px] border border-[#1f2a22] bg-[#0b0f0d] p-3">
            <p className="text-[11px] text-[#68786d]">lines_in</p>
            <p className="mt-1 text-sm font-semibold text-[#e5ece7]">
              {incident.rawLogLineCount}
            </p>
          </div>
          <div className="rounded-[4px] border border-[#1f2a22] bg-[#0b0f0d] p-3">
            <p className="text-[11px] text-[#68786d]">unique_errors</p>
            <p className="mt-1 text-sm font-semibold text-[#ff9340]">
              {incident.uniqueErrorCount}
            </p>
          </div>
          <div className="rounded-[4px] border border-[#1f2a22] bg-[#0b0f0d] p-3">
            <p className="text-[11px] text-[#68786d]">compression</p>
            <p className="mt-1 text-sm font-semibold text-[#a3e635]">
              {incident.compressionPercentage}%
            </p>
          </div>
          <div className="rounded-[4px] border border-[#1f2a22] bg-[#0b0f0d] p-3">
            <p className="text-[11px] text-[#68786d]">est_token_saved</p>
            <p className="mt-1 text-sm font-semibold text-[#a3e635]">
              {tokenMetrics.estimatedTokenReductionPercentage ?? 0}%
            </p>
            <p className="mt-0.5 text-[10px] text-[#68786d]">
              {actualUsage.totalTokens
                ? `actual=${actualUsage.totalTokens}`
                : `${tokenMetrics.estimatedRawTokens || 0}->${tokenMetrics.estimatedCompressedTokens || 0}`}
            </p>
          </div>
        </div>

        {incident.missingInformation?.length > 0 && (
          <div className="mt-4 rounded-[4px] border border-[#facc15]/35 bg-[#facc15]/5 p-3.5 text-xs">
            <p className="font-semibold text-[#facc15]">[WARN] missing_diagnostic_context</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 font-sans text-xs text-[#e5ece7]/85">
              {incident.missingInformation.map((gap, i) => (
                <li key={i}>{gap}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* 2. Incident Timeline */}
      <section className="rounded-[6px] border border-[#1f2a22] bg-[#101512] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-[#8a998f]">
            // 02 incident_timeline (chronological)
          </h3>
          {incident.timeline?.length > 0 && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setAllTimeline(true)}
                className="rounded-[4px] border border-[#2c3a30] bg-[#0b0f0d] px-2.5 py-1 text-[11px] text-[#c7d4cb] hover:border-[#a3e635]/50 hover:text-[#a3e635]"
              >
                expand --all
              </button>
              <button
                type="button"
                onClick={() => setAllTimeline(false)}
                className="rounded-[4px] border border-[#2c3a30] bg-[#0b0f0d] px-2.5 py-1 text-[11px] text-[#c7d4cb] hover:border-[#a3e635]/50 hover:text-[#a3e635]"
              >
                collapse --all
              </button>
            </div>
          )}
        </div>

        {!incident.timeline?.length ? (
          <p className="mt-3 text-xs text-[#68786d]">// no chronological events extracted.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {incident.timeline.map((item, idx) => {
              const isOpen = Boolean(expandedTimeline[idx]);
              return (
                <div
                  key={idx}
                  className="overflow-hidden rounded-[4px] border border-[#1a241d] bg-[#0b0f0d]"
                >
                  <button
                    type="button"
                    onClick={() => toggleTimelineItem(idx)}
                    className="flex w-full flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-left text-xs hover:bg-[#141b17]"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {isOpen ? (
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#a3e635]" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#68786d]" />
                      )}
                      <span className="shrink-0 text-[11px] text-[#68786d]">{item.timestamp}</span>
                      <SeverityBadge severity={item.severity} compact />
                      <span className="truncate font-medium text-[#e5ece7]">{item.event}</span>
                    </div>
                  </button>
                  {isOpen && (
                    <div className="border-t border-[#1a241d] bg-[#090c0a] px-4 py-2.5 pl-9 font-sans text-xs leading-relaxed text-[#9ca3af]">
                      {item.description}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Likely Root Causes (Dashed AI Cards) */}
      <section className="rounded-[6px] border border-[#1f2a22] bg-[#101512] p-4 sm:p-5">
        <h3 className="text-xs font-semibold text-[#8a998f]">
          // 03 root_causes (ranked AI hypotheses)
        </h3>

        <div className="mt-3 space-y-4">
          {(incident.rootCauses || []).map((rc) => (
            <div
              key={rc.rank}
              className="rounded-[6px] border border-dashed border-[#2c3a30] bg-[#0b0f0d] p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="rounded-[4px] border border-[#2c3a30] bg-[#141b17] px-2 py-0.5 font-semibold text-[#a3e635]">
                      rank=#{rc.rank}
                    </span>
                    <span className="rounded-[4px] border border-[#facc15]/35 bg-[#facc15]/10 px-2 py-0.5 text-[#facc15]">
                      {rc.hypothesisStatus === 'CONFIRMED' ? 'CONFIRMED' : 'AI_HYPOTHESIS'}
                    </span>
                    <SeverityBadge severity={rc.severity} compact />
                  </div>
                  <h4 className="pt-0.5 text-sm font-semibold text-[#e5ece7] sm:text-base">
                    <span className="text-[#a3e635]">hypothesis:</span> {rc.title}
                  </h4>
                </div>

                <div className="min-w-[140px] text-right">
                  <div className="text-[11px] text-[#68786d]">
                    confidence={(Number(rc.confidence || 0) / 100).toFixed(2)} ({rc.confidence}%)
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-[2px] bg-[#1a241d]">
                    <div
                      className="h-full bg-[#a3e635]"
                      style={{ width: `${Math.min(100, Math.max(0, rc.confidence))}%` }}
                    />
                  </div>
                </div>
              </div>

              <p className="mt-3 font-sans text-sm leading-relaxed text-[#c7d4cb]">
                {rc.explanation}
              </p>

              <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded-[4px] border border-[#1f2a22] bg-[#090c0a] p-3">
                  <h5 className="text-[11px] text-[#8a998f]">// supporting_evidence</h5>
                  {rc.evidence?.length ? (
                    <ul className="mt-2 space-y-1.5 text-[11px] text-[#c7d4cb]">
                      {rc.evidence.map((ev, i) => (
                        <li
                          key={i}
                          className="break-words rounded-[4px] border border-[#1a241d] bg-[#0d110f] px-2.5 py-1.5"
                        >
                          {ev}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-xs text-[#68786d]">// none cited</p>
                  )}
                </div>

                <div className="rounded-[4px] border border-[#1f2a22] bg-[#090c0a] p-3">
                  <h5 className="text-[11px] text-[#8a998f]">// investigate_next</h5>
                  {rc.suggestedActions?.length ? (
                    <ul className="mt-2 space-y-1.5 font-sans text-xs text-[#c7d4cb]">
                      {rc.suggestedActions.map((act, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="font-mono text-[#a3e635]">&gt;</span>
                          <span>{act}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-xs text-[#68786d]">// none specified</p>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 4. Suggested Next Steps */}
      <section className="rounded-[6px] border border-[#1f2a22] bg-[#101512] p-4 sm:p-5">
        <div className="flex items-center justify-between text-xs">
          <h3 className="font-semibold text-[#8a998f]">// 04 suggested_next_steps</h3>
          <span className="text-[#a3e635]">
            done={(incident.nextSteps || []).filter((s) => s.completed).length}/
            {(incident.nextSteps || []).length}
          </span>
        </div>

        <div className="mt-3 space-y-2">
          {(incident.nextSteps || []).map((step, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => handleToggleStep(idx, step.completed)}
              className={`flex w-full items-center gap-3 rounded-[4px] border px-3.5 py-2.5 text-left text-xs transition-colors ${
                step.completed
                  ? 'border-[#a3e635]/35 bg-[#a3e635]/10 text-[#68786d] line-through'
                  : 'border-[#1a241d] bg-[#0b0f0d] text-[#e5ece7] hover:border-[#2c3a30]'
              }`}
            >
              {step.completed ? (
                <CheckSquare className="h-4 w-4 shrink-0 text-[#a3e635]" />
              ) : (
                <Square className="h-4 w-4 shrink-0 text-[#68786d]" />
              )}
              <span className="font-sans text-xs sm:text-sm">{step.text}</span>
            </button>
          ))}
        </div>
      </section>

      {/* 5. Log Statistics */}
      <section className="rounded-[6px] border border-[#1f2a22] bg-[#101512] p-4 sm:p-5">
        <h3 className="text-xs font-semibold text-[#8a998f]">
          // 05 log_statistics &amp; deduplicated_patterns
        </h3>

        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-[4px] border border-[#1f2a22] bg-[#0b0f0d] p-3">
            <p className="text-[11px] text-[#68786d]">total_logs</p>
            <p className="mt-1 text-base font-semibold text-[#e5ece7]">
              {stats.total ?? incident.rawLogLineCount}
            </p>
          </div>
          <div className="rounded-[4px] border border-[#1f2a22] bg-[#0b0f0d] p-3">
            <p className="text-[11px] text-[#68786d]">error_count</p>
            <p className="mt-1 text-base font-semibold text-[#ff9340]">
              {stats.totalErrors ?? (stats.critical || 0) + (stats.error || 0)}
            </p>
          </div>
          <div className="rounded-[4px] border border-[#1f2a22] bg-[#0b0f0d] p-3">
            <p className="text-[11px] text-[#68786d]">warn_count</p>
            <p className="mt-1 text-base font-semibold text-[#facc15]">{stats.warn ?? 0}</p>
          </div>
          <div className="rounded-[4px] border border-[#1f2a22] bg-[#0b0f0d] p-3">
            <p className="text-[11px] text-[#68786d]">info_count</p>
            <p className="mt-1 text-base font-semibold text-[#9ca3af]">{stats.info ?? 0}</p>
          </div>
          <div className="rounded-[4px] border border-[#1f2a22] bg-[#0b0f0d] p-3">
            <p className="text-[11px] text-[#68786d]">unique_patterns</p>
            <p className="mt-1 text-base font-semibold text-[#e5ece7]">
              {incident.uniquePatternCount || incident.processedLogLineCount}
            </p>
          </div>
          <div className="rounded-[4px] border border-[#1f2a22] bg-[#0b0f0d] p-3">
            <p className="text-[11px] text-[#68786d]">compression</p>
            <p className="mt-1 text-base font-semibold text-[#a3e635]">
              {incident.compressionPercentage}%
            </p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="h-52 rounded-[4px] border border-[#1f2a22] bg-[#0b0f0d] p-3 lg:col-span-5">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                layout="vertical"
                margin={{ top: 4, right: 32, left: 4, bottom: 4 }}
                barCategoryGap="26%"
              >
                <XAxis type="number" hide domain={[0, maxChartVal]} />
                <YAxis
                  type="category"
                  dataKey="level"
                  width={56}
                  axisLine={false}
                  tickLine={false}
                  tick={({ x, y, payload }) => (
                    <text
                      x={x - 6}
                      y={y + 4}
                      textAnchor="end"
                      fill={LOG_BAR_COLORS[payload.value] || '#9ca3af'}
                      fontSize={11}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {payload.value}
                    </text>
                  )}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(163, 230, 53, 0.05)' }}
                  contentStyle={{
                    backgroundColor: '#0d110f',
                    borderColor: '#2c3a30',
                    borderRadius: '4px',
                    color: '#e5ece7',
                    fontSize: '12px',
                    fontFamily: 'JetBrains Mono, monospace',
                  }}
                />
                <Bar
                  dataKey="count"
                  radius={[3, 3, 3, 3]}
                  minPointSize={4}
                  background={{ fill: '#151c18', radius: 3 }}
                >
                  {chartData.map((item) => (
                    <Cell key={item.level} fill={LOG_BAR_COLORS[item.level] || '#9ca3af'} />
                  ))}
                  <LabelList
                    dataKey="count"
                    position="right"
                    fill="#c7d4cb"
                    fontSize={11}
                    fontFamily="JetBrains Mono, monospace"
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="overflow-x-auto rounded-[4px] border border-[#1f2a22] bg-[#0b0f0d] lg:col-span-7">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#1f2a22] text-[11px] text-[#68786d]">
                  <th className="p-2.5 font-medium">lvl</th>
                  <th className="p-2.5 font-medium">n</th>
                  <th className="p-2.5 font-medium">pattern_example</th>
                  <th className="p-2.5 font-medium">first / last</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1a241d]">
                {(incident.topPatterns || []).slice(0, 8).map((pat) => (
                  <tr key={pat.patternId} className="hover:bg-[#141b17]">
                    <td className="p-2.5">
                      <SeverityBadge severity={pat.level} compact />
                    </td>
                    <td className="p-2.5 font-semibold text-[#e5ece7]">{pat.count}x</td>
                    <td
                      className="max-w-xs truncate p-2.5 text-[#c7d4cb]"
                      title={pat.representativeExample}
                    >
                      {pat.representativeExample}
                    </td>
                    <td className="p-2.5 text-[10px] text-[#68786d]">
                      <div>{pat.firstOccurrence || 'N/A'}</div>
                      <div>{pat.lastOccurrence || 'N/A'}</div>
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
