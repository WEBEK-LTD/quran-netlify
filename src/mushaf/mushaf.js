// The printed mushafs of the «صفحة كاملة» view, page by page, each as printed:
//  - madani:  Madinah Mushaf (Hafs, King Fahd Complex 1421H), 604 pages, the print's own lines, a font
//             per page (public/mushaf/madani/, scripts/build-mushaf.py);
//  - turkish: the Turkish mushaf of Diyanet (Hafs), 605 pages;
//  - warsh, qalun: the King Fahd Complex's Warsh and Qalun mushafs, 604 pages each;
//  - indopak: the Indo-Pak 13-line mushaf (Taj Company layout), 847 pages, in the Complex's Nastaleeq
//             (public/mushaf/<id>/, one font per mushaf, scripts/build-mushaf-editions.py).
// A page is fetched the first time it is opened and kept on the device (IndexedDB), so pages read once
// open offline; «احفظ المصحف على جهازي» keeps all of them. Until a font is there, the page shows the same
// lines in the Quran font of the settings.
import { PAGE_FIRST as MADANI_FIRST } from './madaniPages';
import { JUZ_DATA } from '../data';

const SITE = 'https://nuralquran.net';
const isNative = () => { try { return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); } catch { return false; } };
const base = id => `${isNative() ? SITE : ''}/mushaf/${id}/`;
const pad = n => String(n).padStart(3, '0');

/** hafs: the ayahs are numbered as in the rest of the site (listening, tafsir, tools work on them). */
export const EDITIONS = [
  { id: 'madani', name: 'مصحف المدينة', riwaya: 'رواية حفص عن عاصم', hafs: true, size: 'نحو ١١٠ م.ب',
    credit: 'خط مصحف المدينة النبوية ونصّه من مجمع الملك فهد لطباعة المصحف الشريف.' },
  { id: 'turkish', name: 'المصحف التركي', riwaya: 'رواية حفص عن عاصم', hafs: true, size: 'نحو ٣ م.ب',
    credit: 'نص المصحف التركي وصفحاته من رئاسة الشؤون الدينية التركية (بيانات مفتوحة برخصة CC BY 4.0)، بخط «شهرزاد الجديد» من SIL.' },
  { id: 'indopak', name: 'المصحف الهندي الباكستاني (١٣ سطرًا)', riwaya: 'رواية حفص عن عاصم', hafs: true, size: 'نحو ٤ م.ب',
    credit: 'أسطر المصحف الهندي الباكستاني ذي الثلاثة عشر سطرًا من مشروع «Open 13-line Mushaf» (برخصة CC BY 4.0) عن مكتبة القرآن الشاملة (QUL)، بخط النستعليق من مجمع الملك فهد لطباعة المصحف الشريف.' },
  { id: 'warsh', name: 'مصحف ورش', riwaya: 'رواية ورش عن نافع', hafs: false, size: 'نحو ٣ م.ب',
    credit: 'نص رواية ورش وخطّها وصفحاتها من مجمع الملك فهد لطباعة المصحف الشريف.' },
  { id: 'qalun', name: 'مصحف قالون', riwaya: 'رواية قالون عن نافع', hafs: false, size: 'نحو ٣ م.ب',
    credit: 'نص رواية قالون وخطّها وصفحاتها من مجمع الملك فهد لطباعة المصحف الشريف.' },
];
export const editionById = id => EDITIONS.find(e => e.id === id) || EDITIONS[0];

// ── where things are, per mushaf ──
const cmp = (s1, a1, s2, a2) => (s1 - s2) || (a1 - a2);
function makeMeta(id, pages, first, juz, widthEm, basmala, extra = {}) {
  return {
    id, PAGES: pages, WIDTH_EM: widthEm, BASMALA: basmala, LINES: 15, LINE_EM: 1.75, FONT: 'font.woff2', ...extra,
    /** The page holding surah:ayah (in this mushaf's own ayah count). */
    pageOf(surah, ayah = 1) {
      let lo = 0, hi = pages - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        const [s, a] = first[mid];
        if (cmp(s, a, surah, ayah) <= 0) lo = mid; else hi = mid - 1;
      }
      return lo + 1;
    },
    firstAyahOf: n => first[Math.min(pages, Math.max(1, n)) - 1],
    juzOfPage: n => juz[Math.min(pages, Math.max(1, n)) - 1],
    /** Is surah s (any of its ayahs) on page n? */
    surahOn(s, n) {
      const from = this.pageOf(s, 1);
      let to = pages;
      if (s < 114) {
        to = this.pageOf(s + 1, 1);
        const [fs, fa] = first[to - 1];
        if (fs === s + 1 && fa === 1) to -= 1;   // the next surah opens its page: this one ended before
      }
      return from <= n && n <= to;
    },
  };
}

const MADANI_JUZ = MADANI_FIRST.map(([s, a]) => {
  let j = 1;
  for (const x of JUZ_DATA) if (cmp(x.surah, x.ayah, s, a) <= 0) j = x.juz;
  return j;
});
export const MADANI = makeMeta('madani', 604, MADANI_FIRST, MADANI_JUZ, 19.3, '');

