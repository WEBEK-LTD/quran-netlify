// ─── Adhan settings (device-only, localStorage) ─────────────────────────────
// The city, method, Asr school and per-prayer on/off toggles are shared with the
// website's prayer page (src/prayerPrefs.js); these settings add the native-only parts.
import { normalizeSettings } from './schedule';
import { readAlarms as readPrayAlarms, readPlace, currentMethod, readSchool, deviceTz } from '../../prayerPrefs';

const KEY = 'nq_adhan_settings';
const listeners = new Set();

/** The stored settings, or null when the visitor never changed any (the defaults apply). */
export function storedSettings() {
  try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); return v && typeof v === 'object' ? v : null; }
  catch { return null; }
}

export function readSettings() {
  return normalizeSettings(storedSettings());
}

export function writeSettings(patch) {
  const next = normalizeSettings({ ...readSettings(), ...patch });
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
  listeners.forEach(fn => { try { fn(next); } catch {} });
  return next;
}

export function onSettings(fn) { listeners.add(fn); return () => listeners.delete(fn); }

/** In the app every adhan is on until the visitor turns one off. */
export function readAlarms() {
  return readPrayAlarms(true);
}

/** The prayer page's saved city with its method and Asr school, or null when none was chosen yet. */
export function readCity() {
  const p = readPlace();
  if (!p) return null;
  const tz = p.tz || deviceTz();
  // the method the page shows: the visitor's choice, else the one used in the device's zone
  return { lat: p.lat, lon: p.lon, tz, method: currentMethod(deviceTz()), school: readSchool(), name: p.name, approx: p.source === 'tz' };
}
