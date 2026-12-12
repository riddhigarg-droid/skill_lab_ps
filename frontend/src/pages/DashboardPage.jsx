import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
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
import { fetchDashboardStats } from '../services/api';
import SeverityBadge from '../components/SeverityBadge';
import StatusBadge from '../components/StatusBadge';
import { formatRelativeTime, toIncidentSlug } from '../utils/formatters';

const LEVEL_COLORS = {
  CRIT: '#ff5c5c',
  ERROR: '#ff9340',
  WARN: '#facc15',
  INFO: '#9ca3af',
  DEBUG: '#4b5563',
};

function MetricCard({ label, value, sublabel, valueColor = 'text-[#e5ece7]', borderClass = 'border-[#1f2a22]' }) {
  return (
    <div className={`rounded-[6px] border ${borderClass} bg-[#101512] px-4 py-3`}>
      <p className="text-xs text-[#8a998f]">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tracking-tight ${valueColor}`}>{value}</p>
      {sublabel && <p className="mt-1 text-[11px] text-[#68786d]">{sublabel}</p>}
    </div>
  );
}

export default function DashboardPage() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    function loadStats(showLoader = false) {
      if (showLoader) setLoading(true);
      fetchDashboardStats()
        .then((data) => {
          if (active) {
            setStats(data);
            setError('');
          }
        })
        .catch((err) => {
          if (active) {
            setError(err.response?.data?.error || 'failed to fetch dashboard telemetry.');
          }
        })
        .finally(() => {
          if (active && showLoader) setLoading(false);
        });
    }

    loadStats(true);
    const onStatusUpdated = () => loadStats(false);
    window.addEventListener('incident-status-updated', onStatusUpdated);

    return () => {
      active = false;
      window.removeEventListener('incident-status-updated', onStatusUpdated);
    };
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-[45vh] items-center justify-center text-xs text-[#8a998f]">
        <span className="mr-2 text-[#a3e635]">$</span> loading telemetry...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-[6px] border border-[#ff5c5c]/40 bg-[#ff5c5c]/10 p-4 text-xs text-[#ff5c5c]">
        <div>[ERR] {error}</div>
      </div>
    );
  }

  const rawDistribution = stats?.errorDistribution || [];
  const levelCounts = rawDistribution.reduce((acc, item) => {
    const key = item.level === 'CRITICAL' ? 'CRIT' : item.level;
    acc[key] = item.count || 0;
    return acc;
  }, {});

  const chartData = [
    ...(levelCounts.CRIT > 0 ? [{ level: 'CRIT', count: levelCounts.CRIT }] : []),
    { level: 'ERROR', count: levelCounts.ERROR ?? 0 },
    { level: 'WARN', count: levelCounts.WARN ?? 0 },
    { level: 'INFO', count: levelCounts.INFO ?? 0 },
    { level: 'DEBUG', count: levelCounts.DEBUG ?? 0 },
  ];

  const recentIncidents = stats?.recentIncidents || [];
  const latestIncident = recentIncidents[0] || null;
  const latestHypothesis = latestIncident?.rootCauses?.[0] || null;
  const maxBarValue = Math.max(1, ...chartData.map((d) => d.count));

  return (
    <div className="space-y-3.5">
      {/* Tight Heading Block (14px vertical rhythm) */}
      <div className="flex flex-wrap items-center justify-between gap-3 py-[6px]">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-[#e5ece7] sm:text-lg">
            <span className="text-[#a3e635]">$</span> ops --overview
            <span className="terminal-cursor" aria-hidden="true" />
          </h2>
          <p className="mt-0.5 text-xs text-[#68786d]">
            // triage telemetry from preprocessed logs and AI runs
          </p>
        </div>

        <Link
          to="/analyze"
          className="inline-flex items-center rounded-[4px] bg-[#a3e635] px-3.5 py-2 text-xs font-semibold text-[#090c0a] hover:bg-[#b7f052] transition-colors"
        >
          + new analysis
        </Link>
      </div>

      {/* 4 Telemetry Metric Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="incidents"
          value={stats.totalIncidents}
          sublabel={`+${stats.totalIncidents} stored`}
        />
        <MetricCard
          label="sev=critical"
          value={stats.criticalIncidents}
          sublabel={stats.criticalIncidents > 0 ? 'needs eyes' : 'none active'}
          valueColor={stats.criticalIncidents > 0 ? 'text-[#ff5c5c]' : 'text-[#e5ece7]'}
          borderClass={stats.criticalIncidents > 0 ? 'border-[#ff5c5c]/45' : 'border-[#1f2a22]'}
        />
        <MetricCard
          label="lines_in"
          value={Number(stats.totalLogLinesProcessed || 0).toLocaleString()}
          sublabel="raw ingested"
        />
        <MetricCard
          label="compression"
          value={`${stats.averageCompressionPercentage}%`}
          sublabel="dedupe pre-AI"
          valueColor="text-[#a3e635]"
        />
      </div>

      {/* Middle Section: Horizontal log_levels + Log-style recent_incidents */}
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
        <section className="rounded-[6px] border border-[#1f2a22] bg-[#101512] p-4 lg:col-span-5">
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#e5ece7]">log_levels</h3>
            <span className="text-[11px] text-[#68786d]">// aggregated counts</span>
          </div>

          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                layout="vertical"
                margin={{ top: 4, right: 36, left: 4, bottom: 4 }}
                barCategoryGap="28%"
              >
                <XAxis type="number" hide domain={[0, maxBarValue]} />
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
                      fill={LEVEL_COLORS[payload.value] || '#9ca3af'}
                      fontSize={12}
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
                  {chartData.map((entry) => (
                    <Cell key={entry.level} fill={LEVEL_COLORS[entry.level] || '#9ca3af'} />
                  ))}
                  <LabelList
                    dataKey="count"
                    position="right"
                    fill="#c7d4cb"
                    fontSize={12}
                    fontFamily="JetBrains Mono, monospace"
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-[6px] border border-[#1f2a22] bg-[#101512] p-4 lg:col-span-7">
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#e5ece7]">recent_incidents</h3>
            <Link
              to="/history"
              className="text-xs font-medium text-[#a3e635] hover:underline underline-offset-4"
            >
              view all &rarr;
            </Link>
          </div>

          {recentIncidents.length === 0 ? (
            <div className="flex h-40 flex-col items-center justify-center rounded-[4px] border border-dashed border-[#2c3a30] p-4 text-center">
              <p className="text-xs text-[#8a998f]">// no incidents analyzed yet</p>
              <Link
                to="/analyze"
                className="mt-3 rounded-[4px] border border-[#a3e635]/50 bg-[#a3e635]/10 px-3 py-1.5 text-xs text-[#a3e635] hover:bg-[#a3e635]/20"
              >
                + new analysis
              </Link>
            </div>
          ) : (
            <div className="space-y-2">
              {recentIncidents.map((inc) => (
                <Link
                  key={inc._id}
                  to={`/incidents/${inc._id}`}
                  className="flex items-center justify-between gap-3 rounded-[4px] border border-[#1a241d] bg-[#0b0f0d] px-3 py-2 text-xs hover:border-[#2c3a30] hover:bg-[#141b17] transition-colors"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <SeverityBadge severity={inc.overallSeverity} compact />
                    <span className="truncate font-medium text-[#e5ece7]">
                      {toIncidentSlug(inc.incidentName, inc.serviceName)}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 text-[#68786d]">
                    <StatusBadge status={inc.status} />
                    <span className="hidden sm:inline">{inc.serviceName}</span>
                    <span className="w-8 text-right text-[#8a998f]">
                      {formatRelativeTime(inc.createdAt)}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Bottom Dashed AI Hypothesis Card */}
      <section className="rounded-[6px] border border-dashed border-[#2c3a30] bg-[#0b0f0d] px-4 py-3.5">
        <p className="text-xs text-[#68786d]">// latest ai root cause</p>
        {latestIncident && latestHypothesis ? (
          <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-2 text-xs sm:text-[13px]">
            <div className="leading-relaxed">
              <span className="font-semibold text-[#a3e635]">hypothesis:</span>{' '}
              <span className="text-[#e5ece7]">{latestHypothesis.title}</span>{' '}
              <Link
                to={`/incidents/${latestIncident._id}`}
                className="mx-1 inline-block rounded-[4px] border border-[#a3e635]/30 bg-[#141f15] px-2 py-0.5 text-xs text-[#a3e635] hover:bg-[#a3e635]/20"
              >
                {latestIncident.serviceName}
              </Link>
            </div>
            <span className="text-[#68786d]">
              confidence={(Number(latestHypothesis.confidence || 0) / 100).toFixed(2)}
            </span>
          </div>
        ) : (
          <p className="mt-1.5 text-xs text-[#8a998f]">
            <span className="text-[#a3e635]">hypothesis:</span> awaiting first log triage run...{' '}
            <span className="text-[#68786d]">confidence=0.00</span>
          </p>
        )}
      </section>
    </div>
  );
}
