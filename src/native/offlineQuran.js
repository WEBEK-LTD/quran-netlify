// ─── The Quran text and التفسير الميسّر without internet (app only) ──────────
// The app's web assets carry the whole text and tafsir (dist/offline/, made by
// scripts/offline-data.mjs from the same alquran.cloud editions). This module sits in
// front of window.fetch and answers every api.alquran.cloud request for those editions
// itself — /v1/surah/N/<edition> and /v1/ayah/S:A[/<edition>] — in alquran.cloud's own
// response shape, so the Mushaf, tafsir, search, daily ayah, favourites and the adhan
// screen work offline (and open faster online) without each page knowing about it.
// Anything else (translations, other tafsirs) goes to the network as before.
// Installed from boot.js before the rest of the app runs.

const HOST = 'api.alquran.cloud';
const BASE = '/offline/';

let realFetch = null;
let indexP = null;          // Promise<{ editions: {name: file}, meta: [...], starts: [...] } | null>
const files = new Map();    // file → Promise<string[][] | null>

function loadIndex() {
  if (!indexP) {
    indexP = Promise.all([
      realFetch(BASE + 'index.json').then(r => (r.ok ? r.json() : null)),
      realFetch(BASE + 'meta.json').then(r => (r.ok ? r.json() : null)),
    ]).then(([idx, meta]) => {
      const surahs = meta && meta.surahs;
      if (!idx || !idx.editions || !Array.isArray(surahs) || surahs.length !== 114) return null;
      const starts = [];   // global number of each surah's first ayah
      let n = 1;
      for (const s of surahs) { starts.push(n); n += s.numberOfAyahs; }
      return { editions: idx.editions, meta: surahs, starts };
    }).catch(() => null);
  }
  return indexP;
}

function loadEdition(file) {
  if (!files.has(file)) {
    files.set(file, realFetch(BASE + file)
      .then(r => (r.ok ? r.json() : null))
      .then(j => (j && Array.isArray(j.surahs) && j.surahs.length === 114 ? j.surahs : null))
      .catch(() => null));
  }
  return files.get(file);
}

function surahInfo(m) {
  return { number: m.number, name: m.name, englishName: m.englishName, englishNameTranslation: m.englishNameTranslation, revelationType: m.revelationType, numberOfAyahs: m.numberOfAyahs };
}

function reply(data) {
  return new Response(JSON.stringify({ code: 200, status: 'OK', data }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

/** The answer for an alquran.cloud URL, or null when it is not bundled (→ network). */
export async function offlineAnswer(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (u.hostname !== HOST) return null;
  const m = u.pathname.match(/^\/v1\/(surah|ayah)\/(\d+)(?::(\d+))?(?:\/([^/]+))?\/?$/);
  if (!m) return null;
  const [, kind, a, b, edition = ''] = m;
  const idx = await loadIndex();
  if (!idx) return null;
  const file = idx.editions[edition];
  if (!file) return null;
  const surahs = await loadEdition(file);
  if (!surahs) return null;
  const s = +a;
  const meta = idx.meta[s - 1];
  if (!meta) return null;
  const ed = { identifier: edition || file.replace(/\.json$/, '') };
  if (kind === 'surah') {
    if (b) return null;
    return reply({
      ...surahInfo(meta),
      ayahs: surahs[s - 1].map((text, i) => ({ number: idx.starts[s - 1] + i, text, numberInSurah: i + 1 })),
      edition: ed,
    });
  }
  if (!b) return null;           // /ayah/<global number>: not used by the app
  const n = +b;
  const text = surahs[s - 1][n - 1];
  if (typeof text !== 'string') return null;
  return reply({ number: idx.starts[s - 1] + n - 1, text, surah: surahInfo(meta), numberInSurah: n, edition: ed });
}

export function installOfflineQuran() {
  if (realFetch || typeof window === 'undefined' || typeof window.fetch !== 'function') return;
  realFetch = window.fetch.bind(window);
  window.fetch = async function fetchWithOfflineQuran(input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    const method = (init && init.method) || (input && typeof input === 'object' && input.method) || 'GET';
    if (url.indexOf(HOST) !== -1 && String(method).toUpperCase() === 'GET') {
      try {
        const res = await offlineAnswer(url);
        if (res) return res;
      } catch {}
    }
    return realFetch(input, init);
  };
}

/** For tests: plug a fetch that serves /offline/* (node has no web assets). */
export function _setRealFetch(f) { realFetch = f; indexP = null; files.clear(); }
