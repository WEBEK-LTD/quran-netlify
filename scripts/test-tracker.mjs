// Prayer & sunnah tracker (src/tracker.js): the worship day, merging with the widgets, the streak.
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k),
};
const T = await import('../src/tracker.js');

test('without prayer times the day turns at 3 AM (local time)', () => {
  T.setDaySource(null);
  assert.equal(T.dayKey(new Date(2027, 1, 19, 2, 30)), '2027-02-18');
  assert.equal(T.dayKey(new Date(2027, 1, 19, 3, 30)), '2027-02-19');
});

test('with prayer times the day turns at Fajr', () => {
  // Fajr at 05:05 local
  T.setDaySource(ms => {
    const d = new Date(ms);
    const fajr = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 5, 5).getTime();
    const base = ms < fajr ? new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1) : d;
    return T.civilKey(base);
  });
  assert.equal(T.dayKey(new Date(2027, 1, 19, 4, 30)), '2027-02-18');   // witr before Fajr: last night
  assert.equal(T.dayKey(new Date(2027, 1, 19, 5, 10)), '2027-02-19');
  T.setDaySource(null);
});

test('toggle, merge (newer day wins) and streak', () => {
  store.clear();
  const k = '2027-02-19';
  assert.equal(T.toggle('salah', 'fajr', k), true);
  assert.equal(T.toggle('salah', 'fajr', k), false);
  for (const p of T.SALAH) T.toggle('salah', p, k);
  assert.equal(Object.keys(T.getDay(k).salah).length, 5);
  // the widgets ticked yesterday (newer) and sent an older copy of today
  const changed = T.mergeTracker({ days: {
    '2027-02-18': { salah: { fajr: 1, dhuhr: 1, asr: 1, maghrib: 1, isha: 1 }, sunnah: { witr: 1 }, at: Date.now() + 1000 },
    [k]: { salah: {}, sunnah: {}, at: 1 },
    'bad': { salah: {} },
  } });
  assert.equal(changed, true);
  assert.equal(Object.keys(T.getDay(k).salah).length, 5, 'the newer local day is kept');
  assert.equal(T.getDay('2027-02-18').sunnah.witr, 1);
  assert.equal(T.readTracker().days.bad, undefined);
  T.setDaySource(() => k);
  assert.equal(T.salahStreak(), 2);
  T.setDaySource(() => '2027-02-20');   // today not complete yet: counts up to yesterday
  assert.equal(T.salahStreak(), 2);
  T.setDaySource(null);
});

test('rawatib rak’ahs (witr and duha are not counted)', () => {
  const day = { salah: {}, sunnah: { fajr_before: 1, dhuhr_before: 1, witr: 1, duha: 1 } };
  assert.equal(T.rawatibDone(day), 6);
});
