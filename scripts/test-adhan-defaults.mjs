// Unit tests for the app's default-on adhan and the shared prayer preferences:
// src/prayerPrefs.js (toggles, method migration, Asr school, city), the defaults in
// src/native/adhan/schedule.js (enabled by default, daily-ward reminder), the first-run
// decision (src/native/adhan/setup.js) and the time-zone city fallback (tzCities.js).
// Run: npm run test:native
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// a tiny in-memory localStorage + window (prayerPrefs reads both)
const mem = new Map();
globalThis.localStorage = {
  getItem: k => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: k => { mem.delete(k); },
};
globalThis.window = new EventTarget();
beforeEach(() => mem.clear());

const prefs = await import('../src/prayerPrefs.js');
const { normalizeSettings, buildPlan, wirdOn, planId, isPlanId, TEST_ID, SNOOZE_ID, IOS_BUDGET, DEFAULT_SETTINGS } = await import('../src/native/adhan/schedule.js');
const { setupDecision, RETRY_AFTER_MS, MAX_ASKS } = await import('../src/native/adhan/setup.js');
const { cityForTimeZone, TZ_CITY_COUNT, TZ_CITY_ZONES } = await import('../src/native/adhan/tzCities.js');
const { localTimes } = await import('../src/native/adhan/times.js');

const CAIRO = { lat: 30.0444, lon: 31.2357, tz: 'Africa/Cairo', method: '5', name: 'القاهرة' };
const NOW = Date.UTC(2026, 10, 23, 8, 0);   // 23 Nov 2026 10:00 Cairo, 03:00 New York

// ── per-prayer toggles ───────────────────────────────────────────────────────
test('toggles: nothing stored → all on in the app, all off on the website', () => {
  assert.deepEqual(prefs.readAlarms(true), { Fajr: true, Dhuhr: true, Asr: true, Maghrib: true, Isha: true });
  assert.deepEqual(prefs.readAlarms(false), { Fajr: false, Dhuhr: false, Asr: false, Maghrib: false, Isha: false });
  assert.equal(prefs.storedAlarms(), null);
});

test('toggles: an explicit choice is kept, even all off', () => {
  localStorage.setItem('nq_pray_alarms', JSON.stringify({ Fajr: true }));
  assert.deepEqual(prefs.readAlarms(true), { Fajr: true, Dhuhr: false, Asr: false, Maghrib: false, Isha: false });
  prefs.writeAlarms({ Fajr: false, Dhuhr: false, Asr: false, Maghrib: false, Isha: false });
  assert.ok(Object.values(prefs.readAlarms(true)).every(v => v === false), 'all off stays off');
  localStorage.setItem('nq_pray_alarms', 'not json');
  assert.deepEqual(prefs.readAlarms(true).Fajr, true, 'unreadable → treated as never chosen');
});

test('every change fires the shared event', () => {
  const seen = [];
  const off = prefs.onPrayChange(d => seen.push(d.what));
  prefs.writeAlarms({ Fajr: true });
  prefs.setMethod('4');
  prefs.setMethod('999');                 // unknown id: ignored, no event
  prefs.setSchool(1);
  prefs.saveCity({ lat: 21.4225, lon: 39.8262, name: 'مكة', source: 'gps' });
  off();
  prefs.setSchool(0);
  assert.deepEqual(seen, ['alarms', 'method', 'school', 'city']);
});

// ── method, Asr school, city ────────────────────────────────────────────────
test('method: v2 id, migrated old id, else the zone suggestion', () => {
  assert.equal(prefs.savedMethod(), null);
  assert.equal(prefs.currentMethod('Africa/Cairo'), '5');
  assert.equal(prefs.currentMethod('America/Chicago'), '2');
  assert.equal(prefs.currentMethod('Asia/Tokyo'), '3');
  localStorage.setItem('nq_pray_method', '8');          // first version's id for Kuwait
  assert.equal(prefs.savedMethod(), '9');
  localStorage.setItem('nq_pray_method_v2', '13');
  assert.equal(prefs.currentMethod('Africa/Cairo'), '13');
});

