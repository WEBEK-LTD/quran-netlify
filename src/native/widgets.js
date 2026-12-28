// ─── Home-screen / lock-screen widgets: the data they show ──────────────────
// The widgets (iOS: ios/App/NQWidgets, Android: android/app/src/main/java/net/nuralquran/app/widgets)
// never compute anything that the app shows differently: the app writes one snapshot with
// everything ready to draw for the next 31 days — prayer times (same source as the adhan),
// Hijri dates and notes, the verse of the day, the last-read position, the memorization
// portion, the tasbih, the radio — every label already in the visitor's language.
//
// Interactive widgets (tasbih +1, prayer / sunnah ticks) change a small "state" kept natively;
// it is merged both ways here (per day, the newer change wins) when the app opens or resumes.
//
// After the 31 days (or for a widget set to another city) the widgets work the times out
// themselves from `loc` / `cities` (the same formulas as src/praytimes.js), the Hijri date from the
// system's Umm al-Qura calendar (+ the visitor's adjustment) and the verse from `ayahs`
// (index = day of the year % ayahs.length, as getDailyIndex), so they never run dry.
//
// Plugin NQWidgets (ios/App/App/NQWidgetsPlugin.swift, android …/NQWidgetsPlugin.java):
//   setData({ snapshot: string, state: string }) → { state: string }   (merged state)
//   radioState() → { playing, id }        the radio a widget started without the app (native player)
//   radioStop()                           stop it (the app is about to play something itself)
//   event 'radio' { playing, id }         the native player started / stopped (src/native/nativeRadio.js)
// iOS also registers the Live Activity push-to-start token with the server from setData (natively).
import { App } from '@capacitor/app';
import { NQWidgets, initNativeRadio, nativeRadioState } from './nativeRadio';
import { engine } from '../audio/controller';
import { getLang } from '../i18n';
import { translate, num, surahName } from '../l10n';
import { SURAHS_META } from '../data';
import { readCity, onSettings } from './adhan/settings';
import { timesFor, localMethodKey } from './adhan/times';
import { METHODS } from '../praytimes';
import { WIDGET_CITIES, readRecentCities } from './widgetCities';
import { readSchool, onPrayChange } from '../prayerPrefs';
import { zonedDate, addDays, zonedTimeToMs, dateKey } from './adhan/schedule';
import { fmtPrayerTime } from './adhan/format';
import { hijriParts, hijriMonthName, hijriAdjustment } from '../hijri';
import { greetingFor, fastReminderFor, upcomingOccasions, dayInfo, occText } from '../calendar';
import { occasionsNow } from '../content/occasions';
import { getDailyAyah, FEATURED_AYAHS } from '../dailyAyahs';
import { PRESETS } from '../tasbihPresets';
import { readTracker, mergeTracker, onTracker, setDaySource, SUNNAH } from '../tracker';

const DAYS = 31;
const SNAPSHOT_V = 2;
const TOTAL_AYAHS = 6236;
const KEYS = [['fajr', 'Fajr'], ['sunrise', 'Sunrise'], ['dhuhr', 'Dhuhr'], ['asr', 'Asr'], ['maghrib', 'Maghrib'], ['isha', 'Isha']];
const PRAYER_AR = { fajr: 'الفجر', sunrise: 'الشروق', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };
const LIVE_KEY = 'nq_live_activity';
const SLOT_AR = { fajr_before: 'قبل الفجر', dhuhr_before: 'قبل الظهر', dhuhr_after: 'بعد الظهر', maghrib_after: 'بعد المغرب', isha_after: 'بعد العشاء', witr: 'الوتر', duha: 'الضحى' };

const readJSON = (k, d = null) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch { return d; } };

