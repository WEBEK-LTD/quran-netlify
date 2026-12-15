// ─── Hadith data on the device: CDN requests, the offline cache, downloads, search ──
// Nothing is stored on our server. What the visitor opens is fetched from the API's CDN
// in small pieces (one chapter, or one hadith) and kept in IndexedDB (database
// «nq-hadith»: the website and the app's WebView alike), so it opens again offline.
// «تحميل للقراءة بدون إنترنت» fetches a whole book once and stores it chapter by chapter
// in the same place. The two small books (النووية، القدسية) and «حديث اليوم» are bundled.
//
// Search covers exactly what is on the device: the bundled books, the daily list, the
// chapters and hadith already opened, and the books downloaded. It never downloads a
// book by itself.
import INDEX from '../data/hadith/index.json';
import { SECTIONS_AR } from '../data/hadith/sections-ar.js';
import {
  apiPath, apiUrls, isBundled, sectionOf, allNumbers, normalizeSearch, matches, hasArabic,
  translationFor, cleanText, UI_TO_EDITION,
} from './core.js';
import { dailyEntry } from './daily.js';

export { INDEX };
export const bookIndex = book => INDEX.books[book] || null;

// ── names ────────────────────────────────────────────────────────────────────
/** Section title for the interface language: Arabic for ar/ur, the API's English otherwise. */
export function sectionName(book, section, lang) {
  const [id, en] = section;
  const ar = (SECTIONS_AR[book] || [])[id] || '';
  if (lang === 'ar' || lang === 'ur') return ar || en || '';
  return en || ar || '';
}

const numbersCache = new Map();
export function bookNumbers(book) {
  if (!numbersCache.has(book)) numbersCache.set(book, allNumbers(bookIndex(book)));
  return numbersCache.get(book);
}

// ── bundled books ────────────────────────────────────────────────────────────
const BUNDLE_FILES = import.meta.glob(['../data/hadith/nawawi.json', '../data/hadith/qudsi.json'], { import: 'default' });
const bundles = new Map();
export function loadBundle(book) {
  if (!bundles.has(book)) {
    const f = BUNDLE_FILES[`../data/hadith/${book}.json`];
    bundles.set(book, f ? f() : Promise.resolve(null));
  }
  return bundles.get(book);
}
// One bundled hadith in the API's shape for the given language.
function fromBundle(item, lang3) {
  if (!item) return null;
  const text = lang3 === 'ara' ? item.text : (item.tr || {})[lang3];
  return text ? { hadithnumber: item.number, text, grades: item.grades || [] } : null;
}