test('Asr school: majority by default, Hanafi stored as 1', () => {
  assert.equal(prefs.readSchool(), 0);
  prefs.setSchool(1);
  assert.equal(localStorage.getItem('nq_pray_school'), '1');
  assert.equal(prefs.readSchool(), 1);
  prefs.setSchool(0);
  assert.equal(localStorage.getItem('nq_pray_school'), null);
});

test('Hanafi Asr is later than the majority Asr; other prayers unchanged', () => {
  const day = { y: 2026, mo: 11, d: 23 };
  const std = localTimes(CAIRO, day);
  const han = localTimes({ ...CAIRO, school: 1 }, day);
  const mins = t => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  const diff = mins(han.Asr) - mins(std.Asr);
  assert.ok(diff > 30 && diff < 90, `Hanafi Asr ${han.Asr} vs ${std.Asr}`);
  for (const k of ['Fajr', 'Dhuhr', 'Maghrib', 'Isha']) assert.equal(han[k], std[k], k);
});

test('city: saved with its source; approximate flag; a new city clears the old zone', () => {
  assert.equal(prefs.readPlace(), null);
  prefs.saveCity({ lat: 30.0444, lon: 31.2357, name: 'القاهرة', tz: 'Africa/Cairo', source: 'tz' });
  assert.equal(prefs.placeIsApprox(), true);
  assert.equal(prefs.readPlace().tz, 'Africa/Cairo');
  prefs.saveCity({ lat: 31.2001, lon: 29.9187, name: 'الإسكندرية', source: 'search' });
  assert.equal(prefs.placeIsApprox(), false);
  assert.equal(prefs.readPlace().tz, '', 'the prayer page learns the new zone from aladhan');
  assert.equal(prefs.readPlace().name, 'الإسكندرية');
});

// ── adhan defaults ───────────────────────────────────────────────────────────
test('adhan settings: on by default; a stored «off» stays off', () => {
  assert.equal(DEFAULT_SETTINGS.enabled, true);
  assert.equal(normalizeSettings(null).enabled, true);
  assert.equal(normalizeSettings({}).enabled, true);
  assert.equal(normalizeSettings({ enabled: false }).enabled, false);
  assert.equal(normalizeSettings(null).dailyAyah, true);
});

test('first run plans the five adhans with no settings saved', () => {
  const p = buildPlan({
    now: NOW, settings: normalizeSettings(null), alarms: prefs.readAlarms(true), city: CAIRO,
    getTimes: d => localTimes(CAIRO, d), limit: IOS_BUDGET,
  });
  const today = p.filter(e => e.kind === 'prayer' && e.date === '2026-11-23').map(e => e.prayer);
  assert.deepEqual(today, ['Dhuhr', 'Asr', 'Maghrib', 'Isha']);   // Fajr already passed at 10:00
  assert.ok(p.some(e => e.kind === 'ayah'), 'daily ayah on by default');
});

// ── daily-ward reminder ─────────────────────────────────────────────────────
test('ward reminder: not chosen → follows whether a ward is set; explicit choice wins', () => {
  const s = normalizeSettings(null);
  assert.equal(s.wird, null);
  assert.equal(wirdOn(s, false), false);
  assert.equal(wirdOn(s, true), true);
  assert.equal(wirdOn(normalizeSettings({ wird: false }), true), false);
  assert.equal(wirdOn(normalizeSettings({ wird: true }), false), true);
  assert.equal(normalizeSettings({ wirdTime: '25:99x' }).wirdTime, '20:00');
});

test('ward reminder: one a day at its time (device clock), skipped on a done day', () => {
  const settings = normalizeSettings({ enabled: false, dailyAyah: false, wird: true, wirdTime: '20:30', days: 3 });
  const p = buildPlan({ now: NOW, settings, alarms: {}, city: CAIRO, getTimes: () => null, limit: 100, ward: { set: true, doneDate: '2026-11-22' } });
  assert.equal(p.length, 3);
  p.forEach(e => {
    assert.equal(e.kind, 'wird');
    const d = new Date(e.at);
    assert.equal(`${d.getHours()}:${d.getMinutes()}`, '20:30');   // device zone (America/New_York)
    assert.ok(isPlanId(e.id));
  });
  // NOW is 23 Nov 03:00 in New York: the 23rd is done → only the 24th and 25th
  const q = buildPlan({ now: NOW, settings, alarms: {}, city: null, getTimes: () => null, limit: 100, ward: { set: true, doneDate: '2026-11-23' } });
  assert.ok(!q.some(e => e.date === '2026-11-23'), 'no reminder on the day the ward is done');
  assert.equal(q[0].id, planId({ y: 2026, mo: 11, d: 24 }, 11));
});

