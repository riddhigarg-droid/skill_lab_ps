import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Cpu,
  FileText,
  Flame,
  Layers,
  PlusCircle,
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
import { fetchDashboardStats } from '../services/api';
import SeverityBadge from '../components/SeverityBadge';
import StatusBadge from '../components/StatusBadge';

const LEVEL_COLORS = {
  CRITICAL: '#ef4444',
  ERROR: '#f97316',
  WARN: '#eab308',
  INFO: '#22c55e',
  DEBUG: '#38bdf8',
};

function MetricCard({ title, value, subtitle, icon: Icon, accent = 'text-sky-400' }) {
  return (
    <div className="rounded-xl border border-[#232c3d] bg-[#111827] p-5">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">{title}</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-100">{value}</p>
          {subtitle && <p className="mt-1 text-xs text-slate-400">{subtitle}</p>}
        </div>
        <div className={`rounded-lg border border-[#232c3d] bg-[#151c28] p-2.5 ${accent}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchDashboardStats()
      .then((data) => {
        if (active) {
          setStats(data);
          setError('');
        }
      })
      .catch((err) => {
        if (active) {
          setError(err.response?.data?.error || 'Failed to load dashboard metrics.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-sm text-slate-400">
        Loading observability metrics...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-5 text-sm text-red-300">
        <div className="flex items-center gap-2 font-medium">
          <AlertTriangle className="h-4 w-4" />
          Dashboard Error
        </div>
        <p className="mt-1 text-red-200/80">{error}</p>
      </div>
    );
  }

  const distributionData = stats?.errorDistribution || [];
  const recentIncidents = stats?.recentIncidents || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-100">
            Operations Overview
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Aggregated telemetry across preprocessed incident logs and AI triage runs.
          </p>
        </div>
        <Link
          to="/analyze"
          className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500 transition-colors"
        >
          <PlusCircle className="h-4 w-4" />
          Analyze New Incident
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          title="Total Incidents Analyzed"
          value={stats.totalIncidents}
          subtitle="Stored in MongoDB"
          icon={Layers}
          accent="text-sky-400"
        />
        <MetricCard
          title="Critical Incidents"
          value={stats.criticalIncidents}
          subtitle="Severity: CRITICAL"
          icon={Flame}
          accent="text-red-400"
        />
        <MetricCard
          title="Log Lines Processed"
          value={Number(stats.totalLogLinesProcessed || 0).toLocaleString()}
          subtitle="Raw lines ingested"
          icon={FileText}
          accent="text-orange-400"
        />
        <MetricCard
          title="Avg Log Compression"
          value={`${stats.averageCompressionPercentage}%`}
          subtitle="Deduplicated before AI"
          icon={Cpu}
          accent="text-emerald-400"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <section className="rounded-xl border border-[#232c3d] bg-[#111827] p-5 lg:col-span-2">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-100">Log Level &amp; Error Distribution</h3>
            <p className="text-xs text-slate-400">
              Cumulative log volume across analyzed incidents
            </p>
          </div>
          {distributionData.every((d) => d.count === 0) ? (
            <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-[#232c3d] text-xs text-slate-500">
              No log data analyzed yet. Run an analysis to populate chart metrics.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={distributionData} margin={{ top: 10, right: 12, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#232c3d" vertical={false} />
                  <XAxis dataKey="level" stroke="#94a3b8" fontSize={12} tickLine={false} />
                  <YAxis stroke="#94a3b8" fontSize={12} tickLine={false} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#151c28',
                      borderColor: '#334155',
                      borderRadius: '8px',
                      color: '#f1f5f9',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                    {distributionData.map((entry) => (
                      <Cell key={entry.level} fill={LEVEL_COLORS[entry.level] || '#64748b'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-[#232c3d] bg-[#111827] p-5 lg:col-span-3">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Recent Incident History</h3>
              <p className="text-xs text-slate-400">Latest triaged outages and compression ratios</p>
            </div>
            <Link
              to="/history"
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-400 hover:text-sky-300"
            >
              View all
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {recentIncidents.length === 0 ? (
            <div className="flex h-64 flex-col items-center justify-center rounded-lg border border-dashed border-[#232c3d] p-6 text-center">
              <p className="text-sm text-slate-300">No incidents analyzed yet.</p>
              <p className="mt-1 text-xs text-slate-500">
                Paste logs or upload a .log/.txt file to generate your first root-cause report.
              </p>
              <Link
                to="/analyze"
                className="mt-4 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-500/20"
              >
                Go to Log Analyzer
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#232c3d] text-xs uppercase tracking-wider text-slate-400">
                    <th className="pb-3 font-medium">Incident / Service</th>
                    <th className="pb-3 font-medium">Severity</th>
                    <th className="pb-3 font-medium">Status</th>
                    <th className="pb-3 font-medium text-right">Compression</th>
                    <th className="pb-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#232c3d]">
                  {recentIncidents.map((inc) => (
                    <tr key={inc._id} className="hover:bg-[#151c28]/70">
                      <td className="py-3 pr-3">
                        <div className="font-medium text-slate-100 line-clamp-1">
                          {inc.incidentName}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-400">
                          {inc.serviceName} &middot; {inc.rawLogLineCount} lines
                        </div>
                      </td>
                      <td className="py-3 pr-3">
                        <SeverityBadge severity={inc.overallSeverity} />
                      </td>
                      <td className="py-3 pr-3">
                        <StatusBadge status={inc.status} />
                      </td>
                      <td className="py-3 pr-3 text-right font-mono text-xs text-emerald-400">
                        {inc.compressionPercentage}%
                      </td>
                      <td className="py-3 text-right">
                        <Link
                          to={`/incidents/${inc._id}`}
                          className="rounded-md border border-[#334155] bg-[#151c28] px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-sky-500/50 hover:text-sky-300"
                        >
                          Inspect
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
