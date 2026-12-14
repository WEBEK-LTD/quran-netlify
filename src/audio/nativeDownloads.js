// ─── Recitations kept on the phone (app only) ───────────────────────────────
// The website keeps downloaded recitations in its service worker's cache (public/sw.js).
// The app has no service worker, so here the files are written to the app's own storage
// (@capacitor/file-transfer + @capacitor/filesystem), one file per ayah exactly as on
// everyayah.com:  <LibraryNoCloud>/audio/<reader>/<sss><aaa>.mp3
// LibraryNoCloud = iOS Library/NoCloud (not in iCloud backups: the files can be fetched
// again), Android's app files directory. Nothing is ever removed by the OS.
//
// localAudioUrl() is synchronous (the engine asks for an ayah's URL while starting it):
// the list of kept files is mirrored in localStorage and re-read from the folder itself
// when the app starts (initNativeDownloads()). The folder's URL is asked anew at every
// launch: on iOS the app's container path changes with each update.
// window.Capacitor (the app's bridge), not an import: the website bundle stays without it.
const cap = () => (typeof window !== 'undefined' && window.Capacitor) || null;

const LS_INDEX = 'nq_dl_audio_v1';   // { reader: { sssaaa: bytes } }
const DIR = 'audio';
const PARALLEL = 4;

let index = {};
let base = '';
let fsMod = null;
let ftMod = null;
let ready = null;
const subs = new Set();

export const isNativeApp = () => { try { return !!(cap() && cap().isNativePlatform()); } catch { return false; } };

function save() { try { localStorage.setItem(LS_INDEX, JSON.stringify(index)); } catch {} }
function emit() { subs.forEach(fn => { try { fn(); } catch {} }); }
export function onDownloadsChange(fn) { subs.add(fn); return () => subs.delete(fn); }

const code = (s, a) => String(s).padStart(3, '0') + String(a).padStart(3, '0');
const remoteUrl = (reader, s, a) => `https://everyayah.com/data/${reader}/${code(s, a)}.mp3`;

/** (reader, s, a) of an everyayah URL, or null. */
export function parseAudioUrl(url) {
  const m = /\/data\/([^/]+)\/(\d{3})(\d{3})\.mp3$/.exec(String(url || ''));
  return m ? { reader: m[1], s: +m[2], a: +m[3] } : null;
}

async function plugins() {
  if (!fsMod) fsMod = await import('@capacitor/filesystem');
  if (!ftMod) ftMod = await import('@capacitor/file-transfer');
  return { Filesystem: fsMod.Filesystem, Directory: fsMod.Directory, FileTransfer: ftMod.FileTransfer };
}

/** Load the list at once (sync) and check it against the folder (async). App only. */
export function initNativeDownloads() {
  if (ready || !isNativeApp()) return ready || Promise.resolve();
  try { index = JSON.parse(localStorage.getItem(LS_INDEX) || '{}') || {}; } catch { index = {}; }
  ready = (async () => {
    try {
      const { Filesystem, Directory } = await plugins();
      const { uri } = await Filesystem.getUri({ directory: Directory.LibraryNoCloud, path: DIR });
      base = uri.replace(/\/$/, '');
      // the folder is the truth: files the list forgot, entries whose file is gone
      const next = {};
      let readers = [];
      try { readers = (await Filesystem.readdir({ directory: Directory.LibraryNoCloud, path: DIR })).files.filter(f => f.type === 'directory'); } catch {}
      for (const r of readers) {
        try {
          const { files } = await Filesystem.readdir({ directory: Directory.LibraryNoCloud, path: `${DIR}/${r.name}` });
          for (const f of files) {
            const m = /^(\d{6})\.mp3$/.exec(f.name);
            if (m && f.size > 1024) (next[r.name] = next[r.name] || {})[m[1]] = f.size;
          }
        } catch {}
      }
      index = next;
      save();
      emit();
    } catch {}
  })();
  return ready;
}

