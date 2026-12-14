// Bundles the whole Quran text and التفسير الميسّر into the app (dist/offline/), so the Mushaf,
// tafsir, search, the daily ayah and favourites open without internet.
//
// Run by `npm run build:web-app` (app builds only — the website keeps loading per surah).
// Source: the same api.alquran.cloud editions the app requests one by one, fetched per surah
// (the exact same URLs), checked (114 surahs, 6236 ayahs) and kept in .offline-data/ so a later
// build — and the CI cache — does not download them again.
//   dist/offline/meta.json          surah list (name, englishName, …, numberOfAyahs)
//   dist/offline/<edition>.json     { edition, surahs: [[ayah 1 text, ayah 2 text, …], … ×114] }
//   dist/offline/index.json         { editions: { <edition requested>: <file> }, total }
// The app reads them through src/native/offlineQuran.js (it answers the alquran.cloud requests).
// In CI a failed download fails the build; locally (no CI env) it only warns.
import { mkdirSync, writeFileSync, readFileSync, existsSync, copyFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const cacheDir = resolve(root, '.offline-data');
const outDir = resolve(root, 'dist/offline');
const API = 'https://api.alquran.cloud/v1';
const TOTAL = 6236;
// editions the app asks for, each bundled as its own file: ar.uthmani (the reader, tafsir panel),
// quran-uthmani (adhan notification ayah), quran-simple (search), ar.muyassar (tafsir).
// alquran.cloud serves ar.uthmani and quran-uthmani with small differences (the Bismillah line
// of each surah…), so they are not aliases. /ayah/S:A with no edition: checked below.
const EDITIONS = ['ar.uthmani', 'quran-uthmani', 'quran-simple', 'ar.muyassar'];
const ALIASES = { '': 'ar.uthmani' };
const strict = !!process.env.CI;

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function getJson(url, tries = 5) {
  let err;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
      const j = await res.json();
      if (j.code !== 200 || !j.data) throw new Error(`bad payload ${url}`);
      return j.data;
    } catch (e) { err = e; await sleep(800 * 2 ** i); }
  }
  throw err;
}

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}

function valid(file, meta) {
  try {
    const j = JSON.parse(readFileSync(file, 'utf8'));
    if (!Array.isArray(j.surahs) || j.surahs.length !== 114) return false;
    let n = 0;
    for (let s = 0; s < 114; s++) {
      const list = j.surahs[s];
      if (!Array.isArray(list) || (meta && list.length !== meta[s].numberOfAyahs) || list.some(t => typeof t !== 'string' || !t.trim())) return false;
      n += list.length;
    }
    return n === TOTAL;
  } catch { return false; }
}

async function main() {
  mkdirSync(cacheDir, { recursive: true });
  const metaFile = resolve(cacheDir, 'meta.json');
  let meta = null;
  try { meta = JSON.parse(readFileSync(metaFile, 'utf8')).surahs; } catch {}
  if (!Array.isArray(meta) || meta.length !== 114) {
    const list = await getJson(`${API}/surah`);
    meta = list.map(s => ({ number: s.number, name: s.name, englishName: s.englishName, englishNameTranslation: s.englishNameTranslation, revelationType: s.revelationType, numberOfAyahs: s.numberOfAyahs }));
    if (meta.length !== 114 || meta.reduce((a, s) => a + s.numberOfAyahs, 0) !== TOTAL) throw new Error('surah list: unexpected counts');
    writeFileSync(metaFile, JSON.stringify({ surahs: meta }));
  }

  for (const ed of EDITIONS) {
    const file = resolve(cacheDir, `${ed}.json`);
    if (valid(file, meta)) { console.log(`offline-data: ${ed} (cached)`); continue; }
    const t0 = Date.now();
    const surahs = await pool(meta.map(s => s.number), 6, async s => {
      const d = await getJson(`${API}/surah/${s}/${ed}`);
      return d.ayahs.map(a => String(a.text));
    });
    writeFileSync(file, JSON.stringify({ edition: ed, surahs }));
    if (!valid(file, meta)) throw new Error(`${ed}: incomplete download`);
    console.log(`offline-data: ${ed} downloaded in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }

  // /ayah/S:A without an edition: whichever bundled text it returns
  {
    const d = await getJson(`${API}/ayah/2:255`);
    const hit = EDITIONS.find(ed => JSON.parse(readFileSync(resolve(cacheDir, `${ed}.json`), 'utf8')).surahs[1][254] === String(d.text));
    if (hit) ALIASES[''] = hit; else delete ALIASES[''];
  }

  mkdirSync(outDir, { recursive: true });
  copyFileSync(metaFile, resolve(outDir, 'meta.json'));
  const editions = {};
  for (const ed of EDITIONS) { copyFileSync(resolve(cacheDir, `${ed}.json`), resolve(outDir, `${ed}.json`)); editions[ed] = `${ed}.json`; }
  for (const [alias, ed] of Object.entries(ALIASES)) editions[alias] = `${ed}.json`;
  writeFileSync(resolve(outDir, 'index.json'), JSON.stringify({ v: 1, total: TOTAL, editions }));
  console.log(`offline-data: dist/offline/ ready (${EDITIONS.join(', ')})`);
}

main().catch(e => {
  if (strict) { console.error(`offline-data: ${e.message}`); process.exit(1); }
  console.warn(`offline-data: skipped (${e.message}) — the app will load the text online`);
});