// ── IndexedDB ────────────────────────────────────────────────────────────────
//   files: key = API path ('editions/ara-bukhari/sections/3' or 'editions/ara-bukhari/12'),
//          value = { hadiths: [{ hadithnumber, arabicnumber, text, grades }], at }
//   books: key = book id, value = { book, langs: ['ara', 'eng'], at, bytes }   (downloads)
const DB_NAME = 'nq-hadith';
let dbP = null;
function db() {
  if (!dbP) {
    dbP = new Promise(resolve => {
      try {
        if (typeof indexedDB === 'undefined') return resolve(null);
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const d = req.result;
          if (!d.objectStoreNames.contains('files')) d.createObjectStore('files');
          if (!d.objectStoreNames.contains('books')) d.createObjectStore('books');
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch { resolve(null); }
    });
  }
  return dbP;
}
function done(req) {
  return new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
}
async function idb(store, mode, fn) {
  const d = await db();
  if (!d) return undefined;
  try {
    const t = d.transaction(store, mode);
    const r = await fn(t.objectStore(store));
    if (mode === 'readwrite') await new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
    return r;
  } catch (e) {
    if (mode === 'readwrite') throw e;
    return undefined;
  }
}
const idbGet = (store, key) => idb(store, 'readonly', s => done(s.get(key)));
const idbPut = (store, key, val) => idb(store, 'readwrite', s => { s.put(val, key); });
const prefixRange = p => IDBKeyRange.bound(p, p + '￿');

// ── network ──────────────────────────────────────────────────────────────────
export class NotFound extends Error {}
async function fetchApi(path, { signal } = {}) {
  let last = null, missing = 0;
  const urls = apiUrls(path);
  for (const url of urls) {
    try {
      const res = await fetch(url, { signal });
      if (res.status === 404) { missing++; continue; }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      if (signal && signal.aborted) throw e;
      last = e;
    }
  }
  if (missing === urls.length) throw new NotFound(path);
  throw last || new Error('network');
}

// Opened files stay in memory for the session and on the device for later.
const mem = new Map();
const slim = j => ({ hadiths: ((j && j.hadiths) || []).map(h => ({ hadithnumber: h.hadithnumber, arabicnumber: h.arabicnumber, text: h.text, grades: h.grades || [] })), at: Date.now() });
async function getFile(path) {
  if (mem.has(path)) return mem.get(path);
  const p = (async () => {
    const cached = await idbGet('files', path);
    if (cached && Array.isArray(cached.hadiths)) return cached;
    const j = slim(await fetchApi(path));
    idbPut('files', path, j).catch(() => {});
    return j;
  })();
  mem.set(path, p);
  p.catch(() => mem.delete(path));
  return p;
}

// ── reading ──────────────────────────────────────────────────────────────────
/** The hadith of one section, in one language: [{ hadithnumber, arabicnumber, text, grades }]. */
export async function getSection(book, sectionId, lang3 = 'ara') {
  if (isBundled(book)) {
    const b = await loadBundle(book);
    return ((b && b.hadiths) || []).map(it => fromBundle(it, lang3)).filter(Boolean);
  }
  return (await getFile(apiPath(lang3, book, { section: sectionId }))).hadiths;
}

/** One hadith in one language, or null when the edition has no text for it. */
export async function getHadith(book, n, lang3 = 'ara') {
  if (isBundled(book)) {
    const b = await loadBundle(book);
    return fromBundle(((b && b.hadiths) || []).find(it => it.number === n), lang3);
  }
  const d = await dailyEntry(book, n, lang3);
  if (d) {
    if (lang3 === 'ara') return { hadithnumber: n, arabicnumber: d.arabicnumber, text: d.text, grades: [] };
    return { hadithnumber: n, text: d, grades: [] };
  }
  const sec = sectionOf(bookIndex(book), n);
  const secPath = sec ? apiPath(lang3, book, { section: sec[0] }) : null;
  // a downloaded or already opened chapter answers without the network
  if (secPath) {
    const cached = mem.has(secPath) ? await mem.get(secPath).catch(() => null) : await idbGet('files', secPath);
    const hit = cached && (cached.hadiths || []).find(h => h.hadithnumber === n);
    if (hit) return hit;
  }
  let file;
  if (Number.isInteger(n)) {
    try { file = await getFile(apiPath(lang3, book, { hadith: n })); }
    catch (e) { if (e instanceof NotFound) return null; throw e; }
  } else if (secPath) {
    file = await getFile(secPath);
  } else return null;
  const h = (file.hadiths || []).find(x => x.hadithnumber === n) || (Number.isInteger(n) ? file.hadiths[0] : null);
  return h && cleanText(h.text) ? h : null;
}

/** The translation to show: the interface language when the book has it, else English. */
export function translationPlan(book, uiLang) {
  const b = bookIndex(book);
  return translationFor(b ? b.langs : [], uiLang);
}

/** Translation of one hadith; falls back to English when the edition has no text for it. */
export async function getTranslation(book, n, uiLang) {
  const plan = translationPlan(book, uiLang);
  if (!plan) return null;
  let h = await getHadith(book, n, plan.lang3).catch(() => null);
  if (h && cleanText(h.text)) return { ...plan, text: h.text };
  if (plan.lang3 !== 'eng' && (bookIndex(book)?.langs || []).includes('eng')) {
    h = await getHadith(book, n, 'eng').catch(() => null);
    if (h && cleanText(h.text)) return { lang3: 'eng', fallback: true, text: h.text };
  }
  return null;
}

// ── downloads («تحميل للقراءة بدون إنترنت») ─────────────────────────────────
export async function downloads() {
  const all = await idb('books', 'readonly', s => done(s.getAll()));
  return Object.fromEntries((all || []).map(r => [r.book, r]));
}

/** Languages a download takes: Arabic + the translation shown to this visitor (if any). */
export function downloadLangs(book, uiLang) {
  const plan = translationPlan(book, uiLang);
  return plan ? ['ara', plan.lang3] : ['ara'];
}
export function downloadSize(book, langs) {
  const size = (bookIndex(book) || {}).size || {};
  return langs.reduce((t, l) => t + (size[l] || 0), 0);
}

async function fetchWithProgress(url, signal, onBytes) {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (!res.body || !res.body.getReader) { const t = await res.text(); onBytes(t.length); return JSON.parse(t); }
  const reader = res.body.getReader();
  const chunks = [];
  let got = 0;
  for (;;) {
    const { done: end, value } = await reader.read();
    if (end) break;
    chunks.push(value); got += value.length; onBytes(got);
  }
  const all = new Uint8Array(got);
  let o = 0;
  for (const c of chunks) { all.set(c, o); o += c.length; }
  return JSON.parse(new TextDecoder().decode(all));
}

/**
 * Download a whole book (Arabic + translation) and keep it chapter by chapter.
 * onProgress(0..1). Rejects on network failure or abort; a partial download is not marked done.
 */
export async function downloadBook(book, langs, { signal, onProgress } = {}) {
  if (isBundled(book)) return;
  if (!(await db())) throw new Error('storage');
  const total = Math.max(1, downloadSize(book, langs));
  let before = 0;
  for (const lang3 of langs) {
    const path = apiPath(lang3, book);
    let json = null, last = null;
    for (const url of apiUrls(path)) {
      try { json = await fetchWithProgress(url, signal, got => onProgress && onProgress(Math.min(0.99, (before + got) / total))); break; }
      catch (e) { if (signal && signal.aborted) throw e; last = e; }
    }
    if (!json) throw last || new Error('network');
    const bySection = new Map();
    for (const h of json.hadiths || []) {
      const s = h.reference ? h.reference.book : 0;
      if (!bySection.has(s)) bySection.set(s, []);
      bySection.get(s).push(h);
    }
    await idb('files', 'readwrite', store => {
      for (const [s, hs] of bySection) {
        const key = apiPath(lang3, book, { section: s });
        const val = slim({ hadiths: hs });
        store.put(val, key);
        mem.set(key, Promise.resolve(val));
      }
    });
    before += (bookIndex(book).size || {})[lang3] || 0;
  }
  await idbPut('books', book, { book, langs, at: Date.now(), bytes: downloadSize(book, langs) });
  onProgress && onProgress(1);
}

/** Remove a downloaded book (and every chapter / hadith of it kept from reading). */
export async function removeDownload(book) {
  await idb('files', 'readwrite', store => {
    for (const l of ['ara', ...Object.values(UI_TO_EDITION)]) store.delete(prefixRange(`editions/${l}-${book}/`));
  });
  await idb('books', 'readwrite', store => { store.delete(book); });
  for (const k of [...mem.keys()]) if (/^editions\/[a-z]{3}-([a-z]+)\//.exec(k)?.[1] === book) mem.delete(k);
}

// ── search ───────────────────────────────────────────────────────────────────
const KEY_RE = /^editions\/([a-z]{3})-([a-z]+)\/(?:sections\/)?(\d+)$/;
const normCache = new Map();   // key → normalized texts (built once per session)
function normalizedOf(key, hadiths) {
  let n = normCache.get(key);
  if (!n || n.length !== hadiths.length) { n = hadiths.map(h => normalizeSearch(h.text)); normCache.set(key, n); }
  return n;
}

/** What search can see right now: { bundled: [...], books: { bukhari: { chapters, hadith, downloaded } } } */
export async function searchCoverage() {
  const keys = (await idb('files', 'readonly', s => done(s.getAllKeys()))) || [];
  const dl = await downloads();
  const books = {};
  for (const k of keys) {
    const m = KEY_RE.exec(k);
    if (!m || m[1] !== 'ara') continue;
    const b = books[m[2]] || (books[m[2]] = { chapters: 0, hadith: 0, downloaded: !!dl[m[2]] });
    if (k.includes('/sections/')) b.chapters++; else b.hadith++;
  }
  for (const b of Object.keys(dl)) if (!books[b]) books[b] = { chapters: 0, hadith: 0, downloaded: true };
  return { bundled: ['nawawi', 'qudsi', 'daily'], books };
}

/**
 * Search what is on the device. Arabic queries search the Arabic text; Latin queries search
 * the translation in the interface language (and English). → [{ book, number, text, lang3 }]
 */
export async function searchHadith(query, uiLang, { limit = 150 } = {}) {
  const q = normalizeSearch(query);
  if (q.length < 2) return [];
  const arabic = hasArabic(query);
  const want = arabic ? ['ara'] : [...new Set([UI_TO_EDITION[uiLang] || 'eng', 'eng'])];
  const out = [];
  const seen = new Set();
  const add = (book, number, text, lang3) => {
    const id = `${book}:${number}`;
    if (seen.has(id) || out.length >= limit) return;
    seen.add(id);
    out.push({ book, number, text, lang3 });
  };
  const scan = (key, book, hadiths, lang3) => {
    const norms = normalizedOf(key, hadiths);
    for (let i = 0; i < hadiths.length && out.length < limit; i++) {
      if (matches(norms[i], q)) add(book, hadiths[i].hadithnumber, hadiths[i].text, lang3);
    }
  };

  // bundled books and the daily list
  for (const book of ['nawawi', 'qudsi']) {
    const b = await loadBundle(book);
    for (const lang3 of want) {
      const hs = ((b && b.hadiths) || []).map(it => fromBundle(it, lang3)).filter(Boolean);
      scan(`bundle:${book}:${lang3}`, book, hs, lang3);
    }
  }
  const { DAILY_REFS } = await import('../data/hadith/daily-refs.js');
  for (const lang3 of want) {
    const items = await Promise.all(DAILY_REFS.map(([b, n]) => dailyEntry(b, n, lang3)));
    DAILY_REFS.forEach(([book, n], i) => {
      const t = items[i] && (typeof items[i] === 'string' ? items[i] : items[i].text);
      if (t) scan(`daily:${book}:${n}:${lang3}`, book, [{ hadithnumber: n, text: t }], lang3);
    });
  }

  // everything kept on the device, book by book in the home grid order
  const d = await db();
  if (d) {
    const rows = await idb('files', 'readonly', s => new Promise((resolve) => {
      const acc = [];
      const req = s.openCursor();
      req.onsuccess = () => {
        const c = req.result;
        if (!c) return resolve(acc);
        const m = KEY_RE.exec(c.key);
        if (m && want.includes(m[1])) acc.push([c.key, m[2], m[1], c.value.hadiths || []]);
        c.continue();
      };
      req.onerror = () => resolve(acc);
    })) || [];
    const order = Object.keys(INDEX.books);
    rows.sort((a, b) => order.indexOf(a[1]) - order.indexOf(b[1]) || a[0].localeCompare(b[0], 'en', { numeric: true }));
    for (const [key, book, lang3, hs] of rows) {
      if (out.length >= limit) break;
      scan(key, book, hs, lang3);
    }
  }
  return out.sort((a, b) => Object.keys(INDEX.books).indexOf(a.book) - Object.keys(INDEX.books).indexOf(b.book) || a.number - b.number);
}

// ── favourites & «أكمل من حيث توقفت» (this device) ───────────────────────────
const FAV_KEY = 'nq_hadith_favs';
const LAST_KEY = 'nq_hadith_last';
const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} window.dispatchEvent(new CustomEvent('nq-hadith-store')); };

export const getFavs = () => { const v = read(FAV_KEY, []); return Array.isArray(v) ? v : []; };
export const isFav = (book, number) => getFavs().some(f => f.book === book && f.number === number);
export function toggleFav(book, number, text) {
  const favs = getFavs();
  const on = favs.some(f => f.book === book && f.number === number);
  write(FAV_KEY, on ? favs.filter(f => !(f.book === book && f.number === number)) : [{ book, number, text: cleanText(text).slice(0, 400), at: Date.now() }, ...favs].slice(0, 500));
  return !on;
}
export const getLast = () => read(LAST_KEY, null);
export const setLast = (book, number) => write(LAST_KEY, { book, number, at: Date.now() });
