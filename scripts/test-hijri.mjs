// Hijri calendar (src/hijri.js) against ICU's islamic-umalqura, day by day 1937–2077.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hijriParts, formatHijri } from '../src/hijri.js';

test('Umm al-Qura: same day as ICU for every day of the table', () => {
  const f = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'numeric', year: 'numeric' });
  let bad = 0;
  for (let t = Date.UTC(1937, 2, 14); t < Date.UTC(2077, 10, 1); t += 86400000) {
    const d = new Date(t + 43200000);
    const p = Object.fromEntries(f.formatToParts(d).filter(x => x.type !== 'literal').map(x => [x.type, +x.value]));
    const h = hijriParts(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()), 0);
    if (h.y !== p.year || h.m !== p.month || h.d !== p.day) bad++;
  }
  assert.equal(bad, 0);
});

test('known dates', () => {
  assert.deepEqual(hijriParts(new Date(2026, 1, 18), 0), { y: 1447, m: 9, d: 1 });   // 1 Ramadan 1447
  assert.deepEqual(hijriParts(new Date(2026, 11, 14), 0), { y: 1448, m: 7, d: 5 });
  assert.deepEqual(hijriParts(new Date(2026, 11, 14), -1), { y: 1448, m: 7, d: 4 });
  assert.deepEqual(hijriParts(new Date(2026, 11, 14), 2), { y: 1448, m: 7, d: 7 });
});

test('formatting', () => {
  assert.equal(formatHijri(new Date(2026, 11, 14), 'ar', { adjust: 0 }), '٥ رجب ١٤٤٨ هـ');
  assert.equal(formatHijri(new Date(2026, 11, 14), 'en', { adjust: 0 }), '5 Rajab 1448 AH');
  assert.equal(formatHijri(new Date(2026, 11, 14), 'ur', { adjust: 0 }), '۵ رجب ۱۴۴۸ ھ');
});
