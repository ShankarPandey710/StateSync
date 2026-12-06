export function timeAgo(date) {
  if (!date) return 'never';
  const s = Math.max(0, Math.round((Date.now() - new Date(date)) / 1000));
  if (s < 10) return 'just now';
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(date).toLocaleDateString();
}
export const fullDate = (d) => (d ? new Date(d).toLocaleString() : '-');
export const bytes = (n) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`);

export function getDeviceId() {
  let id = localStorage.getItem('ss_device');
  if (!id) { id = crypto.randomUUID(); localStorage.setItem('ss_device', id); }
  return id;
}

export function detectDevice() {
  const ua = navigator.userAgent;
  const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'Unknown OS';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const kind = /iPad|Tablet/.test(ua) ? 'Tablet' : /Mobi|Android|iPhone/.test(ua) ? 'Mobile' : 'Laptop / desktop';
  return { deviceName: `${browser} on ${os}`, platform: kind };
}

export const STAGES = ['Project details', 'Configuration', 'Components', 'Content', 'Review'];

export function stateBadge(row) {
  if (row.conflict) return ['conflict', 'Needs your decision'];
  if (row.dirty) return ['pending', row.version === 0 ? 'Saved on this device' : 'Waiting to sync'];
  return ['ok', 'Synced'];
}