/** «٥٥ يومًا» / «55 days» — the Arabic forms follow the number. */
export function daysPhrase(n, lang = getLang()) {
  const t = (k, v) => translate(lang, k, v);
  if (lang === 'ar') {
    if (n === 1) return t('يوم|days1');
    if (n === 2) return t('يومين|days2');
    if (n >= 3 && n <= 10) return t('{n} أيام', { n: num(n, lang) });
    return t('{n} يومًا', { n: num(n, lang) });
  }
  if (n === 1) return t('يوم|days1');
  return t('{n} يومًا', { n: num(n, lang) });
}

export const liveActivityEnabled = () => { try { return localStorage.getItem(LIVE_KEY) !== 'off'; } catch { return true; } };
export function setLiveActivityEnabled(on) {
  try { localStorage.setItem(LIVE_KEY, on ? 'on' : 'off'); } catch {}
  schedulePush(0);
}

// ── Hijri notes ──────────────────────────────────────────────────────────────
const OCCASIONS = [
  { m: 9, d: 1, key: 'رمضان بعد {d}' },
  { m: 10, d: 1, key: 'عيد الفطر بعد {d}' },
  { m: 12, d: 9, key: 'يوم عرفة بعد {d}' },
  { m: 12, d: 10, key: 'عيد الأضحى بعد {d}' },
  { m: 1, d: 1, key: 'رأس السنة الهجرية بعد {d}' },
  { m: 1, d: 10, key: 'عاشوراء بعد {d}' },
];

function hijriNote(h, weekday, daysToOccasion, lang) {
  const t = (k, v) => translate(lang, k, v);
  if (h.m === 12 && h.d === 9) return t('اليوم يوم عرفة');
  if (h.m === 10 && h.d <= 3) return t('عيد فطر مبارك');
  if (h.m === 12 && h.d >= 10 && h.d <= 13) return t('عيد أضحى مبارك');
  if (h.m === 1 && h.d === 10) return t('اليوم عاشوراء');
  if (h.m !== 9 && h.d >= 13 && h.d <= 15) return t('من الأيام البيض — سنة الصيام');
  if (h.m !== 9 && h.m !== 12 && h.d === 12) return t('غدًا أول الأيام البيض');
  if (h.m !== 9 && weekday === 0) return t('غدًا صيام الإثنين');
  if (h.m !== 9 && weekday === 3) return t('غدًا صيام الخميس');
  const next = daysToOccasion.filter(o => o.n > 0).sort((a, b) => a.n - b.n)[0];
  return next ? t(next.key, { d: daysPhrase(next.n, lang) }) : '';
}

// The note from the occasions list (src/data/occasions.js + the sheikh's edits from the dashboard):
// the greeting on its days, the occasion of the day, a white day, tomorrow's fast, else the next occasion.
function occasionNote(civil, list, adjust, lang) {
  const t = (k, v) => translate(lang, k, v);
  const g = greetingFor(civil, list, adjust);
  if (g) return occText(g.o.title, lang, { year: num(g.h.y, lang) });
  const info = dayInfo(civil, list, adjust);
  const today = info.occasions.find(x => x.i === 0 && x.o.kind !== 'reminder');
  if (today) return occText(today.o.name, lang);
  if (info.reasons.includes('fast-white')) return t('من الأيام البيض — سنة الصيام');
  const tomorrow = new Date(civil.getFullYear(), civil.getMonth(), civil.getDate() + 1);
  const fast = fastReminderFor(tomorrow, list, undefined, adjust);
  if (fast) return occText(fast.eveTitle, lang, { year: '' });
  const next = upcomingOccasions(tomorrow, list, { count: 1, adjust, kinds: ['eid', 'season', 'fast'] })[0];
  return next ? t('{name} بعد {d}', { name: occText(next.o.name, lang), d: daysPhrase(next.inDays + 1, lang) }) : '';
}

/** the calculation parameters the widgets need for an aladhan method id (src/praytimes.js METHODS) */
/** …and the Asr shadow factor: 2 for the Hanafi school (settings → Asr), else 1 */
export function methodParams(methodId, school = 0) {
  const m = METHODS[localMethodKey(methodId)] || METHODS.MWL;
  return { fajr: m.fajrAngle || 18, isha: m.ishaAngle || 0, ishaMins: m.ishaMins || 0, maghrib: m.maghribAngle || 0, asr: +school === 1 ? 2 : 1 };
}

