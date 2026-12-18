/* Shared helpers for the patient and pharmacist pages. */
'use strict';

const STATUS_LABEL = { available: 'متوفر', limited: 'كمية محدودة', out: 'غير متوفر' };

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** "منذ 3 ساعات" style relative time. */
function timeAgo(iso) {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (!isFinite(mins)) return '';
  if (mins < 1) return 'الآن';
  if (mins < 60) return `منذ ${mins} دقيقة`;
  const h = Math.round(mins / 60);
  if (h === 1) return 'منذ ساعة';
  if (h < 24) return `منذ ${h} ساعة`;
  const d = Math.round(h / 24);
  return d === 1 ? 'منذ يوم' : `منذ ${d} أيام`;
}

/** fetch with a timeout, because connections in Gaza often hang instead of failing. */
async function api(path, options = {}, timeoutMs = 12000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(path, {
      ...options,
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }
    });
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) {
      const err = new Error((data && data.error) || `HTTP ${res.status}`);
      err.status = res.status;
      err.details = data && data.details;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(t);
  }
}

function fillNeighborhoods(select, list) {
  for (const n of list) {
    const o = document.createElement('option');
    o.value = n; o.textContent = n;
    select.appendChild(o);
  }
}

async function loadNeighborhoods(select) {
  try {
    const list = await api('/api/neighborhoods');
    localStorage.setItem('gm:nb', JSON.stringify(list));
    fillNeighborhoods(select, list);
  } catch {
    fillNeighborhoods(select, JSON.parse(localStorage.getItem('gm:nb') || '[]'));
  }
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
