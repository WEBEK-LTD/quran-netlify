// Islamic calendar: Hijri → civil dates, occasions, fasting rules, greetings (src/calendar.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { hijriParts, hijriToDate, hijriMonthLength } from '../src/hijri.js';
import { dayInfo, fastReminderFor, greetingFor, yearOccasions, upcomingOccasions, occText, isForbiddenFast } from '../src/calendar.js';
import { OCCASIONS } from '../src/data/occasions.js';

const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

test('hijriToDate is the inverse of hijriParts (table and outside it, with adjustments)', () => {
  let bad = 0;
  for (let y = 1300; y <= 1560; y += 3) for (let m = 1; m <= 12; m++) for (const d of [1, 10, 29]) for (const adj of [0, -2, 1]) {
    const h = hijriParts(hijriToDate(y, m, d, adj), adj);
    if (h.y !== y || h.m !== m || h.d !== d) bad++;
  }
  assert.equal(bad, 0);
  assert.equal(ymd(hijriToDate(1448, 9, 1, 0)), '2027-02-08');     // 1 Ramadan 1448
  assert.equal(ymd(hijriToDate(1447, 9, 1, 0)), '2026-02-18');
  assert.equal(ymd(hijriToDate(1448, 9, 1, 1)), '2027-02-07');     // the adjustment moves the day
  assert.ok([29, 30].includes(hijriMonthLength(1448, 9)));
});

test('occasions data: every text has six languages, ids are unique, days are valid', () => {
  const ids = new Set();
  for (const o of OCCASIONS) {
    assert.ok(!ids.has(o.id), o.id); ids.add(o.id);
    for (const k of ['name', 'title', 'body', 'note', 'eveTitle', 'eveBody']) {
      if (o[k] === undefined) continue;
      assert.equal(o[k].length, 6, `${o.id}.${k}`);
      o[k].forEach((t, i) => assert.ok(typeof t === 'string' && t.trim(), `${o.id}.${k}[${i}]`));
    }
    if (o.kind === 'recurring') { assert.ok(o.eveTitle && o.eveBody, o.id); continue; }
    assert.ok(o.m >= 1 && o.m <= 12 && o.d >= 1 && o.d <= 30, o.id);
    assert.ok(o.name, o.id);
    if (o.greet) assert.ok(o.title && o.body, o.id);
  }
  for (const id of ['fast-monday', 'fast-thursday', 'fast-white', 'eid-fitr', 'eid-adha', 'ramadan', 'arafah', 'ashura']) assert.ok(ids.has(id), id);
});

test('fasting: forbidden on the Eid days, none voluntary in Ramadan, white days skip 13 Dhul-Hijjah', () => {
  assert.ok(isForbiddenFast({ m: 10, d: 1 }) && isForbiddenFast({ m: 12, d: 13 }) && !isForbiddenFast({ m: 12, d: 9 }));
  const eid = hijriToDate(1448, 12, 10, 0);
  assert.equal(dayInfo(eid, OCCASIONS, 0).fast, 'forbidden');
  assert.equal(fastReminderFor(eid, OCCASIONS, undefined, 0), null);
  assert.equal(fastReminderFor(hijriToDate(1448, 12, 13, 0), OCCASIONS, undefined, 0), null);
  for (let d = 2; d <= 29; d++) {
    const r = fastReminderFor(hijriToDate(1448, 9, d, 0), OCCASIONS, undefined, 0);
    assert.equal(r, null, `Ramadan ${d}`);
  }
  assert.equal(fastReminderFor(hijriToDate(1448, 9, 1, 0), OCCASIONS, undefined, 0).id, 'ramadan');
});

test('fasting reminders: special days first, then white days, then Monday / Thursday', () => {
  const at = (m, d, y = 1448) => fastReminderFor(hijriToDate(y, m, d, 0), OCCASIONS, undefined, 0);
  assert.equal(at(12, 9).id, 'arafah');
  assert.equal(at(1, 10, 1449).id, 'ashura');
  assert.equal(at(1, 9, 1449).id, 'tasua');
  assert.equal(at(10, 2).id, 'shawwal-six');
  assert.equal(at(7, 13).id, 'fast-white');
  // a plain Monday and Thursday (no white day, not Ramadan)
  let mon = null, thu = null;
  for (let d = new Date(2026, 11, 20); !mon || !thu; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    const i = dayInfo(d, OCCASIONS, 0);
    if (i.h.d >= 12 && i.h.d <= 16) continue;
    if (d.getDay() === 1 && !mon) mon = d;
    if (d.getDay() === 4 && !thu) thu = d;
  }
  assert.equal(fastReminderFor(mon, OCCASIONS, undefined, 0).id, 'fast-monday');
  assert.equal(fastReminderFor(thu, OCCASIONS, undefined, 0).id, 'fast-thursday');
  // the member's choices
  assert.equal(fastReminderFor(mon, OCCASIONS, { monThu: false }, 0), null);
  assert.equal(fastReminderFor(hijriToDate(1448, 7, 13, 0), OCCASIONS, { white: false, monThu: false }, 0), null);
  assert.equal(fastReminderFor(hijriToDate(1448, 12, 9, 0), OCCASIONS, { special: false, monThu: false, white: false }, 0), null);
});

test('greetings: the Eid bar lasts its days, the year is filled in', () => {
  assert.equal(greetingFor(hijriToDate(1448, 10, 1, 0), OCCASIONS, 0).o.id, 'eid-fitr');
  assert.equal(greetingFor(hijriToDate(1448, 10, 1, 0), OCCASIONS, 0).first, true);
  assert.equal(greetingFor(hijriToDate(1448, 10, 3, 0), OCCASIONS, 0).first, false);
  assert.equal(greetingFor(hijriToDate(1448, 10, 4, 0), OCCASIONS, 0), null);
  assert.equal(greetingFor(hijriToDate(1448, 12, 13, 0), OCCASIONS, 0).o.id, 'eid-adha');
  assert.equal(greetingFor(hijriToDate(1448, 7, 5, 0), OCCASIONS, 0), null);
  const ny = OCCASIONS.find(o => o.id === 'hijri-new-year');
  assert.match(occText(ny.body, 'ar', { year: '١٤٤٩ هـ' }), /١٤٤٩ هـ/);
  assert.equal(occText(['ع', 'e', '', '', '', ''], 'tr'), 'ع');      // empty → Arabic
});

test('year list and upcoming occasions', () => {
  const y = yearOccasions(1448, OCCASIONS, 0);
  assert.equal(y[0].o.id, 'hijri-new-year');
  assert.equal(ymd(y.find(x => x.o.id === 'eid-adha').date), ymd(hijriToDate(1448, 12, 10, 0)));
  assert.equal(y.find(x => x.o.id === 'ramadan').days, hijriMonthLength(1448, 9));
  const up = upcomingOccasions(new Date(2027, 1, 8), OCCASIONS, { count: 3, adjust: 0 });
  assert.equal(up[0].o.id, 'ramadan'); assert.equal(up[0].inDays, 0);
  const mid = upcomingOccasions(new Date(2027, 1, 20), OCCASIONS, { count: 1, adjust: 0 });
  assert.equal(mid[0].o.id, 'ramadan');                                 // still running
  const wrap = upcomingOccasions(hijriToDate(1448, 12, 20, 0), OCCASIONS, { count: 1, adjust: 0 });
  assert.equal(wrap[0].o.id, 'hijri-new-year');                         // across the year
});
