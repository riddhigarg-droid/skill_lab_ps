const STATUS_STYLES = {
  OPEN: 'bg-[#ff5c5c]/10 text-[#ff5c5c] border-[#ff5c5c]/35',
  INVESTIGATING: 'bg-[#facc15]/10 text-[#facc15] border-[#facc15]/35',
  RESOLVED: 'bg-[#a3e635]/10 text-[#a3e635] border-[#a3e635]/35',
};

export default function StatusBadge({ status = 'OPEN' }) {
  const normalized = String(status).toUpperCase();
  const cls = STATUS_STYLES[normalized] || STATUS_STYLES.OPEN;

  return (
    <span
      className={`inline-flex items-center rounded-[4px] border px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wider ${cls}`}
    >
      {normalized}
    </span>
  );
}