test('test-notification id is outside the plan and the snooze', () => {
  assert.equal(isPlanId(TEST_ID), false);
  assert.notEqual(TEST_ID, SNOOZE_ID);
});

// ── first-run decision ──────────────────────────────────────────────────────
test('first run: ask once for location + notifications', () => {
  assert.deepEqual(setupDecision({ notif: 'prompt', hasCity: false, approx: false, state: null, now: NOW }),
    { show: true, askNotif: true, askPlace: true });
  assert.deepEqual(setupDecision({ notif: 'prompt', hasCity: true, approx: true, state: null, now: NOW }),
    { show: true, askNotif: true, askPlace: true });
  assert.deepEqual(setupDecision({ notif: 'prompt-with-rationale', hasCity: true, approx: false, state: null, now: NOW }),
    { show: true, askNotif: true, askPlace: false });
  assert.deepEqual(setupDecision({ notif: 'granted', hasCity: true, approx: true, state: null, now: NOW }),
    { show: true, askNotif: false, askPlace: true });
});

test('first run: nothing to ask → done; never more than twice; second time only after a few days', () => {
  assert.deepEqual(setupDecision({ notif: 'granted', hasCity: true, approx: false, state: null, now: NOW }), { show: false, done: true });
  const once = { count: 1, at: NOW };
  assert.equal(setupDecision({ notif: 'prompt', hasCity: true, approx: true, state: once, now: NOW + 3600e3 }).show, false);
  assert.deepEqual(setupDecision({ notif: 'prompt', hasCity: true, approx: true, state: once, now: NOW + RETRY_AFTER_MS }),
    { show: true, askNotif: true, askPlace: false });
  assert.equal(setupDecision({ notif: 'prompt', hasCity: true, approx: false, state: { count: MAX_ASKS, at: 0 }, now: NOW }).show, false);
  // declined in the OS: nothing more we can ask
  assert.deepEqual(setupDecision({ notif: 'denied', hasCity: true, approx: true, state: once, now: NOW + RETRY_AFTER_MS }), { show: false, done: true });
  assert.equal(setupDecision({ notif: 'prompt', hasCity: false, approx: false, state: { done: true }, now: NOW }).show, false);
});

// ── time-zone city ───────────────────────────────────────────────────────────
test('time-zone city: known zones, names per language, unknown → null', () => {
  const c = cityForTimeZone('Africa/Cairo', 'ar');
  assert.equal(c.name, 'القاهرة');
  assert.equal(c.tz, 'Africa/Cairo');
  assert.equal(cityForTimeZone('Africa/Cairo', 'en').name, 'Cairo');
  assert.equal(cityForTimeZone('Asia/Riyadh', 'fr').name, 'Riyadh');
  assert.equal(cityForTimeZone('Etc/UTC'), null);
  assert.equal(cityForTimeZone(''), null);
  assert.ok(TZ_CITY_COUNT > 80);
});

test('time-zone city: every entry is a real zone with coordinates that fit it', () => {
  // the zone's clock at the city must be within 3 h of the sun's (catches swapped or mistyped lat/lon)
  for (const z of TZ_CITY_ZONES) {
    const c = cityForTimeZone(z);
    assert.ok(Math.abs(c.lat) <= 90 && Math.abs(c.lon) <= 180, z);
    const at = Date.UTC(2026, 0, 15, 12);
    const zoneHour = +new Intl.DateTimeFormat('en-US', { timeZone: z, hour: 'numeric', hourCycle: 'h23' }).format(new Date(at));
    const solarHour = 12 + c.lon / 15;
    const gap = Math.abs(((zoneHour - solarHour) % 24 + 36) % 24 - 12);
    assert.ok(gap <= 3, `${z}: clock ${zoneHour}h vs solar ${solarHour.toFixed(1)}h`);
  }
});
