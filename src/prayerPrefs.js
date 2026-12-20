// ─── Prayer preferences shared by every screen (website + app) ──────────────
// One place for what used to be read in four slightly different ways: the city
// (nq_pray_lat/lon/tz/city), the calculation method (nq_pray_method_v2, with the
// old nq_pray_method ids migrated), the Asr juristic method (nq_pray_school) and
// the per-prayer adhan toggles (nq_pray_alarms). Every change fires PRAY_EVENT so
// the prayer page, the settings page, the home card and the app's adhan planner
// (src/native/adhan/notifications.js) follow at once, without a reload.
// No imports: also used by node tests.

export const PRAY_EVENT = 'nq-pray-change';
export const FIVE_PRAYERS = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];

// api.aladhan.com method ids (the list the prayer page offers)
export const METHODS = [
  { id: '5',  name: 'الهيئة المصرية العامة للمساحة' },
  { id: '4',  name: 'جامعة أم القرى — السعودية' },
  { id: '3',  name: 'رابطة العالم الإسلامي' },
  { id: '9',  name: 'الكويت' },
  { id: '10', name: 'قطر' },
  { id: '16', name: 'دبي — الإمارات' },
  { id: '8',  name: 'منطقة الخليج' },
  { id: '13', name: 'رئاسة الشؤون الدينية — تركيا' },
  { id: '2',  name: 'الجمعية الإسلامية لأمريكا الشمالية' },
  { id: '12', name: 'اتحاد المنظمات الإسلامية — فرنسا' },
  { id: '21', name: 'المغرب', tkey: 'المملكة المغربية' }, // «المغرب» alone is also the prayer name
  { id: '18', name: 'تونس' },
  { id: '19', name: 'الجزائر' },
  { id: '23', name: 'وزارة الأوقاف الأردنية' },
  { id: '1',  name: 'جامعة العلوم الإسلامية — كراتشي' },
];

// Asr: 0 = the majority (Shafi'i, Maliki, Hanbali: shadow = 1× the object), 1 = Hanafi (2×).
// Same values as aladhan's `school` parameter.
export const SCHOOLS = [
  { id: 0, name: 'الجمهور', hint: 'الشافعي والمالكي والحنبلي: يدخل العصر حين يصير ظلّ الشيء مثله.' },
  { id: 1, name: 'الحنفي', hint: 'يدخل العصر حين يصير ظلّ الشيء مثليه، فيتأخر عن قول الجمهور.' },
];

const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k, v) => { try { if (v === null || v === undefined) localStorage.removeItem(k); else localStorage.setItem(k, String(v)); } catch {} };
export function emitPrayChange(what) {
  try { window.dispatchEvent(new CustomEvent(PRAY_EVENT, { detail: { what } })); } catch {}
}
export function onPrayChange(fn) {
  const h = (e) => fn((e && e.detail) || {});
  try { window.addEventListener(PRAY_EVENT, h); } catch {}
  return () => { try { window.removeEventListener(PRAY_EVENT, h); } catch {} };
}

export const deviceTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } };

// The method used in the device's (or the city's) zone until the visitor picks one.
export function suggestMethod(tz) {
  tz = tz || deviceTz();
  const table = [
    ['Cairo', '5'], ['Riyadh', '4'], ['Kuwait', '9'], ['Qatar', '10'], ['Dubai', '16'],
    ['Bahrain', '8'], ['Muscat', '8'], ['Istanbul', '13'], ['Baghdad', '3'], ['Amman', '23'],
    ['Beirut', '3'], ['Damascus', '3'], ['Casablanca', '21'], ['Tunis', '18'], ['Algiers', '19'],
    ['Gaza', '3'], ['Hebron', '3'], ['Paris', '12'], ['London', '3'], ['America/', '2'],
  ];
  const hit = table.find(([k]) => tz.includes(k));
  return hit ? hit[1] : '3';
}

// the first version stored wrong ids — map them to the same country's right id
const OLD_METHOD_MAP = { '5': '5', '4': '4', '3': '3', '8': '9', '9': '10', '7': '8', '12': '13', '2': '2', '11': '12', '20': '21', '17': '18', '22': '3', '1': '1' };

/** The method the visitor chose, or null (then suggestMethod() applies). */
export function savedMethod() {
  const v2 = get('nq_pray_method_v2');
  if (v2 && METHODS.some(m => m.id === v2)) return v2;
  const old = get('nq_pray_method');
  if (old && OLD_METHOD_MAP[old]) return OLD_METHOD_MAP[old];
  return null;
}
export const currentMethod = (tz) => savedMethod() || suggestMethod(tz);
export function setMethod(id) {
  if (!METHODS.some(m => m.id === String(id))) return;
  set('nq_pray_method_v2', String(id));
  emitPrayChange('method');
}

export function readSchool() { return get('nq_pray_school') === '1' ? 1 : 0; }
export function setSchool(v) {
  set('nq_pray_school', +v === 1 ? '1' : null);
  emitPrayChange('school');
}

// ── per-prayer adhan toggles ─────────────────────────────────────────────────
/** Raw stored toggles, or null when the visitor never touched them. */
export function storedAlarms() {
  const raw = get('nq_pray_alarms');
  if (raw === null || raw === '') return null;
  try { const a = JSON.parse(raw); return a && typeof a === 'object' ? a : null; } catch { return null; }
}
/** { Fajr: bool, … }. `defaultOn`: the app turns every adhan on until the visitor chooses. */
export function readAlarms(defaultOn = false) {
  const a = storedAlarms();
  return Object.fromEntries(FIVE_PRAYERS.map(p => [p, a ? !!a[p] : !!defaultOn]));
}
export function writeAlarms(next) {
  const clean = Object.fromEntries(FIVE_PRAYERS.map(p => [p, !!(next && next[p])]));
  set('nq_pray_alarms', JSON.stringify(clean));
  emitPrayChange('alarms');
  return clean;
}

// ── the city ─────────────────────────────────────────────────────────────────
// source: 'search' | 'gps' (precise) or 'tz' (approximate: the main city of the
// device's time zone, used by the app until the visitor shares a location).
export function readPlace() {
  const lat = parseFloat(get('nq_pray_lat'));
  const lon = parseFloat(get('nq_pray_lon'));
  if (!isFinite(lat) || !isFinite(lon)) return null;
  return { lat, lon, name: get('nq_pray_city') || '', tz: get('nq_pray_tz') || '', source: get('nq_pray_src') || '' };
}
export const placeIsApprox = () => get('nq_pray_src') === 'tz';

/** Save a city. `tz` = its IANA zone when known (else the prayer page learns it from aladhan). */
export function saveCity({ lat, lon, name, tz, source }) {
  if (!isFinite(+lat) || !isFinite(+lon)) return;
  set('nq_pray_lat', +lat);
  set('nq_pray_lon', +lon);
  set('nq_pray_city', name || '');
  // a new place: the old zone may be wrong (a city searched abroad); the page refreshes it
  set('nq_pray_tz', tz || null);
  set('nq_pray_src', source || null);
  emitPrayChange('city');
}
