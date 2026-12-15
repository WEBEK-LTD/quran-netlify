// Builds the small hadith data bundled with the site/app (src/data/hadith/), from
// fawazahmed0/hadith-api (public domain, Unlicense — https://github.com/fawazahmed0/hadith-api).
// Run by hand when the book list or the daily list changes:  node scripts/hadith-data.mjs
//
// Everything else is read by the visitor's device from the API's CDN (jsDelivr) when opened,
// so our server stores no hadith data. Output (committed, a few hundred KB, each file its
// own lazy chunk):
//   index.json           per book: hadith count, translation languages, download sizes and
//                        the sections (id, English name, hadith numbers as runs)
//   nawawi.json          الأربعون النووية in full: Arabic + every translation the API has
//   qudsi.json           الأحاديث القدسية (Forty Hadith Qudsi) in full, the same way
//   daily/<lang>.json    «حديث اليوم»: the hadith of daily-refs.js — ara.json holds
//                        { book, number, text, grade }, the others the translations
//
// Sources tried in order: jsDelivr (what the app uses), then GitHub raw (the same repository
// and branch). Downloads are kept in .hadith-data/ so a re-run is quick.
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { DAILY_REFS } from '../src/data/hadith/daily-refs.js';
import { SECTIONS_AR } from '../src/data/hadith/sections-ar.js';
import { BOOK_IDS, BUNDLED, TRANSLATION_LANGS, apiUrls, apiPath, cleanText, isFeaturable } from '../src/hadith/core.js';

const root = resolve(import.meta.dirname, '..');
const cache = resolve(root, '.hadith-data');
const out = resolve(root, 'src/data/hadith');
const BASES = ['https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1', 'https://raw.githubusercontent.com/fawazahmed0/hadith-api/1'];

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function fetchText(path) {
  const file = resolve(cache, path.replace(/\//g, '__') + '.json');
  if (existsSync(file)) return readFileSync(file, 'utf8');
  let err;
  for (const base of BASES) {
    for (let i = 0; i < 3; i++) {
      try {
        const res = await fetch(`${base}/${path}.min.json`);
        if (res.status === 404) { err = new Error(`404 ${path}`); break; }
        if (!res.ok) throw new Error(`HTTP ${res.status} ${path}`);
        const t = await res.text();
        JSON.parse(t);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, t);
        return t;
      } catch (e) { err = e; await sleep(500 * 2 ** i); }
    }
  }
  throw err;
}
const fetchJson = async path => JSON.parse(await fetchText(path));
async function headSize(path) {
  for (const base of BASES) {
    try {
      // uncompressed: what a downloaded book takes on the device
      const res = await fetch(`${base}/${path}.min.json`, { method: 'HEAD', headers: { 'accept-encoding': 'identity' } });
      const n = +res.headers.get('content-length');
      if (res.ok && n) return n;
    } catch {}
  }
  return 0;
}
async function pool(items, n, fn) {
  const res = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (next < items.length) { const i = next++; res[i] = await fn(items[i], i); }
  }));
  return res;
}

// apiUrls() must point at the files this script reads (the test checks the same).
if (!apiUrls(apiPath('ara', 'bukhari', { hadith: 1 }))[0].startsWith(BASES[0] + '/editions/ara-bukhari/1.min.json')) throw new Error('CDN path mismatch');

const editions = await fetchJson('editions');
const info = await fetchJson('info');

function runsOf(numbers) {
  const runs = [];
  for (const n of numbers) {
    const k = runs.length;
    if (k && Number.isInteger(n) && Number.isInteger(runs[k - 2]) && n === runs[k - 1] + 1) runs[k - 1] = n;
    else runs.push(n, n);
  }
  return runs;
}

