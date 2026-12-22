// The printed Madani mushaf, page by page (604 pages × 15 lines, Hafs, King Fahd Complex 1421H).
// Each page is a small layout file plus the page's own font (public/mushaf/madani/, made by
// scripts/build-mushaf.py). A page is fetched the first time it is opened and kept on the device
// (IndexedDB), so pages read once open offline; «تنزيل المصحف كاملاً» keeps all of them.
// Until a page's font is there, the page shows the same 15 lines in the Quran font of the settings.
import { PAGE_FIRST } from './madaniPages';
import { JUZ_DATA } from '../data';

export const PAGES = 604;
const SITE = 'https://nuralquran.net';
const isNative = () => { try { return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); } catch { return false; } };
const base = () => `${isNative() ? SITE : ''}/mushaf/madani/`;
const pad = n => String(n).padStart(3, '0');

// ── device copy (IndexedDB: 'pages' = layout JSON, 'fonts' = font bytes) ──
const DB_NAME = 'nq-mushaf';
let dbP = null;
function db() {
  if (!dbP) {
    dbP = new Promise(resolve => {
      try {
        if (typeof indexedDB === 'undefined') return resolve(null);
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const d = req.result;
          if (!d.objectStoreNames.contains('pages')) d.createObjectStore('pages');
          if (!d.objectStoreNames.contains('fonts')) d.createObjectStore('fonts');
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch { resolve(null); }
    });
  }
  return dbP;
}
async function get(store, key) {
  const d = await db();
  if (!d) return undefined;
  return new Promise(resolve => {
    try {
      const r = d.transaction(store, 'readonly').objectStore(store).get(key);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve(undefined);
    } catch { resolve(undefined); }
  });
}
async function put(store, key, val) {
  const d = await db();
  if (!d) return;
  await new Promise(resolve => {
    try {
      const t = d.transaction(store, 'readwrite');
      t.objectStore(store).put(val, key);
      t.oncomplete = t.onerror = t.onabort = () => resolve();
    } catch { resolve(); }
  });
}
async function count(store) {
  const d = await db();
  if (!d) return 0;
  return new Promise(resolve => {
    try {
      const r = d.transaction(store, 'readonly').objectStore(store).count();
      r.onsuccess = () => resolve(r.result || 0);
      r.onerror = () => resolve(0);
    } catch { resolve(0); }
  });
}

// ── pages ──
const pageP = new Map();
/** → Promise<{ p, l: [line] }> (rejects when it is neither on the device nor reachable) */
export function loadPage(n) {
  if (!pageP.has(n)) {
    const p = (async () => {
      const kept = await get('pages', n);
      if (kept && kept.p === n) return kept;
      const r = await fetch(`${base()}p${pad(n)}.json`);
      if (!r.ok) throw new Error(`page ${n}: ${r.status}`);
      const j = await r.json();
      if (!j || j.p !== n || !Array.isArray(j.l)) throw new Error(`page ${n}: bad data`);
      put('pages', n, j);
      return j;
    })();
    p.catch(() => pageP.delete(n));
    pageP.set(n, p);
  }
  return pageP.get(n);
}

const fontP = new Map();
export const fontFamily = n => `nq-qcf2-${pad(n)}`;
/** Loads the page's font into the document → Promise<boolean> (false: not available now). */
export function loadPageFont(n) {
  if (!fontP.has(n)) {
    const p = (async () => {
      if (typeof FontFace === 'undefined' || !document.fonts) return false;
      let buf = await get('fonts', n);
      if (!(buf instanceof ArrayBuffer)) {
        const r = await fetch(`${base()}f${pad(n)}.woff2`);
        if (!r.ok) throw new Error(`font ${n}: ${r.status}`);
        buf = await r.arrayBuffer();
        put('fonts', n, buf);
      }
      const face = new FontFace(fontFamily(n), buf, { display: 'block' });
      await face.load();
      document.fonts.add(face);
      return true;
    })().catch(() => { fontP.delete(n); return false; });
    fontP.set(n, p);
  }
  return fontP.get(n);
}

/** Fetch a page and its font in the background (the next pages while reading). */
export function prefetchPage(n) {
  if (n < 1 || n > PAGES) return;
  loadPage(n).then(() => loadPageFont(n)).catch(() => {});
}

// ── where things are ──
const cmp = (s1, a1, s2, a2) => (s1 - s2) || (a1 - a2);
/** The page holding surah:ayah (Kufi/Hafs count). */
export function pageOf(surah, ayah = 1) {
  let lo = 0, hi = PAGES - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    const [s, a] = PAGE_FIRST[mid];
    if (cmp(s, a, surah, ayah) <= 0) lo = mid; else hi = mid - 1;
  }
  return lo + 1;
}
export const firstAyahOf = n => PAGE_FIRST[Math.min(PAGES, Math.max(1, n)) - 1];
/** The juz a page opens in. */
export function juzOfPage(n) {
  const [s, a] = firstAyahOf(n);
  let j = 1;
  for (const x of JUZ_DATA) if (cmp(x.surah, x.ayah, s, a) <= 0) j = x.juz;
  return j;
}

// ── the whole mushaf on the device ──
/** → number of pages kept (both layout and font). */
export async function keptCount() {
  const [a, b] = await Promise.all([count('pages'), count('fonts')]);
  return Math.min(a, b);
}
/** Download every page not on the device yet. onProgress(done, total); stop with signal.abort(). */
export async function downloadAll(onProgress, signal) {
  let done = 0;
  const todo = [];
  for (let n = 1; n <= PAGES; n++) todo.push(n);
  const worker = async () => {
    while (todo.length) {
      if (signal && signal.aborted) return;
      const n = todo.shift();
      const [pg, ft] = await Promise.all([get('pages', n), get('fonts', n)]);
      if (!pg) {
        const r = await fetch(`${base()}p${pad(n)}.json`, { signal });
        if (!r.ok) throw new Error(String(r.status));
        await put('pages', n, await r.json());
      }
      if (!(ft instanceof ArrayBuffer)) {
        const r = await fetch(`${base()}f${pad(n)}.woff2`, { signal });
        if (!r.ok) throw new Error(String(r.status));
        await put('fonts', n, await r.arrayBuffer());
      }
      done++;
      if (onProgress) onProgress(done, PAGES);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return done;
}