function widgetCities(lang, school) {
  const out = [];
  const seen = c => out.some(o => Math.abs(o.lat - c.lat) < 0.02 && Math.abs(o.lon - c.lon) < 0.02);
  readRecentCities().forEach((c, i) => {
    const x = { id: `r${i}_${(+c.lat).toFixed(2)}_${(+c.lon).toFixed(2)}`, name: c.name, lat: +c.lat, lon: +c.lon, tz: c.tz || '', m: methodParams(c.method || '3', school) };
    if (x.tz && !seen(x)) out.push(x);
  });
  for (const [id, ar, en, lat, lon, tz, method] of WIDGET_CITIES) {
    const x = { id, name: lang === 'ar' ? ar : en, lat, lon, tz, m: methodParams(method, school) };
    if (!seen(x)) out.push(x);
  }
  return out;
}

// ── the verse of the day (quran-simple: plain letters with tashkeel, drawn well by the system fonts) ──
async function ayahText(s, a) {
  const k = `nq_widget_ayah_${s}:${a}`;
  try { const c = localStorage.getItem(k); if (c) return c; } catch {}
  try {
    // answered from the bundled text when offline (src/native/offlineQuran.js)
    const r = await fetch(`https://api.alquran.cloud/v1/ayah/${s}:${a}/quran-simple`);
    const j = await r.json();
    const txt = String((j && j.data && j.data.text) || '').replace(/^\uFEFF/, '').trim();
    if (txt) { try { localStorage.setItem(k, txt); } catch {} }
    return txt;
  } catch { return ''; }
}

