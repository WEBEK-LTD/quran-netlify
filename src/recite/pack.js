// The listening pack for the recitation check without internet (app only).
// ~130 MB, downloaded once on request from our server into the app's own storage, next to the
// kept recitations (src/audio/nativeDownloads.js):  <LibraryNoCloud>/recite/v1/{base,ort}/…
// The server builds the pack itself (api/tools/recite-pack/build.sh) and publishes the phone's
// part with its list of files (phone.json: path + size). The list is fetched first and kept with
// the files; each file's size is checked, and a file cut short is fetched again next time.

const cap = () => (typeof window !== 'undefined' && window.Capacitor) || null;
export const isNativeApp = () => { try { return !!(cap() && cap().isNativePlatform()); } catch { return false; } };

export const PACK_VERSION = 'v1';
/** About the size of the phone's pack, for the screen before the list is known. */
export const PACK_APPROX_BYTES = 131e6;
const ORIGIN = `https://api.nuralquran.net/recite-pack/${PACK_VERSION}/`;
const DIR = `recite/${PACK_VERSION}`;
const LS = `nq_recite_pack_${PACK_VERSION}`;   // { files: [{path,size}], have: { path: size } }

let fsMod = null, ftMod = null;
async function plugins() {
  if (!fsMod) fsMod = await import('@capacitor/filesystem');
  if (!ftMod) ftMod = await import('@capacitor/file-transfer');
  return { Filesystem: fsMod.Filesystem, Directory: fsMod.Directory, FileTransfer: ftMod.FileTransfer };
}

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(LS) || 'null');
    if (s && Array.isArray(s.files) && s.have && typeof s.have === 'object') return s;
  } catch {}
  return { files: [], have: {} };
}
function save(s) { try { localStorage.setItem(LS, JSON.stringify(s)); } catch {} }

const isReady = (s) => s.files.length > 0 && s.files.every((f) => s.have[f.path] === f.size);

/** 'ready' | 'partial' | 'none' (from what the app noted; checked against the files before use). */
export function packState() {
  if (!isNativeApp()) return 'none';
  const s = load();
  if (isReady(s)) return 'ready';
  return Object.keys(s.have).length ? 'partial' : 'none';
}

/** { have, total } in bytes (total is approximate until the list was fetched). */
export function packBytes() {
  const s = load();
  const total = s.files.reduce((a, f) => a + f.size, 0) || PACK_APPROX_BYTES;
  const have = s.files.reduce((a, f) => a + (s.have[f.path] === f.size ? f.size : 0), 0);
  return { have, total };
}

async function fetchList() {
  const res = await fetch(ORIGIN + 'phone.json', { cache: 'no-store' });
  if (!res.ok) throw new Error(`list ${res.status}`);
  const j = await res.json();
  const files = (j && Array.isArray(j.files) ? j.files : [])
    .filter((f) => f && typeof f.path === 'string' && /^[a-z0-9_./-]+$/i.test(f.path) && !f.path.includes('..') && f.size > 0)
    .map((f) => ({ path: f.path, size: +f.size }));
  if (!files.some((f) => f.path.startsWith('base/onnx/'))) throw new Error('list incomplete');
  return files;
}

/**
 * Download what is missing. onProgress({ bytes, total }).
 * → { promise: Promise<'ready'|'cancelled'>, cancel() }   (rejects on failure)
 */
// The file transfer plugin cannot stop a download half way: «إيقاف» lets the screen go at once,
// and a download left running in the background is waited for before the next one starts
// (both would write the same file).
let running = Promise.resolve();

export function downloadPack(onProgress) {
  let cancelled = false;
  let onCancel = () => {};
  const stopped = new Promise((resolve) => { onCancel = resolve; });
  const promise = (async () => {
    const { Filesystem, Directory, FileTransfer } = await plugins();
    const s = load();
    const files = await fetchList();
    // a new list (the server rebuilt the pack): files whose size changed are fetched again
    s.files = files;
    for (const p of Object.keys(s.have)) {
      const f = files.find((x) => x.path === p);
      if (!f || f.size !== s.have[p]) delete s.have[p];
    }
    save(s);
    const total = files.reduce((a, f) => a + f.size, 0);
    let bytes = files.reduce((a, f) => a + (s.have[f.path] === f.size ? f.size : 0), 0);
    const report = (extra = 0) => { try { onProgress && onProgress({ bytes: bytes + extra, total }); } catch {} };
    report();
    for (const f of files) {
      if (cancelled) return 'cancelled';
      if (s.have[f.path] === f.size) continue;
      const path = `${DIR}/${f.path}`;
      const folder = path.slice(0, path.lastIndexOf('/'));
      try { await Filesystem.mkdir({ directory: Directory.LibraryNoCloud, path: folder, recursive: true }); } catch {}
      const { uri } = await Filesystem.getUri({ directory: Directory.LibraryNoCloud, path });
      const url = ORIGIN + f.path;
      let listener = null;
      await running;
      if (cancelled) return 'cancelled';
      try {
        try {
          listener = await FileTransfer.addListener('progress', (p) => {
            if (p && p.url === url) report(Math.min(f.size, p.bytes || 0));
          });
        } catch {}
        const job = FileTransfer.downloadFile({ url, path: uri, progress: true });
        running = job.catch(() => {});
        if (await Promise.race([job.then(() => false), stopped.then(() => true)])) {
          // the rest of this file arrives in the background and is fetched again next time
          const l = listener; listener = null;
          running.then(() => { try { l && l.remove(); } catch {} });
          return 'cancelled';
        }
        const st = await Filesystem.stat({ directory: Directory.LibraryNoCloud, path });
        if (st.size !== f.size) throw new Error(`size ${st.size} ≠ ${f.size}`);
      } catch (e) {
        try { await Filesystem.deleteFile({ directory: Directory.LibraryNoCloud, path }); } catch {}
        throw e;
      } finally {
        try { listener && listener.remove(); } catch {}
      }
      s.have[f.path] = f.size; save(s);
      bytes += f.size; report();
    }
    return 'ready';
  })();
  return { promise, cancel() { cancelled = true; onCancel(); } };
}

/** Remove the pack from the phone. */
export async function removePack() {
  save({ files: [], have: {} });
  if (!isNativeApp()) return;
  try {
    const { Filesystem, Directory } = await plugins();
    await Filesystem.rmdir({ directory: Directory.LibraryNoCloud, path: DIR, recursive: true });
  } catch {}
}

/** Web addresses of the kept pack for the worker: { base, wasm }. Checks the files are there. */
export async function packUrls() {
  const { Filesystem, Directory } = await plugins();
  const s = load();
  if (!isReady(s)) throw new Error('pack incomplete');
  for (const f of s.files) {
    const st = await Filesystem.stat({ directory: Directory.LibraryNoCloud, path: `${DIR}/${f.path}` }).catch(() => null);
    if (!st || st.size !== f.size) {
      delete s.have[f.path]; save(s);
      throw new Error('pack incomplete');
    }
  }
  const { uri } = await Filesystem.getUri({ directory: Directory.LibraryNoCloud, path: DIR });
  const root = cap().convertFileSrc(uri).replace(/\/?$/, '/');
  return { base: root, wasm: root + 'ort/' };
}
