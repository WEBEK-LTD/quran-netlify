// ─── Islamic calendar logic: occasions, fasting days, greetings (pure) ────────
// Works on the occasions list (src/data/occasions.js, merged with the dashboard's edits by the
// caller) and the Umm al-Qura calendar of src/hijri.js with the member's adjustment.
// No React, no storage: used by the calendar page, the greeting bar, the app's notification
// plan and node tests (scripts/test-calendar.mjs).
import { hijriParts, hijriToDate, hijriMonthLength } from './hijri.js';

const LANG_IDX = { ar: 0, en: 1, tr: 2, fr: 3, ur: 4, id: 5 };

/** One of the [ar, en, tr, fr, ur, id] texts; falls back to Arabic. {year} etc. are filled. */
export function occText(arr, lang = 'ar', vars) {
  if (!Array.isArray(arr)) return typeof arr === 'string' ? arr : '';
  let s = arr[LANG_IDX[lang] ?? 0] || arr[0] || '';
  if (vars) s = s.replace(/\{(\w+)\}/g, (all, k) => (vars[k] != null ? String(vars[k]) : all));
  return s;
}

const dated = o => o && o.kind !== 'recurring' && o.m >= 1 && o.m <= 12 && o.d >= 1 && o.d <= 30;

/** How many days an occasion lasts in a given Hijri year. */
export function occLength(o, hy) {
  if (o.len === 'month') return hijriMonthLength(hy, o.m) - o.d + 1;
  return Math.max(1, Math.round(+o.len || 1));
}

/** Is the Hijri day h inside the occasion? → the day number within it (0 = first day), else -1. */
function dayWithin(o, h) {
  if (!dated(o) || o.m !== h.m) return -1;
  const i = h.d - o.d;
  return i >= 0 && i < occLength(o, h.y) ? i : -1;
}

export const isForbiddenFast = h => (h.m === 10 && h.d === 1) || (h.m === 12 && h.d >= 10 && h.d <= 13);
export const isRamadan = h => h.m === 9;
export const isWhiteDay = h => !isRamadan(h) && !isForbiddenFast(h) && h.d >= 13 && h.d <= 15;

/**
 * Everything about one civil day.
 * → { h, date, occasions: [{ o, i }], fast: 'ramadan' | 'forbidden' | 'sunnah' | null, reasons: [ids] }
 *   reasons: the voluntary fasts of that day ('fast-monday', 'fast-thursday', 'fast-white', or an occasion id)
 */
export function dayInfo(date, list, adjust) {
  const h = hijriParts(date, adjust);
  const occasions = [];
  for (const o of list || []) {
    const i = dayWithin(o, h);
    if (i >= 0) occasions.push({ o, i });
  }
  const reasons = [];
  let fast = null;
  if (isForbiddenFast(h)) fast = 'forbidden';
  else if (isRamadan(h)) fast = 'ramadan';
  else {
    for (const { o, i } of occasions) if (o.fast === 'sunnah' && (o.id !== 'shawwal-six' || i === 0)) reasons.push(o.id);
    if (h.m === 10 && h.d >= 2) reasons.push('shawwal-six');      // any day of Shawwal after Eid
    if (h.m === 12 && h.d <= 8) reasons.push('dhulhijja-ten');
    if (h.m === 8 && h.d <= 28) reasons.push('shaban');        // not the last day or two: «لا تقدّموا رمضان بصوم يوم أو يومين»
    if (isWhiteDay(h)) reasons.push('fast-white');
    const wd = date.getDay();
    if (wd === 1) reasons.push('fast-monday');
    if (wd === 4) reasons.push('fast-thursday');
    if (reasons.length) fast = 'sunnah';
  }
  return { h, date, occasions, fast, reasons: [...new Set(reasons)] };
}

/** Default reminder choices (app settings → المناسبات والصيام). */
export const FAST_DEFAULTS = { monThu: true, white: true, special: true };

/**
 * The fasting reminder for a day, sent the evening before: the occasion (or recurring item) whose
 * eveTitle / eveBody to show, or null. Priority: special day > white day > Monday / Thursday.
 * Ramadan's eve («غدًا أول أيام رمضان») counts as special; no voluntary fast inside Ramadan or on Eid days.
 */
export function fastReminderFor(date, list, prefs = FAST_DEFAULTS, adjust) {
  const p = { ...FAST_DEFAULTS, ...(prefs || {}) };
  const info = dayInfo(date, list, adjust);
  const byId = id => (list || []).find(o => o && o.id === id && Array.isArray(o.eveTitle));
  const { h } = info;
  if (p.special) {
    if (h.m === 9 && h.d === 1) { const o = byId('ramadan'); if (o) return o; }
    for (const { o, i } of info.occasions) {
      if (i === 0 && o.fast === 'sunnah' && Array.isArray(o.eveTitle)) return o;
    }
  }
  if (info.fast !== 'sunnah') return null;
  if (p.white && info.reasons.includes('fast-white')) { const o = byId('fast-white'); if (o) return o; }
  if (p.monThu && info.reasons.includes('fast-monday')) { const o = byId('fast-monday'); if (o) return o; }
  if (p.monThu && info.reasons.includes('fast-thursday')) { const o = byId('fast-thursday'); if (o) return o; }
  return null;
}

/** The greeting to show on a day (bar on the site / app): { o, first } or null. first = its first day. */
export function greetingFor(date, list, adjust) {
  const h = hijriParts(date, adjust);
  for (const o of list || []) {
    if (!o || !o.greet || !Array.isArray(o.title) || !dated(o) || o.m !== h.m) continue;
    const i = h.d - o.d;
    const days = Math.max(1, Math.round(+o.greetDays || 1));
    if (i >= 0 && i < days) return { o, first: i === 0, h };
  }
  return null;
}

/** The dated occasions of a Hijri year with their civil dates, in order. */
export function yearOccasions(hy, list, adjust) {
  return (list || []).filter(dated)
    .map(o => ({ o, h: { y: hy, m: o.m, d: o.d }, date: hijriToDate(hy, o.m, o.d, adjust), days: occLength(o, hy) }))
    .sort((a, b) => a.date - b.date);
}

/** The next occasions from a day (today included), across the year boundary. */
export function upcomingOccasions(from, list, { count = 5, adjust, kinds } = {}) {
  const day = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const hy = hijriParts(day, adjust).y;
  const all = [...yearOccasions(hy, list, adjust), ...yearOccasions(hy + 1, list, adjust)]
    .filter(x => (!kinds || kinds.includes(x.o.kind)))
    .filter(x => x.date.getTime() + (x.days - 1) * 86400000 >= day.getTime());
  return all.slice(0, count).map(x => ({ ...x, inDays: Math.round((x.date - day) / 86400000) }));
}