// ── the snapshot ─────────────────────────────────────────────────────────────
export async function buildSnapshot(now = Date.now()) {
  const lang = getLang();
  const t = (k, v) => translate(lang, k, v);
  const n = v => num(v, lang);
  const city = readCity();
  const adjust = hijriAdjustment();

  // days (in the prayer city's time zone)
  const days = [];
  const ayahCache = new Map();
  if (city) {
    const start = zonedDate(city.tz, now);
    const first = new Date(start.y, start.mo - 1, start.d);
    const occ = OCCASIONS.map(o => {
      for (let i = 1; i <= 400; i++) {
        const dd = new Date(first); dd.setDate(dd.getDate() + i);
        const h = hijriParts(dd, adjust);
        if (h.m === o.m && h.d === o.d) return { key: o.key, at: i };
      }
      return { key: o.key, at: -1 };
    });
    let nextTimes = null;
    let occList = null;
    try { occList = occasionsNow(); } catch { occList = null; }
    for (let i = 0; i < DAYS; i++) {
      const day = addDays(start, i);
      const times = i === 0 || !nextTimes ? timesFor(city, day) : nextTimes;
      nextTimes = timesFor(city, addDays(day, 1));
      if (!times) continue;
      const tt = {};
      for (const [k, K] of KEYS) {
        if (!/^\d\d:\d\d$/.test(times[K] || '')) continue;
        tt[k] = { t: zonedTimeToMs(day, times[K], city.tz), l: fmtPrayerTime(times[K], lang) };
      }
      if (!tt.fajr || !tt.isha) continue;
      const civil = new Date(day.y, day.mo - 1, day.d);
      const h = hijriParts(civil, adjust);
      const weekday = new Date(Date.UTC(day.y, day.mo - 1, day.d)).getUTCDay();
      const extra = {};
      if (nextTimes && /^\d\d:\d\d$/.test(nextTimes.Fajr || '') && tt.maghrib) {
        const fajrNext = zonedTimeToMs(addDays(day, 1), nextTimes.Fajr, city.tz);
        const lt = tt.maghrib.t + Math.round((fajrNext - tt.maghrib.t) * 2 / 3);
        extra.lastThird = { t: lt, l: clock(lt, city.tz, lang) };
        extra.fajrNext = { t: fajrNext, l: fmtPrayerTime(nextTimes.Fajr, lang) };
      }
      if (tt.sunrise) { const du = tt.sunrise.t + 15 * 60000; extra.duha = { t: du, l: clock(du, city.tz, lang) }; }
      // verse of the day (the device's date, as on the verse-of-the-day page)
      const daily = getDailyAyah(civil);
      const ak = `${daily.surah}:${daily.ayah}`;
      if (!ayahCache.has(ak)) ayahCache.set(ak, await ayahText(daily.surah, daily.ayah));
      days.push({
        d: dateKey(day),
        start: zonedTimeToMs(day, '00:00', city.tz),
        end: zonedTimeToMs(addDays(day, 1), '00:00', city.tz),
        wd: weekday,
        hijri: `${n(h.d)} ${hijriMonthName(h.m, lang)} ${n(h.y)}`,
        hDay: n(h.d),
        hMonth: `${hijriMonthName(h.m, lang)} ${n(h.y)}`,
        note: (occList && occasionNote(civil, occList, adjust, lang)) || hijriNote(h, weekday, occ.map(o => ({ key: o.key, n: o.at >= 0 ? o.at - i : -1 })), lang),
        ramadan: h.m === 9 ? n(h.d) : '',
        friday: weekday === 5,
        times: tt,
        ...extra,
        ayah: { text: ayahCache.get(ak) || '', ref: `${surahName(daily.surah, lang)} · ${n(daily.ayah)}`, url: 'nuralquran://daily-ayah' },
      });
    }
  }

  // every verse of the list (the widgets pick one by the day of the year after the 31 days)
  const ayahs = [];
  for (const a of FEATURED_AYAHS) {
    const k = `${a.surah}:${a.ayah}`;
    if (!ayahCache.has(k)) ayahCache.set(k, await ayahText(a.surah, a.ayah));
    ayahs.push({ text: ayahCache.get(k) || '', ref: `${surahName(a.surah, lang)} · ${n(a.ayah)}`, url: 'nuralquran://daily-ayah' });
  }

  // last read → the khatma widget
  const lr = readJSON('nq_lastRead');
  let khatma = null;
  if (lr && lr.surah >= 1 && lr.surah <= 114) {
    const a = lr.ayah >= 1 ? lr.ayah : 1;
    let before = 0;
    for (let i = 0; i < lr.surah - 1; i++) before += SURAHS_META[i][2];
    const pct = Math.max(0, Math.min(100, Math.round(((before + a) / TOTAL_AYAHS) * 100)));
    khatma = {
      pct, pctLabel: `${n(pct)}${lang === 'ar' || lang === 'ur' ? '٪' : '%'}`,
      resume: t('تابع: {s}', { s: `${surahName(lr.surah, lang)} ${n(a)}` }),
      url: `nuralquran://reader?surah=${lr.surah}&ayah=${a}`,
    };
  }

  // Al-Kahf on Friday (device date)
  const kahf = readJSON('nq_kahf');

  // memorization portion
  const hz = readJSON('nq_hifz');
  const ward = hz && hz.dailyWard && hz.dailyWard.surah ? hz.dailyWard : null;
  const hifz = ward ? {
    title: surahName(ward.surah, lang),
    range: t('الآيات {a}–{b}', { a: n(ward.startAyah || 1), b: n(ward.endAyah || ward.startAyah || 1) }),
    doneDay: hz.lastWardDate || '',
  } : null;

  // tasbih: every dhikr (a tasbih widget can be set to any of them), the app's current one first
  const counts = readJSON('nq_tasbih', {}) || {};
  const targets = readJSON('nq_tasbih_targets', {}) || {};
  const activeId = tasbihActive();
  let customText = '';
  try { customText = (localStorage.getItem('nq_tasbih_custom') || '').trim(); } catch {}
  const tasbihList = PRESETS.map(p => ({
    id: p.id,
    text: p.id === 'custom' ? (customText || t(p.label)) : (p.ar || p.label),
    target: +targets[p.id] || p.target,
    count: +counts[p.id] || 0,
  }));
  const active = tasbihList.find(x => x.id === activeId) || tasbihList[0];

  // radio
  const last = readJSON('nq_radio_last');
  const radio = {
    id: last && last.id != null ? String(last.id) : '',
    name: last ? (lang === 'ar' || lang === 'ur' ? last.name_ar || last.name_en : last.name_en || last.name_ar) || '' : '',
    playing: !!radioPlaying,
    url: last && typeof last.url === 'string' && /^https:\/\//.test(last.url) ? last.url : '',
    hls: !!(last && last.hls),
  };

  const sunnahNames = Object.fromEntries(SUNNAH.map(s => [s.key, t(s.name)]));
  const L = {
    next: t('الصلاة القادمة'), nextAdhan: t('الأذان القادم'), now: t('حان الآن'), setup: t('افتح التطبيق مرة لتجهيز الويدجت'),
    inT: t('{p} بعد {t}'),
    ayah: t('آية اليوم'), khatma: t('الختمة'), tasbih: t('المسبحة'), plus: t('+١ تسبيحة'), hijri: t('التقويم الهجري'),
    start: t('ابدأ'), morning: t('أذكار الصباح'), evening: t('أذكار المساء'), sleep: t('أذكار النوم'),
    morningText: 'أصبحنا وأصبح الملك لله، والحمد لله…', eveningText: 'أمسينا وأمسى الملك لله، والحمد لله…', sleepText: 'باسمك اللهم أموت وأحيا',
    shortcuts: t('اختصارات'), mushaf: t('المصحف'), qibla: t('القبلة'), radio: t('الإذاعة'), adhkar: t('الأذكار'),
    live: t('مباشر'), play: t('تشغيل'), stop: t('إيقاف'), lastStation: t('آخر محطة'), chooseStation: t('اختر محطة'),
    hifz: t('مراجعة الحفظ'), hifzStart: t('ابدأ المراجعة'), hifzDone: t('تمّت اليوم ✓'), hifzNone: t('اختر وردًا للحفظ'),
    qiyam: t('قيام الليل'), lastThird: t('الثلث الأخير يبدأ'), duhaFrom: t('الضحى من {t}'),
    ramadanDay: t('رمضان · اليوم {n}'), iftar: t('الإفطار'), suhoor: t('السحور حتى'),
    friday: t('يوم الجمعة'), kahf: t('سورة الكهف'), kahfRead: t('قرأت {n} من {m} آية'), kahfCont: t('كمّل القراءة'), kahfStart: t('اقرأ الكهف'),
    ijaba: t('ساعة الإجابة'), ijabaSub: t('آخر ساعة قبل المغرب — أكثِر من الدعاء'), salawat: t('أكثِروا من الصلاة على النبي ﷺ'), fridaySunan: t('سنن الجمعة: الغسل والطيب والتبكير'),
    sunnahNow: t('سنة الآن'), prayed: t('صلّيتها ✓'), rawatib: t('السنن الرواتب اليوم'), rakatOf: t('{n} من ١٢ ركعة'),
    hadith: t('«من صلّى اثنتي عشرة ركعة في يوم وليلة بُني له بهن بيت في الجنة» · مسلم'),
    mulk: t('اقرأ سورة الملك قبل النوم'), allDone: t('صلّيت سنن اليوم كلها'), duhaHint: t('الضحى بعد الشروق بربع ساعة'), maghribHint: t('سنة المغرب بعد الأذان'),
    myPrayers: t('صلواتي اليوم'), tapHint: t('اضغط على الصلاة بعد ما تصلّيها'), streak: t('السلسلة: {d}'), ofFive: t('{n} من ٥'),
    days1: t('يوم|days1'), days2: t('يومين|days2'), daysFew: t('{n} أيام'), daysMany: t('{n} يومًا'),
    r_1: t('ركعة أو أكثر'), r_2: t('ركعتان'), r_4: t('أربع ركعات'),
    // Hijri notes for the days the widgets work out themselves
    n_arafa: t('اليوم يوم عرفة'), n_fitr: t('عيد فطر مبارك'), n_adha: t('عيد أضحى مبارك'), n_ashura: t('اليوم عاشوراء'),
    n_white: t('من الأيام البيض — سنة الصيام'), n_whiteSoon: t('غدًا أول الأيام البيض'), n_mon: t('غدًا صيام الإثنين'), n_thu: t('غدًا صيام الخميس'),
    // widget settings (long-press → Edit widget)
    myCity: t('مدينتي في التطبيق'), currentDhikr: t('ذكر المسبحة الحالي'), city: t('المدينة'), dhikr: t('الذكر'),
    playing: t('يعمل الآن'), connecting: t('جارٍ الاتصال…'),
    // a time the widgets work out themselves is written like fmtPrayerTime: 12-hour + am/pm for
    // ar / en, else 24-hour; the snapshot's digits
    am: t('ص'), pm: t('م'), h12: lang === 'ar' || lang === 'en' ? '1' : '',
  };
  for (let m = 1; m <= 12; m++) L[`hm_${m}`] = hijriMonthName(m, lang);
  // flat string map (the native side decodes [String: String])
  for (const [k, v] of Object.entries(PRAYER_AR)) L[`p_${k}`] = t(v);
  for (const [k, v] of Object.entries(sunnahNames)) L[`s_${k}`] = v;
  for (const [k, v] of Object.entries(SLOT_AR)) L[`slot_${k}`] = t(v);

  return {
    v: SNAPSHOT_V, lang, rtl: lang === 'ar' || lang === 'ur',
    digits: lang === 'ar' ? 'arab' : lang === 'ur' ? 'arabext' : 'latn',
    city: city ? (city.name || '') : '',
    days,
    // for the days after `days` (and before the app is opened again)
    loc: city ? { lat: city.lat, lon: city.lon, tz: city.tz || '', m: methodParams(city.method, city.school), adjust } : null,
    ayahs,
    cities: widgetCities(lang, city ? city.school : readSchool()),
    khatma,
    kahf: kahf && kahf.day ? { day: kahf.day, n: +kahf.n || 0, m: 110 } : null,
    hifz,
    tasbih: { ...active, list: tasbihList },
    radio,
    live: { enabled: liveActivityEnabled() },
    L,
  };
}

