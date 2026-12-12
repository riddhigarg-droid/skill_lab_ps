import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { deleteIncidentById, fetchIncidents } from '../services/api';
import SeverityBadge from '../components/SeverityBadge';
import StatusBadge from '../components/StatusBadge';
import { toIncidentSlug } from '../utils/formatters';

export default function HistoryPage() {
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [deletingId, setDeletingId] = useState(null);

  async function loadIncidents() {
    setLoading(true);
    try {
      const data = await fetchIncidents({
        search: search.trim() || undefined,
        severity: severityFilter,
        status: statusFilter,
      });
      setIncidents(data);
      setError('');
    } catch (err) {
      setError(err.response?.data?.error || 'failed to load incident history.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadIncidents();
    const onStatusUpdated = () => loadIncidents();
    window.addEventListener('incident-status-updated', onStatusUpdated);
    return () => window.removeEventListener('incident-status-updated', onStatusUpdated);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [severityFilter, statusFilter]);

  async function handleDelete(id) {
    setDeletingId(id);
    try {
      await deleteIncidentById(id);
      setIncidents((prev) => prev.filter((item) => item._id !== id));
    } catch (err) {
      setError(err.response?.data?.error || 'failed to delete incident.');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3 py-[6px]">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-[#e5ece7] sm:text-lg">
            <span className="text-[#a3e635]">$</span> ops --history
            <span className="terminal-cursor" aria-hidden="true" />
          </h2>
          <p className="mt-0.5 text-xs text-[#68786d]">
            // stored triage records &amp; resolution status
          </p>
        </div>

        <Link
          to="/analyze"
          className="rounded-[4px] bg-[#a3e635] px-3.5 py-2 text-xs font-semibold text-[#090c0a] hover:bg-[#b7f052] transition-colors"
        >
          + new analysis
        </Link>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-[6px] border border-[#1f2a22] bg-[#101512] p-3.5">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#68786d]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') loadIncidents();
            }}
            placeholder="--grep incident, service, summary..."
            className="w-full rounded-[4px] border border-[#2c3a30] bg-[#090c0a] py-1.5 pl-8 pr-3 text-xs text-[#e5ece7] placeholder-[#4f5e54] focus:border-[#a3e635] focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter by severity"
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value)}
          className="rounded-[4px] border border-[#2c3a30] bg-[#090c0a] px-2.5 py-1.5 text-xs text-[#e5ece7] focus:border-[#a3e635] focus:outline-none"
        >
          <option value="ALL">sev=ALL</option>
          <option value="CRITICAL">sev=CRIT</option>
          <option value="HIGH">sev=ERROR</option>
          <option value="MEDIUM">sev=WARN</option>
          <option value="LOW">sev=INFO</option>
        </select>

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-[4px] border border-[#2c3a30] bg-[#090c0a] px-2.5 py-1.5 text-xs text-[#e5ece7] focus:border-[#a3e635] focus:outline-none"
        >
          <option value="ALL">status=ALL</option>
          <option value="OPEN">status=OPEN</option>
          <option value="INVESTIGATING">status=INVESTIGATING</option>
          <option value="RESOLVED">status=RESOLVED</option>
        </select>

        <button
          type="button"
          onClick={loadIncidents}
          className="rounded-[4px] border border-[#2c3a30] bg-[#0b0f0d] px-3 py-1.5 text-xs text-[#c7d4cb] hover:border-[#a3e635]/60 hover:text-[#a3e635]"
        >
          filter
        </button>
      </div>

      {error && (
        <div className="rounded-[4px] border border-[#ff5c5c]/40 bg-[#ff5c5c]/10 p-3.5 text-xs text-[#ff5c5c]">
          [ERR] {error}
        </div>
      )}

      <div className="overflow-hidden rounded-[6px] border border-[#1f2a22] bg-[#101512]">
        {loading ? (
          <div className="p-8 text-center text-xs text-[#8a998f]">
            <span className="mr-2 text-[#a3e635]">$</span> querying incidents...
          </div>
        ) : incidents.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#68786d]">
            // no incident records match current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#1f2a22] bg-[#0b0f0d] text-[11px] text-[#68786d]">
                  <th className="px-4 py-3 font-medium">sev</th>
                  <th className="px-4 py-3 font-medium">incident</th>
                  <th className="px-4 py-3 font-medium">service</th>
                  <th className="px-4 py-3 font-medium">timestamp</th>
                  <th className="px-4 py-3 font-medium">status</th>
                  <th className="px-4 py-3 font-medium text-right">actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1a241d]">
                {incidents.map((inc) => (
                  <tr key={inc._id} className="hover:bg-[#141b17]">
                    <td className="px-4 py-3">
                      <SeverityBadge severity={inc.overallSeverity} compact />
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#e5ece7]">
                        {toIncidentSlug(inc.incidentName, inc.serviceName)}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#68786d]">
                        {inc.rawLogLineCount} lines &rarr; {inc.processedLogLineCount} patterns (
                        <span className="text-[#a3e635]">{inc.compressionPercentage}%</span>)
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[#c7d4cb]">{inc.serviceName}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-[#68786d]">
                      {new Date(inc.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={inc.status} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <Link
                          to={`/incidents/${inc._id}`}
                          className="rounded-[4px] border border-[#2c3a30] bg-[#0b0f0d] px-2.5 py-1 text-[11px] text-[#a3e635] hover:border-[#a3e635]"
                        >
                          inspect
                        </Link>
                        <button
                          type="button"
                          disabled={deletingId === inc._id}
                          onClick={() => handleDelete(inc._id)}
                          className="rounded-[4px] border border-[#ff5c5c]/35 bg-[#ff5c5c]/10 px-2.5 py-1 text-[11px] text-[#ff5c5c] hover:bg-[#ff5c5c]/20 disabled:opacity-50"
                        >
                          rm
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
