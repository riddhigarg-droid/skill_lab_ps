const SEVERITY_CONFIG = {
  CRITICAL: {
    label: 'CRIT',
    style: 'bg-[#ff5c5c]/15 text-[#ff5c5c] border-[#ff5c5c]/35',
  },
  CRIT: {
    label: 'CRIT',
    style: 'bg-[#ff5c5c]/15 text-[#ff5c5c] border-[#ff5c5c]/35',
  },
  HIGH: {
    label: 'ERROR',
    style: 'bg-[#ff9340]/15 text-[#ff9340] border-[#ff9340]/35',
  },
  ERROR: {
    label: 'ERROR',
    style: 'bg-[#ff9340]/15 text-[#ff9340] border-[#ff9340]/35',
  },
  MEDIUM: {
    label: 'WARN',
    style: 'bg-[#facc15]/15 text-[#facc15] border-[#facc15]/35',
  },
  WARN: {
    label: 'WARN',
    style: 'bg-[#facc15]/15 text-[#facc15] border-[#facc15]/35',
  },
  LOW: {
    label: 'INFO',
    style: 'bg-[#9ca3af]/15 text-[#9ca3af] border-[#9ca3af]/30',
  },
  INFO: {
    label: 'INFO',
    style: 'bg-[#9ca3af]/15 text-[#9ca3af] border-[#9ca3af]/30',
  },
  DEBUG: {
    label: 'DEBUG',
    style: 'bg-[#4b5563]/15 text-[#9ca3af] border-[#4b5563]/30',
  },
};

export default function SeverityBadge({ severity = 'MEDIUM', compact = false }) {
  const normalized = String(severity).toUpperCase();
  const cfg = SEVERITY_CONFIG[normalized] || SEVERITY_CONFIG.MEDIUM;

  return (
    <span
      className={`inline-flex items-center justify-center rounded-[4px] border font-mono font-semibold uppercase tracking-wider ${
        compact ? 'px-1.5 py-0.5 text-[11px] leading-none' : 'px-2 py-0.5 text-[11px] leading-tight'
      } ${cfg.style}`}
    >
      {cfg.label}
    </span>
  );
}
