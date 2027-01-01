// «حِكم ومعلومات»: the cards' data and the day's order; the Quran text on every card is compared with
// the Mushaf text, hadith with the Nawawi collection, and every word of the interface has six languages.
//   node --test scripts/test-wisdom.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import LOCALE from '../src/locales/wisdom.js';

const root = resolve(import.meta.dirname, '..');
const read = f => readFileSync(resolve(root, f), 'utf8');
const ITEMS = JSON.parse(read('src/data/wisdom.json'));
const Q = JSON.parse(read('scripts/seo-data/quran-uthmani-hafs.json'));
const HAD = JSON.parse(read('src/data/hadith/nawawi.json')).hadiths;
const ar = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
const mushaf = ref => { const [s, r] = ref.split(':'), [a, b = a] = r.split('-').map(Number); let out = []; for (let i = a; i <= b; i++) out.push(`${Q[s - 1][i - 1]} \u06dd${ar(i)}`); return out.join(' '); };

test('wisdom: ids are unique and acceptable to the server, every kind is well filled', () => {
  const ids = new Set();
  for (const x of ITEMS) { assert.match(x.id, /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/); assert.ok(!ids.has(x.id), x.id); ids.add(x.id); }
  for (const k of ['ayah', 'hadith', 'lesson', 'fact']) assert.ok(ITEMS.filter(x => x.kind === k).length >= 20, k);
});

test('wisdom: the Quran text is the Mushaf text, letter for letter', () => {
  for (const x of ITEMS) {
    if (x.kind === 'ayah') assert.equal(x.text[0], mushaf(x.ref), x.id);
    if (x.ayah) assert.equal(x.ayah, mushaf(x.ref), x.id);
  }
});

test('wisdom: each hadith stands in the source, with who collected it and five translations', () => {
  const plain = s => s.replace(/[^\u0621-\u063A\u0641-\u064A\u0671 ]/g, '');
  for (const x of ITEMS.filter(i => i.kind === 'hadith')) {
    assert.ok(plain(HAD.find(h => h.number === x.hadith).text).includes(plain(x.text[0]).slice(1)), x.id);
    assert.equal(x.src.length, 6, x.id); assert.ok(x.gloss.slice(1).every(t => t.trim()), x.id);
  }
});

test('wisdom: lessons and facts are complete in the six languages', () => {
  for (const x of ITEMS.filter(i => i.kind === 'lesson' || i.kind === 'fact')) {
    assert.ok(x.text.length === 6 && x.text.every(t => t.trim()), x.id);
    assert.ok(x.ref || x.more || x.story, `${x.id}: no source`);
  }
});

test('wisdom: the texts stay within the server limits (api/app/Core/Content.php)', () => {
  for (const x of ITEMS) for (const [f, max] of [['text', 800], ['gloss', 800], ['src', 200], ['more', 1200]]) for (const t of x[f] || []) assert.ok([...t].length <= max, `${x.id}.${f} ${[...t].length}`);
});

test('wisdom: every phrase of the page and the prayer card is translated', () => {
  const src = ['src/pages/WisdomPage.jsx', 'src/content/wisdom.js', 'src/motion/NextPrayerCard.jsx'].map(read).join('\n');
  const keys = new Set([...src.matchAll(/\b(?:tr|t)\('([^']+\|(?:wisdom|prayer))'/g)].map(m => m[1]));
  for (const k of ['آيات', 'أحاديث', 'عِبر', 'معلومات', 'آية', 'حديث', 'عبرة', 'معلومة']) keys.add(`${k}|wisdom`);
  assert.ok(keys.size > 30);
  for (const l of ['en', 'tr', 'fr', 'ur', 'id']) for (const k of keys) assert.ok(LOCALE[l][k], `${l}: ${k}`);
});
