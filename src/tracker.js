// ─── Daily worship tracker: the five prayers and the sunan ───────────────────
// Website and app. Kept on the device (localStorage `nq_tracker_v1`); in the app the
// home-screen widgets tick the same boxes, and src/native/widgets.js merges both sides
// (per day, the newer change wins).
//   days: { 'YYYY-MM-DD': { salah: { fajr: 1, … }, sunnah: { fajr_before: 1, … }, at: ms } }
const KEY = 'nq_tracker_v1';
const KEEP_DAYS = 120;
const listeners = new Set();

export const SALAH = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
// the twelve rawatib (Umm Habiba, Muslim 728) + witr + duha
export const SUNNAH = [
  { key: 'fajr_before', rakat: 2, after: 'fajr', name: 'سنة الفجر' },
  { key: 'dhuhr_before', rakat: 4, after: 'dhuhr', name: 'سنة الظهر القبلية' },
  { key: 'dhuhr_after', rakat: 2, after: 'dhuhr', name: 'سنة الظهر البعدية' },
  { key: 'maghrib_after', rakat: 2, after: 'maghrib', name: 'سنة المغرب' },
  { key: 'isha_after', rakat: 2, after: 'isha', name: 'سنة العشاء' },
  { key: 'witr', rakat: 1, after: 'isha', name: 'الوتر' },
  { key: 'duha', rakat: 2, after: 'sunrise', name: 'صلاة الضحى' },
];
export const RAWATIB = SUNNAH.filter(s => s.key !== 'witr' && s.key !== 'duha');

// The worship day runs from Fajr to the next Fajr: isha, its sunnah and witr prayed after
// midnight still count for the day before. The app knows the prayer times (setDaySource,
// src/native/widgets.js, the same rule as the native widgets); without them the day turns at 3 AM.
export const DAY_SHIFT_MS = 3 * 3600 * 1000;
let daySource = null;
/** fn(nowMs) → 'YYYY-MM-DD' (the worship day) or null when the prayer times are unknown. */
export function setDaySource(fn) { daySource = typeof fn === 'function' ? fn : null; }

export const civilKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function dayKey(now = Date.now()) {
  const ms = +now;
  try { const k = daySource && daySource(ms); if (typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k)) return k; } catch {}
  return civilKey(new Date(ms - DAY_SHIFT_MS));
}

export function readTracker() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (v && typeof v === 'object' && v.days && typeof v.days === 'object') return v;
  } catch {}
  return { days: {} };
}

function write(t, { silent = false } = {}) {
  const keys = Object.keys(t.days).sort();
  while (keys.length > KEEP_DAYS) delete t.days[keys.shift()];
  try { localStorage.setItem(KEY, JSON.stringify(t)); } catch {}
  if (!silent) listeners.forEach(fn => { try { fn(t); } catch {} });
}

export function onTracker(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function getDay(key = dayKey()) {
  const d = readTracker().days[key];
  return { salah: { ...(d && d.salah) }, sunnah: { ...(d && d.sunnah) }, at: (d && d.at) || 0 };
}

/** kind: 'salah' | 'sunnah'. Returns the new value (true = done). */
export function toggle(kind, item, key = dayKey()) {
  const t = readTracker();
  const d = t.days[key] || { salah: {}, sunnah: {}, at: 0 };
  d.salah = d.salah || {}; d.sunnah = d.sunnah || {};
  const on = !d[kind][item];
  if (on) d[kind][item] = 1; else delete d[kind][item];
  d.at = Date.now();
  t.days[key] = d;
  write(t);
  return on;
}

/** Merge another copy (from the widgets): per day, the newer one wins. Returns true if anything changed here. */
export function mergeTracker(other) {
  if (!other || !other.days || typeof other.days !== 'object') return false;
  const t = readTracker();
  let changed = false;
  for (const [k, d] of Object.entries(other.days)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !d || typeof d !== 'object') continue;
    const mine = t.days[k];
    if (!mine || (+d.at || 0) > (+mine.at || 0)) {
      t.days[k] = { salah: { ...(d.salah || {}) }, sunnah: { ...(d.sunnah || {}) }, at: +d.at || 0 };
      changed = true;
    }
  }
  if (changed) write(t);
  return changed;
}

/** Consecutive days with all five prayers ticked, ending today (or yesterday when today is not complete yet). */
export function salahStreak(t = readTracker(), now = Date.now()) {
  const full = k => { const d = t.days[k]; return !!(d && d.salah && SALAH.every(p => d.salah[p])); };
  const [y, m, d] = dayKey(now).split('-').map(Number);
  const day = new Date(y, m - 1, d, 12);
  if (!full(civilKey(day))) day.setDate(day.getDate() - 1);
  let n = 0;
  while (full(civilKey(day)) && n < 10000) { n++; day.setDate(day.getDate() - 1); }
  return n;
}

export function rawatibDone(day) {
  return RAWATIB.reduce((a, s) => a + (day.sunnah[s.key] ? s.rakat : 0), 0);
}
