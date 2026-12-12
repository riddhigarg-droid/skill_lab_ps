const SEVERITY_STYLES = {
  CRITICAL: 'bg-red-500/15 text-red-400 border-red-500/30',
  HIGH: 'bg-orange-500/15 text-orange-400 border-orange-500/30',
  ERROR: 'bg-orange-500/15 text-orange-400 border-orange-500/30',
  MEDIUM: 'bg-yellow-500/15 text-yellow-400 border-yellow-500/30',
  WARN: 'bg-yellow-500/15 text-yellow-400 border-yellow-500/30',
  LOW: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  INFO: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
};

const DOT_STYLES = {
  CRITICAL: 'bg-red-400',
  HIGH: 'bg-orange-400',
  ERROR: 'bg-orange-400',
  MEDIUM: 'bg-yellow-400',
  WARN: 'bg-yellow-400',
  LOW: 'bg-emerald-400',
  INFO: 'bg-emerald-400',
};

export default function SeverityBadge({ severity = 'MEDIUM' }) {
  const normalized = String(severity).toUpperCase();
  const badgeClass = SEVERITY_STYLES[normalized] || SEVERITY_STYLES.MEDIUM;
  const dotClass = DOT_STYLES[normalized] || DOT_STYLES.MEDIUM;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-xs font-medium tracking-wide ${badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
      {normalized}
    </span>
  );
}
