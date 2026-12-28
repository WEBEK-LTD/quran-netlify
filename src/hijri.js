// ─── Hijri (Islamic) date — the same on every phone and browser ───────────────
// Intl's islamic-umalqura calendar is missing from some WebViews: there it silently
// formats the Gregorian date instead (seen in the app). So the date is computed
// here from the Umm al-Qura month table (1356–1500 AH ≈ 1937–2077, the same table
// as ICU's islamic-umalqura calendar, so it agrees with phones where Intl has it),
// with the arithmetic (Kuwaiti) calendar outside that range, and formatted with our own
// month names. The member can shift it by ±2 days for their country's moon sighting
// (الإعدادات ← المظهر ← التاريخ الهجري).
// No imports: also used by node tests (scripts/test-hijri.mjs). Callers pass the language.

// digits as l10n.num(): Arabic-Indic for ar, Extended Arabic-Indic for ur, Latin otherwise
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const UR_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
function num(n, lang) {
  const s = String(n);
  if (lang === 'ar') return s.replace(/\d/g, d => AR_DIGITS[d]);
  if (lang === 'ur') return s.replace(/\d/g, d => UR_DIGITS[d]);
  return s;
}

// month lengths from 1 Muharram 1356 (MJD 28607): 0 = 29 days, 1 = 30, 8 = 28
const LENGTHS =
  '010101010111001010010111010101001011011010100011011101010010101101100101010101101010101010101011' +
  '010100101011110010010101110101001010110110100101010111001010101011010110100101010111010010101011' +
  '100101001011101010100101101101010010101101101010010101110101001001110110100010110111010001011011' +
  '010101010101010110101001010110110100100111011010010011011101001001101110100100110110101010101010' +
  '110101010100110110110010010111010101001011011010100101011011010010101011101001010101101101001001' +
  '101101100100101101110001010110110100101010110101101001010101110100100101111010010010111011001001' +
  '011011010100101011101001100101101011010010101011101010010011110101001001110110100100110110110010' +
  '101010111001010010111010101001011011010100101011101010010101101100101010101101010101010101011100' +
  '010010111101001000111101100100011101101010010101101101001010101101011010010101101101001010110110' +
  '100100111011010010011011011001010101011010101001011101010100101101101010010101101100101010101101' +
  '010101010101101100101001101110010010101110101001010111010100101011011010010101011010101010101011' +
  '010110010101011101001001011101100100101110101010010110110101001010110110101001010110111001001101' +
  '101100100101101101010010101101101010010110101101001010101110100100101111010010010111011001001011' +
  '011010100101011010101100101011010110010101011101010010011101101001001101110100010110110110010101' +
  '010110101010010110110101001011011010100101011011010010101101010110010101011011001010011011100100' +
  '101011101010010011110101001010110110100101010110101010101010101101010100101111010010010111011001' +
  '001011101010100101101101010010101101101010010101101101001010101110100101010110110010100110110101' +
  '010011010110101010010111010101000111011010010011011101001001101101010101010101101010101001101011' +
  '010100101011';
const FIRST_YEAR = 1356;
const FIRST_MJD = 28607;
const STARTS = (() => {
  const out = [FIRST_MJD];
  let sum = FIRST_MJD;
  for (const ch of LENGTHS) { sum += ch === '1' ? 30 : ch === '8' ? 28 : 29; out.push(sum); }
  return out;
})();

const ADJ_KEY = 'nq_hijri_adjust';
export function hijriAdjustment() {
  try { const v = parseInt(localStorage.getItem(ADJ_KEY) || '0', 10); return v >= -2 && v <= 2 ? v : 0; } catch { return 0; }
}
export function setHijriAdjustment(v) {
  const n = Math.max(-2, Math.min(2, Math.round(+v || 0)));
  try { if (n) localStorage.setItem(ADJ_KEY, String(n)); else localStorage.removeItem(ADJ_KEY); } catch {}
  try { window.dispatchEvent(new CustomEvent('nq-hijri-change', { detail: n })); } catch {}
  return n;
}

// civil date (local) → Modified Julian Day
const mjdOf = (date) => Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000) + 40588;   // the table counts MJD from 1 (1937-03-14 = 28607)

// Kuwaiti algorithm (arithmetic Islamic calendar), used outside the table
function tabular(mjd) {
  const jd = mjd + 2400000;
  let l = jd - 1948440 + 10632;
  const n = Math.floor((l - 1) / 10631);
  l = l - 10631 * n + 354;
  const j = Math.floor((10985 - l) / 5316) * Math.floor((50 * l) / 17719) + Math.floor(l / 5670) * Math.floor((43 * l) / 15238);
  l = l - Math.floor((30 - j) / 15) * Math.floor((17719 * j) / 50) - Math.floor(j / 16) * Math.floor((15238 * j) / 43) + 29;
  const m = Math.floor((24 * l) / 709);
  return { y: 30 * n + j - 30, m, d: l - Math.floor((709 * m) / 24) };
}