function clock(ms, tz, lang) {
  try {
    const p = new Intl.DateTimeFormat('en-GB', { timeZone: tz || undefined, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms));
    const hh = p.find(x => x.type === 'hour').value, mm = p.find(x => x.type === 'minute').value;
    return fmtPrayerTime(`${hh}:${mm}`, lang);
  } catch { return ''; }
}

// ── state shared with the interactive widgets ───────────────────────────────
// tasbihs: { [dhikr id]: { count, at } } — per dhikr the newer change wins (a widget set to
// «أستغفر الله» counts that one, whatever the app's current dhikr is).
// tasbih: the app's current dhikr (kept for widgets written before the per-dhikr counts).
function tasbihActive() {
  try { const v = localStorage.getItem('nq_tasbih_active'); if (PRESETS.some(p => p.id === v)) return v; } catch {}
  return 'subhan';
}

function tasbihAts() {
  const ats = readJSON('nq_tasbih_ats', {}) || {};
  const all = +(localStorage.getItem('nq_tasbih_at') || 0) || 0;
  return id => (ats[id] != null ? +ats[id] || 0 : all);
}

function localState() {
  const counts = readJSON('nq_tasbih', {}) || {};
  const atOf = tasbihAts();
  const id = tasbihActive();
  const tasbihs = {};
  for (const p of PRESETS) tasbihs[p.id] = { count: +counts[p.id] || 0, at: atOf(p.id) };
  return {
    v: 2,
    tracker: readTracker(),
    tasbih: { id, count: tasbihs[id].count, at: tasbihs[id].at },
    tasbihs,
  };
}

