export function formatRelativeTime(dateInput) {
  if (!dateInput) return 'now';
  const ts = new Date(dateInput).getTime();
  if (Number.isNaN(ts)) return 'now';

  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d`;
}

export function toIncidentSlug(name, fallback = 'incident') {
  if (!name) return fallback;
  const cleaned = String(name)
    .toLowerCase()
    .replace(/^[^:]+:\s*/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned.slice(0, 38) || fallback;
}