const LOADERS = {
  turkish: () => import('./editions/turkish.js'),
  warsh: () => import('./editions/warsh.js'),
  qalun: () => import('./editions/qalun.js'),
  indopak: () => import('./editions/indopak.js'),
};
const metaP = new Map();
/** → Promise<meta> of a mushaf (madani at once). */
export function loadMeta(id) {
  if (id === 'madani' || !LOADERS[id]) return Promise.resolve(MADANI);
  if (!metaP.has(id)) {
    const p = LOADERS[id]().then(m => makeMeta(id, m.PAGES, m.PAGE_FIRST, m.PAGE_JUZ, m.WIDTH_EM, m.BASMALA,
      { LINES: m.LINES, LINE_EM: m.LINE_EM, FONT: m.FONT }));
    p.catch(() => metaP.delete(id));
    metaP.set(id, p);
  }
  return metaP.get(id);
}

// ── device copy (IndexedDB: 'pages' = layout JSON, 'fonts' = font bytes) ──
// Madani keys are page numbers (as before); the other mushafs use '<id>:<page>' and '<id>' for the font.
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
async function count(store, range) {
  const d = await db();
  if (!d) return 0;
  return new Promise(resolve => {
    try {
      const r = d.transaction(store, 'readonly').objectStore(store).count(range);
      r.onsuccess = () => resolve(r.result || 0);
      r.onerror = () => resolve(0);
    } catch { resolve(0); }
  });
}
const pageKey = (id, n) => (id === 'madani' ? n : `${id}:${n}`);
const pageRange = id => {
  if (typeof IDBKeyRange === 'undefined') return undefined;
  return id === 'madani' ? IDBKeyRange.bound(-Infinity, Infinity) : IDBKeyRange.bound(`${id}:`, `${id}:\uffff`);
};

// ── pages ──
async function fetchPage(id, n, signal) {
  const r = await fetch(`${base(id)}p${pad(n)}.json`, signal ? { signal } : undefined);
  if (!r.ok) throw new Error(`page ${n}: ${r.status}`);
  const j = await r.json();
  if (!j || j.p !== n || !Array.isArray(j.l)) throw new Error(`page ${n}: bad data`);
  return j;
}
const pageP = new Map();
/** → Promise<{ p, w?, l: [line] }> (rejects when it is neither on the device nor reachable) */
export function loadPage(id, n) {
  const key = `${id}:${n}`;
  if (!pageP.has(key)) {
    const p = (async () => {
      const kept = await get('pages', pageKey(id, n));
      if (kept && kept.p === n) return kept;
      const j = await fetchPage(id, n);
      put('pages', pageKey(id, n), j);
      return j;
    })();
    p.catch(() => pageP.delete(key));
    pageP.set(key, p);
  }
  return pageP.get(key);
}

const fontKey = (id, n) => (id === 'madani' ? n : id);
const fontUrl = (meta, n) => `${base(meta.id)}${meta.id === 'madani' ? `f${pad(n)}.woff2` : meta.FONT}`;
export const fontFamily = (id, n) => (id === 'madani' ? `nq-qcf2-${pad(n)}` : `nq-mushaf-${id}`);
const fontP = new Map();
/** Loads the page's font into the document → Promise<boolean> (false: not available now). */
export function loadPageFont(meta, n) {
  const id = meta.id;
  const fam = fontFamily(id, n);
  if (!fontP.has(fam)) {
    const p = (async () => {
      if (typeof FontFace === 'undefined' || !document.fonts) return false;
      let buf = await get('fonts', fontKey(id, n));
      if (!(buf instanceof ArrayBuffer)) {
        const r = await fetch(fontUrl(meta, n));
        if (!r.ok) throw new Error(`font ${fam}: ${r.status}`);
        buf = await r.arrayBuffer();
        put('fonts', fontKey(id, n), buf);
      }
      const face = new FontFace(fam, buf, { display: 'block' });
      await face.load();
      document.fonts.add(face);
      return true;
    })().catch(() => { fontP.delete(fam); return false; });
    fontP.set(fam, p);
  }
  return fontP.get(fam);
}

/** Fetch a page and its font in the background (the next pages while reading). */
export function prefetchPage(meta, n) {
  if (n < 1 || n > meta.PAGES) return;
  loadPage(meta.id, n).then(() => loadPageFont(meta, n)).catch(() => {});
}

// ── the whole mushaf on the device ──
/** → number of pages kept (layout and font). */
export async function keptCount(meta) {
  const id = meta.id;
  if (id === 'madani') {
    const [a, b] = await Promise.all([count('pages', pageRange(id)), count('fonts', pageRange(id))]);
    return Math.min(a, b);
  }
  const [a, f] = await Promise.all([count('pages', pageRange(id)), get('fonts', id)]);
  return f instanceof ArrayBuffer ? a : 0;
}
/** Download every page not on the device yet. onProgress(done, total); stop with signal.abort(). */
export async function downloadAll(meta, onProgress, signal) {
  const id = meta.id;
  let done = 0;
  if (id !== 'madani' && !((await get('fonts', id)) instanceof ArrayBuffer)) {
    const r = await fetch(fontUrl(meta), { signal });
    if (!r.ok) throw new Error(String(r.status));
    await put('fonts', id, await r.arrayBuffer());
  }
  const todo = [];
  for (let n = 1; n <= meta.PAGES; n++) todo.push(n);
  const worker = async () => {
    while (todo.length) {
      if (signal && signal.aborted) return;
      const n = todo.shift();
      const pg = await get('pages', pageKey(id, n));
      if (!pg) await put('pages', pageKey(id, n), await fetchPage(id, n, signal));
      if (id === 'madani' && !((await get('fonts', n)) instanceof ArrayBuffer)) {
        const r = await fetch(fontUrl(meta, n), { signal });
        if (!r.ok) throw new Error(String(r.status));
        await put('fonts', n, await r.arrayBuffer());
      }
      done++;
      if (onProgress) onProgress(done, meta.PAGES);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return done;
}
