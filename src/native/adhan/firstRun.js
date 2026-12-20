// ─── App first run: the adhan works without visiting the settings ───────────
// 1. No city yet → the main city of the phone's time zone (tzCities.js), marked
//    approximate, so prayers are planned at once (and the home card has times).
// 2. A moment after the first screen, the system prompts themselves (no extra step
//    of ours before them): the notification permission, then the exact location
//    (replaces the approximate city); on Android also the «Alarms & reminders»
//    page, which has no system dialog. setup.js decides what may be asked and when.
// A visitor who turned the adhan off (stored `enabled: false`) is never asked.
import { trNow } from '../../l10n';
import { getLang } from '../../i18n';
import { App } from '@capacitor/app';
import { confirmDialog } from '../ui';
import { isAndroid } from '../platform';
import { readPlace, saveCity, deviceTz } from '../../prayerPrefs';
import { cityForTimeZone } from './tzCities';
import { setupDecision, SETUP_KEY } from './setup';
import { storedSettings } from './settings';
import {
  notificationPermission, requestNotificationPermission, exactAlarmStatus, openExactAlarmSettings, reschedule,
} from './notifications';

const readState = () => { try { return JSON.parse(localStorage.getItem(SETUP_KEY) || 'null'); } catch { return null; } };
const writeState = (s) => { try { localStorage.setItem(SETUP_KEY, JSON.stringify(s)); } catch {} };

/** No city saved: use the time zone's main city (approximate). Returns true when one was set. */
export function ensureApproxCity() {
  if (readPlace()) return false;
  const tz = deviceTz();
  const c = cityForTimeZone(tz, getLang());
  if (!c) return false;
  saveCity({ lat: c.lat, lon: c.lon, name: c.name, tz, source: 'tz' });
  refreshWidgets();
  return true;
}

function refreshWidgets() {
  import('../widgets').then(m => m.schedulePush && m.schedulePush(300)).catch(() => {});
}

function locate() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) { resolve(null); return; }
    navigator.geolocation.getCurrentPosition(
      p => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 20000, maximumAge: 10 * 60 * 1000 },
    );
  });
}

// Same lookup as the prayer page's «استخدم موقعي الحالي» (OpenStreetMap; the city name only)
async function placeName(lat, lon) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json&zoom=10&accept-language=${getLang()}`);
    if (r.ok) {
      const d = await r.json();
      const a = (d && d.address) || {};
      return a.city || a.town || a.village || a.county || a.state || '';
    }
  } catch {}
  return '';
}

/** Ask the device for the exact position and save it as the prayer city. */
export async function useDeviceLocation() {
  const pos = await locate();
  if (!pos) return false;
  const name = (await placeName(pos.lat, pos.lon)) || 'موقعك';   // the prayer page translates «موقعك»
  saveCity({ lat: pos.lat, lon: pos.lon, name, tz: deviceTz(), source: 'gps' });
  refreshWidgets();
  return true;
}

// Never over a sign-in, a voice room or another dialog / the adhan screen.
function busy() {
  const p = window.location.pathname || '';
  if (/^\/(auth|login|signup|reset-password)(\/|$)/.test(p) || /^\/(rooms|messages)\/[^/]+/.test(p)) return true;
  return !!document.querySelector('[role="dialog"], [aria-modal="true"]');
}

let running = false;
let deferred = false;

export async function runFirstRunSetup() {
  if (running) return;
  running = true;
  try { await setup(); } finally { running = false; }
}

async function setup() {
  const explicit = storedSettings();
  if (explicit && explicit.enabled === false) { writeState({ ...(readState() || {}), done: true }); return; }
  ensureApproxCity();

  const notif = await notificationPermission();
  const place = readPlace();
  const state = readState();
  const d = setupDecision({ notif, hasCity: !!place, approx: !!place && place.source === 'tz', state, now: Date.now() });
  if (!d.show) {
    if (d.done && !(state && state.done)) writeState({ ...(state || {}), done: true });
    return;
  }
  if (busy()) {
    if (!deferred) {
      deferred = true;
      // try again the next time the app comes to the foreground
      Promise.resolve(App.addListener('appStateChange', ({ isActive }) => { if (isActive) setTimeout(runFirstRunSetup, 1500); })).catch(() => {});
    }
    return;
  }
  writeState({ count: ((state && +state.count) || 0) + 1, at: Date.now() });

  // Straight to the system prompts: the adhan is on by default, so there is nothing for the
  // visitor to choose first. Notifications before the location: the adhan already works with
  // the time-zone city, and the system dialog explains itself (Info.plist / Android rationale).
  let p = notif;
  if (d.askNotif) p = await requestNotificationPermission();
  if (p === 'granted') {
    reschedule('setup-granted');
    import('../push').then(m => m.registerIfAllowed && m.registerIfAllowed()).catch(() => {});
  }
  if (d.askPlace) await useDeviceLocation();
  if (p === 'granted') await askExactAlarm();
  const after = readPlace();
  if (p !== 'prompt' && p !== 'prompt-with-rationale' && after && after.source !== 'tz') writeState({ ...readState(), done: true });
  reschedule('setup');
}

// Android 12+: «Alarms & reminders» has no system dialog, only a settings page, so one short
// explanation first; asked at most twice (first run, then once more a few days later).
const EXACT_KEY = 'nq_adhan_exact_asks';    // { count, at }
async function askExactAlarm() {
  if (!isAndroid() || (await exactAlarmStatus()) === 'granted') return;
  let st; try { st = JSON.parse(localStorage.getItem(EXACT_KEY) || 'null') || {}; } catch { st = {}; }
  const count = +st.count || 0;
  if (count >= 2 || (count === 1 && Date.now() - (+st.at || 0) < 3 * 86400000)) return;
  try { localStorage.setItem(EXACT_KEY, JSON.stringify({ count: count + 1, at: Date.now() })); } catch {}
  const go = await confirmDialog({
    title: trNow('الأذان في وقته بالدقيقة'),
    body: trNow('يحتاج Android إذن «المنبّهات والتذكيرات» ليُرفع الأذان في وقته تماماً وليس متأخراً بضع دقائق. سنفتح لك صفحة الإذن، فعّله ثم عُد إلى التطبيق.'),
    confirm: trNow('فتح الإعدادات'), cancel: trNow('لاحقاً'),
  });
  if (go) await openExactAlarmSettings();
}

/** On every launch after the first run: notifications allowed but exact alarms still off → ask (max twice). */
export async function checkExactAlarmLater() {
  if (!isAndroid() || busy()) return;
  if ((await notificationPermission()) !== 'granted') return;
  await askExactAlarm();
}
