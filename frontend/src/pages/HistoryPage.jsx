import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, Search, Trash2 } from 'lucide-react';
import { deleteIncidentById, fetchIncidents } from '../services/api';
import SeverityBadge from '../components/SeverityBadge';
import StatusBadge from '../components/StatusBadge';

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
      setError(err.response?.data?.error || 'Failed to load incident history.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadIncidents();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [severityFilter, statusFilter]);

  async function handleDelete(id) {
    setDeletingId(id);
    try {
      await deleteIncidentById(id);
      setIncidents((prev) => prev.filter((item) => item._id !== id));
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to delete incident.');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-100">
            Incident History
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Review past outage analyses, check resolution status, or remove obsolete records.
          </p>
        </div>
        <Link
          to="/analyze"
          className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500 transition-colors"
        >
          New Analysis
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#232c3d] bg-[#111827] p-4">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') loadIncidents();
            }}
            placeholder="Search by incident name, service, or summary..."
            className="w-full rounded-lg border border-[#334155] bg-[#0b0f17] py-2 pl-9 pr-3 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter by severity"
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value)}
          className="rounded-lg border border-[#334155] bg-[#0b0f17] px-3 py-2 text-sm text-slate-200 focus:border-sky-500 focus:outline-none"
        >
          <option value="ALL">All Severities</option>
          <option value="CRITICAL">CRITICAL</option>
          <option value="HIGH">HIGH</option>
          <option value="MEDIUM">MEDIUM</option>
          <option value="LOW">LOW</option>
        </select>

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-[#334155] bg-[#0b0f17] px-3 py-2 text-sm text-slate-200 focus:border-sky-500 focus:outline-none"
        >
          <option value="ALL">All Statuses</option>
          <option value="OPEN">OPEN</option>
          <option value="INVESTIGATING">INVESTIGATING</option>
          <option value="RESOLVED">RESOLVED</option>
        </select>

        <button
          type="button"
          onClick={loadIncidents}
          className="rounded-lg border border-[#334155] bg-[#151c28] px-4 py-2 text-sm font-medium text-slate-200 hover:border-sky-500/50 hover:text-sky-300"
        >
          Search
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-[#232c3d] bg-[#111827]">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-400">Loading incidents...</div>
        ) : incidents.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            No incident records match your filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#232c3d] bg-[#151c28]/70 text-xs uppercase tracking-wider text-slate-400">
                  <th className="px-4 py-3 font-medium">Incident Name</th>
                  <th className="px-4 py-3 font-medium">Service</th>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Severity</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232c3d]">
                {incidents.map((inc) => (
                  <tr key={inc._id} className="hover:bg-[#151c28]/50">
                    <td className="px-4 py-3.5">
                      <div className="font-medium text-slate-100">{inc.incidentName}</div>
                      <div className="mt-0.5 text-xs text-slate-400">
                        {inc.rawLogLineCount} lines &rarr; {inc.processedLogLineCount} patterns (
                        {inc.compressionPercentage}% compressed)
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-300">
                      {inc.serviceName}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-400 whitespace-nowrap">
                      {new Date(inc.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3.5">
                      <SeverityBadge severity={inc.overallSeverity} />
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={inc.status} />
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <Link
                          to={`/incidents/${inc._id}`}
                          className="inline-flex items-center gap-1.5 rounded-md border border-[#334155] bg-[#151c28] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-500/50 hover:text-sky-300"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View Details
                        </Link>
                        <button
                          type="button"
                          disabled={deletingId === inc._id}
                          onClick={() => handleDelete(inc._id)}
                          className="inline-flex items-center gap-1 rounded-md border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/20 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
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
