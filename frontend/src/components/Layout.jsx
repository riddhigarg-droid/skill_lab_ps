import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { Activity, FileSearch, History, LayoutDashboard, ShieldAlert } from 'lucide-react';
import { fetchHealth } from '../services/api';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/analyze', label: 'Log Analyzer', icon: FileSearch },
  { to: '/history', label: 'Incident History', icon: History },
];

export default function Layout() {
  const [health, setHealth] = useState(null);

  useEffect(() => {
    let mounted = true;
    fetchHealth()
      .then((data) => {
        if (mounted) setHealth(data);
      })
      .catch(() => {
        if (mounted) setHealth({ status: 'offline', database: 'unreachable', geminiConfigured: false });
      });
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#0b0f17] text-slate-100 flex flex-col">
      <header className="sticky top-0 z-30 border-b border-[#232c3d] bg-[#111827]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-500/30 bg-sky-500/10 text-sky-400">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-sm font-semibold tracking-tight text-slate-100 sm:text-base">
                Incident Log Analyzer
              </h1>
              <p className="text-xs text-slate-400">On-Call SRE Triage &amp; Root-Cause Workbench</p>
            </div>
          </div>

          <nav className="flex items-center gap-1 rounded-lg border border-[#232c3d] bg-[#0b0f17] p-1">
            {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium transition-colors sm:text-sm ${
                    isActive
                      ? 'bg-[#1e293b] text-sky-400'
                      : 'text-slate-400 hover:bg-[#151c28] hover:text-slate-200'
                  }`
                }
              >
                <Icon className="h-4 w-4" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 ${
                health?.database === 'connected'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-red-500/30 bg-red-500/10 text-red-300'
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              {health ? `DB: ${health.database}` : 'Checking API...'}
            </span>
            {health && (
              <span
                className={`hidden sm:inline-flex items-center rounded-md border px-2.5 py-1 ${
                  health.geminiConfigured
                    ? 'border-sky-500/30 bg-sky-500/10 text-sky-300'
                    : 'border-yellow-500/30 bg-yellow-500/10 text-yellow-300'
                }`}
                title={
                  health.geminiConfigured
                    ? `Live Gemini AI (${health.model})`
                    : 'GEMINI_API_KEY not set — Mock SRE fallback mode active'
                }
              >
                {health.geminiConfigured ? `Gemini: ${health.model}` : 'AI: Mock Mode'}
              </span>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
}
