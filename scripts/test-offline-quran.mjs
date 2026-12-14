// Unit tests for the app's bundled Quran text / tafsir (src/native/offlineQuran.js) and the
// Hijri calendar (src/hijri.js): npm run test:native (node --test)
import test from 'node:test';
import assert from 'node:assert/strict';
import { SURAHS_META } from '../src/data.js';
import { offlineAnswer, _setRealFetch } from '../src/native/offlineQuran.js';

// a fake dist/offline/: every ayah text is "<edition> s:a"
const meta = { surahs: SURAHS_META.map((m, i) => ({ number: i + 1, name: 'سُورَةُ ' + m[0], englishName: m[1], englishNameTranslation: '', revelationType: '', numberOfAyahs: m[2] })) };
const ed = name => ({ edition: name, surahs: SURAHS_META.map((m, i) => Array.from({ length: m[2] }, (_, a) => `${name} ${i + 1}:${a + 1}`)) });
const served = {
  '/offline/index.json': { v: 1, total: 6236, editions: { 'quran-uthmani': 'quran-uthmani.json', 'ar.uthmani': 'quran-uthmani.json', '': 'quran-uthmani.json', 'quran-simple': 'quran-simple.json', 'ar.muyassar': 'ar.muyassar.json' } },
  '/offline/meta.json': meta,
  '/offline/quran-uthmani.json': ed('quran-uthmani'),
  '/offline/quran-simple.json': ed('quran-simple'),
  '/offline/ar.muyassar.json': ed('ar.muyassar'),
};
let requests = 0;
_setRealFetch(async (url) => { requests++; const body = served[url]; return body ? new Response(JSON.stringify(body)) : new Response('', { status: 404 }); });
const json = async url => { const r = await offlineAnswer(url); return r && r.json(); };

test('the bundle has 6236 ayahs', () => {
  assert.equal(meta.surahs.reduce((a, s) => a + s.numberOfAyahs, 0), 6236);
});

test('surah request: alquran.cloud shape, global numbers', async () => {
  const j = await json('https://api.alquran.cloud/v1/surah/2/ar.uthmani');
  assert.equal(j.code, 200);
  assert.equal(j.data.number, 2);
  assert.equal(j.data.numberOfAyahs, 286);
  assert.equal(j.data.ayahs.length, 286);
  assert.deepEqual(j.data.ayahs[0], { number: 8, text: 'quran-uthmani 2:1', numberInSurah: 1 });
  assert.equal(j.data.ayahs[285].number, 293);
  const last = await json('https://api.alquran.cloud/v1/surah/114/quran-simple');
  assert.equal(last.data.ayahs.at(-1).number, 6236);
  assert.equal(last.data.ayahs.at(-1).text, 'quran-simple 114:6');
});

test('ayah request, with and without an edition; tafsir', async () => {
  const a = await json('https://api.alquran.cloud/v1/ayah/2:255/ar.muyassar');
  assert.equal(a.data.text, 'ar.muyassar 2:255');
  assert.equal(a.data.numberInSurah, 255);
  assert.equal(a.data.number, 262);
  assert.equal(a.data.surah.name, 'سُورَةُ البقرة');
  const d = await json('https://api.alquran.cloud/v1/ayah/1:1');
  assert.equal(d.data.text, 'quran-uthmani 1:1');
});

test('not bundled → null (the network answers)', async () => {
  assert.equal(await offlineAnswer('https://api.alquran.cloud/v1/surah/2/en.sahih'), null);
  assert.equal(await offlineAnswer('https://api.alquran.cloud/v1/ayah/2:999/ar.muyassar'), null);
  assert.equal(await offlineAnswer('https://api.alquran.cloud/v1/surah/115/quran-simple'), null);
  assert.equal(await offlineAnswer('https://api.alquran.cloud/v1/ayah/262'), null);
  assert.equal(await offlineAnswer('https://api.aladhan.com/v1/timings'), null);
});

test('files are read once', async () => {
  const before = requests;
  await json('https://api.alquran.cloud/v1/surah/3/ar.muyassar');
  await json('https://api.alquran.cloud/v1/surah/4/ar.muyassar');
  assert.equal(requests, before);
});

test('no bundle (website, old build) → null', async () => {
  _setRealFetch(async () => new Response('', { status: 404 }));
  assert.equal(await offlineAnswer('https://api.alquran.cloud/v1/surah/1/ar.uthmani'), null);
});
