import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { History, LayoutGrid, Terminal } from 'lucide-react';
import { fetchHealth } from '../services/api';

const NAV_ITEMS = [
  { to: '/', label: 'dashboard', shortcut: '1', icon: LayoutGrid, end: true },
  { to: '/analyze', label: 'analyzer', shortcut: '2', icon: Terminal },
  { to: '/history', label: 'history', shortcut: '3', icon: History },
];

export default function Layout() {
  const [health, setHealth] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    let mounted = true;
    fetchHealth()
      .then((data) => {
        if (mounted) setHealth(data);
      })
      .catch(() => {
        if (mounted) {
          setHealth({ status: 'offline', database: 'down', geminiConfigured: false });
        }
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const target = event.target;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        target?.isContentEditable
      ) {
        return;
      }

      const match = NAV_ITEMS.find((item) => item.shortcut === event.key);
      if (match) {
        event.preventDefault();
        navigate(match.to);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [navigate]);

  const dbConnected = health?.database === 'connected';
  const dbDown = health && !dbConnected;
  const apiOffline = health?.status === 'offline';
  const geminiReady = Boolean(health?.geminiConfigured);
  const modelLabel = health?.model || 'gemini-3.8-flash';

  return (
    <div className="min-h-screen bg-[#090c0a] px-2 py-2.5 text-[#e5ece7] sm:px-5 sm:py-4">
      <div className="mx-auto flex min-h-[calc(100vh-2rem)] max-w-7xl flex-col overflow-hidden rounded-[6px] border border-[#1f2a22] bg-[#0d110f]">
        {/* Single 48px Navbar */}
        <header className="flex h-12 items-center justify-between gap-3 border-b border-[#1f2a22] bg-[#101512] px-4">
          <div className="flex h-full items-center gap-4 min-w-0">
            {/* Brand Logo */}
            <NavLink to="/" className="flex shrink-0 items-center gap-2.5">
              <span className="flex h-6 w-6 items-center justify-center rounded-[4px] bg-[#a3e635] text-[11px] font-bold text-[#090c0a]">
                &gt;_
              </span>
              <span className="text-sm font-semibold tracking-tight text-[#e5ece7]">
                incident <span className="text-[#a3e635]">.log</span>
              </span>
            </NavLink>

            <span className="hidden h-5 w-px bg-[#1f2a22] sm:inline-block" aria-hidden="true" />

            {/* Underline Navigation Tabs with Keyboard Hints */}
            <nav className="flex h-full items-stretch gap-1 sm:gap-2" aria-label="Primary">
              {NAV_ITEMS.map(({ to, label, shortcut, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    `inline-flex items-center gap-2 border-b-2 px-2.5 text-xs font-medium transition-colors ${
                      isActive
                        ? 'border-[#a3e635] text-[#a3e635]'
                        : 'border-transparent text-[#8a998f] hover:text-[#e5ece7]'
                    }`
                  }
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden sm:inline">{label}</span>
                  <kbd className="hidden rounded-[3px] border border-[#2c3a30] bg-[#0b0f0d] px-1.5 py-0.5 text-[10px] leading-none text-[#68786d] md:inline-block">
                    {shortcut}
                  </kbd>
                </NavLink>
              ))}
            </nav>
          </div>

          {/* Status Dots */}
          <div className="flex shrink-0 items-center gap-3.5 text-xs">
            <div
              className="flex items-center gap-1.5"
              title={
                health
                  ? dbConnected
                    ? 'MongoDB connected'
                    : `MongoDB ${health.database}`
                  : 'Checking database...'
              }
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  !health
                    ? 'bg-[#68786d] animate-pulse'
                    : dbConnected
                    ? 'bg-[#a3e635]'
                    : 'bg-[#ff5c5c] animate-pulse'
                }`}
              />
              <span className={dbDown ? 'text-[#ff5c5c]' : 'text-[#8a998f]'}>db</span>
            </div>

            <div
              className="hidden items-center gap-1.5 sm:flex"
              title={
                apiOffline
                  ? 'Backend API unreachable'
                  : geminiReady
                  ? `Live Gemini AI (${modelLabel})`
                  : 'GEMINI_API_KEY not set — mock-fallback active'
              }
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  !health
                    ? 'bg-[#68786d] animate-pulse'
                    : apiOffline
                    ? 'bg-[#ff5c5c] animate-pulse'
                    : geminiReady
                    ? 'bg-[#a3e635]'
                    : 'bg-[#facc15]'
                }`}
              />
              <span className={apiOffline ? 'text-[#ff5c5c]' : 'text-[#8a998f]'}>
                {apiOffline ? 'ai:down' : geminiReady ? modelLabel : 'mock-ai'}
              </span>
            </div>
          </div>
        </header>

        <main className="flex-1 p-3.5 sm:p-4">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