/** { y, m (1–12), d } of a date (default: today), with the member's adjustment. */
export function hijriParts(date = new Date(), adjust = hijriAdjustment()) {
  const mjd = mjdOf(date) + adjust;
  if (mjd < STARTS[0] || mjd >= STARTS[STARTS.length - 1]) return tabular(mjd);
  let lo = 0, hi = STARTS.length - 2;
  while (lo < hi) {               // last month that starts on or before mjd
    const mid = (lo + hi + 1) >> 1;
    if (STARTS[mid] <= mjd) lo = mid; else hi = mid - 1;
  }
  return { y: FIRST_YEAR + Math.floor(lo / 12), m: (lo % 12) + 1, d: mjd - STARTS[lo] + 1 };
}

export const HIJRI_MONTHS = {
  ar: ['محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة'],
  en: ['Muharram', 'Safar', 'Rabi al-Awwal', 'Rabi al-Akhir', 'Jumada al-Ula', 'Jumada al-Akhirah', 'Rajab', 'Shaban', 'Ramadan', 'Shawwal', 'Dhul-Qadah', 'Dhul-Hijjah'],
  tr: ['Muharrem', 'Safer', 'Rebiülevvel', 'Rebiülahir', 'Cemaziyelevvel', 'Cemaziyelahir', 'Recep', 'Şaban', 'Ramazan', 'Şevval', 'Zilkade', 'Zilhicce'],
  fr: ['Mouharram', 'Safar', 'Rabia al-Awal', 'Rabia ath-Thani', 'Joumada al-Oula', 'Joumada ath-Thania', 'Rajab', 'Chaabane', 'Ramadan', 'Chawwal', 'Dhou al-Qi’da', 'Dhou al-Hijja'],
  ur: ['محرم', 'صفر', 'ربیع الاول', 'ربیع الثانی', 'جمادی الاول', 'جمادی الثانی', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذوالقعدہ', 'ذوالحجہ'],
  id: ['Muharram', 'Safar', 'Rabiulawal', 'Rabiulakhir', 'Jumadilawal', 'Jumadilakhir', 'Rajab', 'Syakban', 'Ramadan', 'Syawal', 'Zulkaidah', 'Zulhijah'],
};
const ERA = { ar: 'هـ', en: 'AH', tr: 'H', fr: 'AH', ur: 'ھ', id: 'H' };

export function hijriMonthName(m, lang = 'ar') {
  return (HIJRI_MONTHS[lang] || HIJRI_MONTHS.ar)[m - 1] || '';
}

/** «٢٣ جمادى الآخرة ١٤٤٨ هـ» / «23 Jumada al-Akhirah 1448 AH». opts: { year: false, era: false } */
export function formatHijri(date = new Date(), lang = 'ar', { year = true, era = true, adjust } = {}) {
  const h = hijriParts(date, adjust === undefined ? hijriAdjustment() : adjust);
  const parts = [num(h.d, lang), hijriMonthName(h.m, lang)];
  if (year) parts.push(num(h.y, lang) + (era ? ' ' + (ERA[lang] || ERA.ar) : ''));
  return parts.join(' ');
}

/** The Hijri year alone, digits in the language's style. */
export function hijriYear(date = new Date(), lang = 'ar') {
  return num(hijriParts(date).y, lang);
}

// ── the other way: Hijri → civil date ────────────────────────────────────────
const dateOfMjd = (mjd) => {
  const u = new Date((mjd - 40588) * 86400000);
  return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate());
};
const tabularMjd = (y, m, d) =>   // arithmetic calendar, inverse of tabular()
  d + Math.ceil(29.5 * (m - 1)) + (y - 1) * 354 + Math.floor((3 + 11 * y) / 30) + 1948439 - 2400000;

/** MJD of day 1 of a Hijri month, before the member's adjustment. */
function monthStartMjd(y, m) {
  const i = (y - FIRST_YEAR) * 12 + (m - 1);
  if (i >= 0 && i < STARTS.length - 1) return STARTS[i];
  return tabularMjd(y, m, 1);
}

/** Number of days (29 or 30) of a Hijri month. */
export function hijriMonthLength(y, m) {
  const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
  return monthStartMjd(ny, nm) - monthStartMjd(y, m);
}

/** Local civil Date (midnight) of a Hijri day, with the member's adjustment (the inverse of hijriParts). */
export function hijriToDate(y, m, d, adjust = hijriAdjustment()) {
  return dateOfMjd(monthStartMjd(y, m) + (d - 1) - adjust);
}