/** The kept file's URL for the audio element, or null (→ everyayah.com). */
export function localAudioUrl(reader, s, a) {
  if (!base) return null;
  const r = index[reader];
  if (!r || !r[code(s, a)]) return null;
  try { return cap().convertFileSrc(`${base}/${reader}/${code(s, a)}.mp3`); } catch { return null; }
}

export const hasLocal = (reader, s, a) => !!(index[reader] && index[reader][code(s, a)]);

/** Files of a list of (s, a) not kept yet. */
function missing(reader, items) { return items.filter(([s, a]) => !hasLocal(reader, s, a)); }

/**
 * Download files ([s, a] pairs) of one reader. onProgress({ done, failed, total }).
 * → { promise: Promise<{ done, failed, total, cancelled }>, cancel() }
 */
export function downloadFiles(reader, items, onProgress) {
  let cancelled = false;
  const total = items.length;
  let todo = missing(reader, items);
  let done = total - todo.length;
  let failed = 0;
  const report = () => { if (onProgress) onProgress({ done, failed, total }); };
  const promise = (async () => {
    await initNativeDownloads();
    todo = missing(reader, items);          // the folder has been checked now
    done = total - todo.length;
    const { Filesystem, Directory, FileTransfer } = await plugins();
    try { await Filesystem.mkdir({ directory: Directory.LibraryNoCloud, path: `${DIR}/${reader}`, recursive: true }); } catch {}
    report();
    let next = 0;
    let saved = 0;
    await Promise.all(Array.from({ length: Math.min(PARALLEL, todo.length) }, async () => {
      while (!cancelled && next < todo.length) {
        const [s, a] = todo[next++];
        const path = `${DIR}/${reader}/${code(s, a)}.mp3`;
        try {
          const { uri } = await Filesystem.getUri({ directory: Directory.LibraryNoCloud, path });
          await FileTransfer.downloadFile({ url: remoteUrl(reader, s, a), path: uri });
          const st = await Filesystem.stat({ directory: Directory.LibraryNoCloud, path });
          if (!(st.size > 1024)) throw new Error('empty');
          (index[reader] = index[reader] || {})[code(s, a)] = st.size;
          done++;
          if (++saved % 20 === 0) save();
        } catch {
          failed++;
          try { await Filesystem.deleteFile({ directory: Directory.LibraryNoCloud, path }); } catch {}
        }
        report();
      }
    }));
    save();
    emit();
    return { done, failed, total, cancelled };
  })();
  return { promise, cancel() { cancelled = true; } };
}

/** { have, total } for a list of (s, a). */
export function statusOf(reader, items) {
  return { have: items.filter(([s, a]) => hasLocal(reader, s, a)).length, total: items.length };
}

/** { files, bytes } kept, all readers (or one). */
export function summary(reader) {
  let files = 0, bytes = 0;
  for (const [r, list] of Object.entries(index)) {
    if (reader && r !== reader) continue;
    for (const b of Object.values(list)) { files++; bytes += b || 0; }
  }
  return { files, bytes };
}

/** Remove some files ([reader, s, a]) or, with no argument, every kept recitation. */
export async function removeFiles(list) {
  await initNativeDownloads();
  const { Filesystem, Directory } = await plugins();
  if (!list) {
    try { await Filesystem.rmdir({ directory: Directory.LibraryNoCloud, path: DIR, recursive: true }); } catch {}
    index = {};
  } else {
    for (const [reader, s, a] of list) {
      try { await Filesystem.deleteFile({ directory: Directory.LibraryNoCloud, path: `${DIR}/${reader}/${code(s, a)}.mp3` }); } catch {}
      if (index[reader]) { delete index[reader][code(s, a)]; if (!Object.keys(index[reader]).length) delete index[reader]; }
    }
  }
  save();
  emit();
  return { ok: true };
}

/** For tests: plugin stand-ins (node has neither the plugins nor the phone's storage). */
export function _testSetup({ Filesystem, Directory, FileTransfer }) {
  fsMod = { Filesystem, Directory };
  ftMod = { FileTransfer };
  ready = null;
  index = {};
  base = '';
}
