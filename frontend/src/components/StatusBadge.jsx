const STATUS_STYLES = {
  OPEN: 'bg-red-500/10 text-red-300 border-red-500/30',
  INVESTIGATING: 'bg-yellow-500/10 text-yellow-300 border-yellow-500/30',
  RESOLVED: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30',
};

export default function StatusBadge({ status = 'OPEN' }) {
  const normalized = String(status).toUpperCase();
  const cls = STATUS_STYLES[normalized] || STATUS_STYLES.OPEN;

  return (
    <span className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-medium ${cls}`}>
      {normalized}
    </span>
  );
}