function adoptState(s) {
  if (!s || typeof s !== 'object') return;
  if (s.tracker) mergeTracker(s.tracker);
  const theirs = s.tasbihs && typeof s.tasbihs === 'object' ? { ...s.tasbihs } : {};
  // an older widget only knows its one dhikr
  if (s.tasbih && s.tasbih.id && !theirs[s.tasbih.id]) theirs[s.tasbih.id] = { count: s.tasbih.count, at: s.tasbih.at };
  const atOf = tasbihAts();
  const counts = readJSON('nq_tasbih', {}) || {};
  const ats = readJSON('nq_tasbih_ats', {}) || {};
  let changed = false;
  for (const [id, v] of Object.entries(theirs)) {
    if (!PRESETS.some(p => p.id === id) || !v) continue;
    const at = +v.at || 0;
    if (at > atOf(id)) {
      counts[id] = Math.max(0, Math.floor(+v.count || 0));
      ats[id] = at;
      changed = true;
    }
  }
  if (changed) {
    try {
      localStorage.setItem('nq_tasbih', JSON.stringify(counts));
      localStorage.setItem('nq_tasbih_ats', JSON.stringify(ats));
    } catch {}
    try { window.dispatchEvent(new CustomEvent('nq-tasbih-sync')); } catch {}
  }
}

