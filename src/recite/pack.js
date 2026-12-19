// The listening pack for the recitation check without internet (app only).
// ~130 MB, downloaded once on request into the app's own storage, next to the kept recitations
// (src/audio/nativeDownloads.js):  <LibraryNoCloud>/recite/v1/{base,ort}/…
// Files come from our server (api.nuralquran.net/recite-pack/v1/…); if it does not answer, from
// the project's GitHub release (same files, flat names). Each file's size is checked; a file
// that is cut short is removed and fetched again next time.
import manifest from './pack-manifest.json';

const cap = () => (typeof window !== 'undefined' && window.Capacitor) || null;
export const isNativeApp = () => { try { return !!(cap() && cap().isNativePlatform()); } catch { return false; } };

export const PACK_VERSION = manifest.version;
export const PACK_BYTES = manifest.files.reduce((a, f) => a + f.size, 0);
const DIR = `recite/${PACK_VERSION}`;
const LS = `nq_recite_pack_${PACK_VERSION}`;   // { path: size } of the files kept
const MIRRORS = [
  (p) => `https://api.nuralquran.net/recite-pack/${PACK_VERSION}/${p}`,
  (p) => `https://github.com/WEBEK-LTD/quran-netlify/releases/download/recite-pack-${PACK_VERSION}/${p.replace(/\//g, '__')}`,
];

let fsMod = null, ftMod = null;
async function plugins() {
  if (!fsMod) fsMod = await import('@capacitor/filesystem');
  if (!ftMod) ftMod = await import('@capacitor/file-transfer');
  return { Filesystem: fsMod.Filesystem, Directory: fsMod.Directory, FileTransfer: ftMod.FileTransfer };
}

function kept() { try { return JSON.parse(localStorage.getItem(LS) || '{}') || {}; } catch { return {}; } }
function keep(map) { try { localStorage.setItem(LS, JSON.stringify(map)); } catch {} }

/** 'ready' | 'partial' | 'none' (from the list kept with the app; checked again before use). */
export function packState() {
  if (!isNativeApp()) return 'none';
  const k = kept();
  const have = manifest.files.filter((f) => k[f.path] === f.size).length;
  return have === manifest.files.length ? 'ready' : have ? 'partial' : 'none';
}

/** Bytes already on the phone. */
export function packHave() {
  const k = kept();
  return manifest.files.reduce((a, f) => a + (k[f.path] === f.size ? f.size : 0), 0);
}

/**
 * Download what is missing. onProgress({ bytes, total }).
 * → { promise: Promise<'ready'|'cancelled'>, cancel() }   (rejects on failure)
 */
export function downloadPack(onProgress) {
  let cancelled = false;
  const promise = (async () => {
    const { Filesystem, Directory, FileTransfer } = await plugins();
    const k = kept();
    let bytes = packHave();
    const report = (extra = 0) => { try { onProgress && onProgress({ bytes: bytes + extra, total: PACK_BYTES }); } catch {} };
    report();
    // a file that is too short (an interrupted download) is fetched again
    for (const f of manifest.files) {
      if (cancelled) return 'cancelled';
      if (k[f.path] === f.size) continue;
      const path = `${DIR}/${f.path}`;
      const folder = path.slice(0, path.lastIndexOf('/'));
      try { await Filesystem.mkdir({ directory: Directory.LibraryNoCloud, path: folder, recursive: true }); } catch {}
      const { uri } = await Filesystem.getUri({ directory: Directory.LibraryNoCloud, path });
      let ok = false, lastErr = null;
      for (const mirror of MIRRORS) {
        if (cancelled) return 'cancelled';
        let listener = null;
        try {
          try {
            listener = await FileTransfer.addListener('progress', (p) => {
              if (p && p.url && p.url.indexOf(f.path.split('/').pop()) >= 0) report(Math.min(f.size, p.bytes || 0));
            });
          } catch {}
          await FileTransfer.downloadFile({ url: mirror(f.path), path: uri, progress: true });
          const st = await Filesystem.stat({ directory: Directory.LibraryNoCloud, path });
          if (st.size !== f.size) throw new Error(`size ${st.size} ≠ ${f.size}`);
          ok = true;
        } catch (e) {
          lastErr = e;
          try { await Filesystem.deleteFile({ directory: Directory.LibraryNoCloud, path }); } catch {}
        } finally {
          try { listener && listener.remove(); } catch {}
        }
        if (ok) break;
      }
      if (!ok) throw lastErr || new Error('download failed');
      k[f.path] = f.size; keep(k);
      bytes += f.size; report();
    }
    return 'ready';
  })();
  return { promise, cancel() { cancelled = true; } };
}

/** Remove the pack from the phone. */
export async function removePack() {
  keep({});
  if (!isNativeApp()) return;
  try {
    const { Filesystem, Directory } = await plugins();
    await Filesystem.rmdir({ directory: Directory.LibraryNoCloud, path: DIR, recursive: true });
  } catch {}
}

/** Web addresses of the kept pack for the worker: { base, wasm }. Checks the files are there. */
export async function packUrls() {
  const { Filesystem, Directory } = await plugins();
  for (const f of manifest.files) {
    const st = await Filesystem.stat({ directory: Directory.LibraryNoCloud, path: `${DIR}/${f.path}` }).catch(() => null);
    if (!st || st.size !== f.size) {
      const k = kept(); delete k[f.path]; keep(k);
      throw new Error('pack incomplete');
    }
  }
  const { uri } = await Filesystem.getUri({ directory: Directory.LibraryNoCloud, path: DIR });
  const root = cap().convertFileSrc(uri).replace(/\/?$/, '/');
  return { base: root, wasm: root + 'ort/' };
}