const index = { source: 'fawazahmed0/hadith-api@1', license: 'Unlicense', books: {} };
for (const book of BOOK_IDS) {
  const ed = editions[book];
  if (!ed) throw new Error(`no edition list for ${book}`);
  const have = new Set(ed.collection.map(c => c.name));
  if (!have.has(`ara-${book}`)) throw new Error(`no Arabic edition for ${book}`);
  const langs = TRANSLATION_LANGS.filter(l => have.has(`${l}-${book}`));
  const meta = info[book].metadata;
  const hadiths = info[book].hadiths;
  const bySection = new Map();
  for (const h of hadiths) {
    const s = h.reference.book;
    if (!bySection.has(s)) bySection.set(s, []);
    bySection.get(s).push(h.hadithnumber);
  }
  const names = SECTIONS_AR[book] || [];
  if (Object.keys(meta.sections).length !== names.length) throw new Error(`${book}: ${Object.keys(meta.sections).length} sections in the API, ${names.length} Arabic names`);
  const sections = [...bySection.keys()].sort((a, b) => {
    const ua = a === 0 && !meta.sections['0'], ub = b === 0 && !meta.sections['0'];
    return ua - ub || a - b;   // the API's unnamed section 0 last
  }).map(s => [s, String(meta.sections[String(s)] || '').trim(), runsOf(bySection.get(s).sort((a, b) => a - b))]);
  const count = hadiths.filter(h => Number.isInteger(h.hadithnumber)).length;
  const size = {};
  for (const l of ['ara', ...langs]) size[l] = await headSize(apiPath(l, book));
  index.books[book] = { count, entries: hadiths.length, langs, size, sections };
  console.log(`${book}: ${count} hadith (${hadiths.length} entries), ${sections.length} sections, translations ${langs.join(' ')}`);
}

mkdirSync(resolve(out, 'daily'), { recursive: true });
writeFileSync(resolve(out, 'index.json'), JSON.stringify(index));

// The two small books, whole.
for (const book of BUNDLED) {
  const langs = index.books[book].langs;
  const ar = await fetchJson(apiPath('ara', book));
  const tr = Object.fromEntries(await Promise.all(langs.map(async l => [l, await fetchJson(apiPath(l, book))])));
  const items = ar.hadiths.map(h => {
    const t = {};
    for (const l of langs) {
      const x = tr[l].hadiths.find(y => y.hadithnumber === h.hadithnumber);
      if (x && cleanText(x.text)) t[l] = x.text;
    }
    // no grade in the API for these books: kept as null, shown as «لم يُذكر الحكم»
    return { book, number: h.hadithnumber, text: h.text, grade: null, grades: h.grades || [], tr: t };
  });
  if (!items.length || items.some(x => !cleanText(x.text))) throw new Error(`${book}: empty text`);
  writeFileSync(resolve(out, `${book}.json`), JSON.stringify({ book, langs, hadiths: items }));
  console.log(`${book}.json: ${items.length} hadith, ${langs.join(' ')}`);
}

// Hadith of the day: Arabic + every translation language, from the per-hadith files.
const daily = { ara: [] };
for (const l of TRANSLATION_LANGS) daily[l] = [];
await pool(DAILY_REFS, 6, async ([book, n], i) => {
  const ar = await fetchJson(apiPath('ara', book, { hadith: n }));
  const h = ar.hadiths[0];
  if (!h || h.hadithnumber !== n || !cleanText(h.text)) throw new Error(`daily ${book} ${n}: missing`);
  if (!isFeaturable(book, h.grades)) throw new Error(`daily ${book} ${n}: not صحيح/حسن`);
  daily.ara[i] = { book, number: n, ...(h.arabicnumber && h.arabicnumber !== n ? { arabicnumber: h.arabicnumber } : {}), text: h.text, grade: 'صحيح', basis: 'sahihayn' };
  for (const l of TRANSLATION_LANGS) {
    let t = null;
    if (index.books[book].langs.includes(l)) {
      try { t = cleanText((await fetchJson(apiPath(l, book, { hadith: n }))).hadiths[0]?.text) || null; } catch { t = null; }
    }
    daily[l][i] = t;
  }
});
for (const [l, arr] of Object.entries(daily)) writeFileSync(resolve(out, 'daily', `${l}.json`), JSON.stringify(arr));
console.log(`daily: ${DAILY_REFS.length} hadith; missing translations: ${TRANSLATION_LANGS.map(l => `${l} ${daily[l].filter(x => !x).length}`).join(', ')}`);