let busy = null;
let again = false;
let timer = 0;
let radioPlaying = false;

export async function pushNow() {
  if (busy) { again = true; return busy; }
  busy = (async () => {
    try {
      const snapshot = await buildSnapshot();
      const r = await NQWidgets.setData({ snapshot: JSON.stringify(snapshot), state: JSON.stringify(localState()) });
      if (r && r.state) { try { adoptState(JSON.parse(r.state)); } catch {} }
    } catch (e) {
      if (import.meta.env.DEV) console.warn('[widgets]', e);
    }
  })();
  await busy;
  busy = null;
  if (again) { again = false; return pushNow(); }
}

export function schedulePush(ms = 1200) {
  clearTimeout(timer);
  timer = setTimeout(() => { pushNow(); }, ms);
}

let started = false;
export function initWidgets() {
  if (started) return;
  started = true;
  // the tracker's day turns at Fajr (as in the widgets)
  setDaySource((ms) => {
    const city = readCity();
    if (!city) return null;
    const day = zonedDate(city.tz, ms);
    const times = timesFor(city, day);
    if (!times || !/^\d\d:\d\d$/.test(times.Fajr || '')) return null;
    return dateKey(ms < zonedTimeToMs(day, times.Fajr, city.tz) ? addDays(day, -1) : day);
  });
  schedulePush(1500);
  initNativeRadio({ engine });
  App.addListener('appStateChange', ({ isActive }) => { schedulePush(isActive ? 300 : 0); if (isActive) nativeRadioState(); });
  window.addEventListener('nq-widgets-refresh', () => schedulePush());
  onTracker(() => schedulePush(400));
  window.addEventListener('nq-hijri-change', () => schedulePush(300));
  // city, calculation method or Asr school changed: the prayer widgets follow at once
  onPrayChange(() => schedulePush(300));
  onSettings(() => schedulePush(300));
  window.addEventListener('nq-lang-change', () => schedulePush(300));
  window.addEventListener('nq-radio-state', (e) => {
    const p = !!(e && e.detail && e.detail.playing);
    if (p !== radioPlaying) { radioPlaying = p; schedulePush(300); }
  });
  // the day's data moves on (a new verse, a ticked sunnah from another screen…)
  setInterval(() => { if (document.visibilityState === 'visible') schedulePush(0); }, 10 * 60 * 1000);
}
