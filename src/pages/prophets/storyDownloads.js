// ─── Story episodes kept on the phone (app only) ────────────────────────────
// Same approach as the Mushaf recitations (src/audio/nativeDownloads.js): @capacitor/file-transfer
// writes the file into the app's own storage, @capacitor/filesystem lists / removes it:
//   <LibraryNoCloud>/stories/<key>.mp3      key = a hash of the episode's URL
// The list is mirrored in localStorage (nq_dl_story_v1) so localStoryUrl() is synchronous, and
// checked against the folder when the app starts. The website never imports the plugins.
const cap = () => (typeof window !== 'undefined' && window.Capacitor) || null;
const LS_INDEX = 'nq_dl_story_v1';    // { key: { url, bytes, at } }
const DIR = 'stories';

let index = null;
let base = '';
let fsMod = null;
let ftMod = null;
let ready = null;
const busy = new Map();                // url → Promise
const subs = new Set();

export const canDownloadStories = () => { try { return !!(cap() && cap().isNativePlatform()); } catch { return false; } };

/** Stable short key of a URL (FNV-1a, 2 × 32 bit). */
export function storyKey(url) {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  const s = String(url);
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ c, 2246822519) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

function load() {
  if (index) return index;
  try { index = JSON.parse(localStorage.getItem(LS_INDEX) || '{}') || {}; } catch { index = {}; }
  return index;
}
function save() { try { localStorage.setItem(LS_INDEX, JSON.stringify(index || {})); } catch {} }
function emit() { subs.forEach(fn => { try { fn(); } catch {} }); }
export function onStoryDownloadsChange(fn) { subs.add(fn); return () => subs.delete(fn); }

async function plugins() {
  if (!fsMod) fsMod = await import('@capacitor/filesystem');
  if (!ftMod) ftMod = await import('@capacitor/file-transfer');
  return { Filesystem: fsMod.Filesystem, Directory: fsMod.Directory, FileTransfer: ftMod.FileTransfer };
}

/** Find the folder and check the list against it (app only; called on the first use). */
export function initStoryDownloads() {
  if (ready || !canDownloadStories()) return ready || Promise.resolve();
  load();
  ready = (async () => {
    try {
      const { Filesystem, Directory } = await plugins();
      const { uri } = await Filesystem.getUri({ directory: Directory.LibraryNoCloud, path: DIR });
      base = uri.replace(/\/$/, '');
      let files = [];
      try { files = (await Filesystem.readdir({ directory: Directory.LibraryNoCloud, path: DIR })).files || []; } catch {}
      const onDisk = new Map(files.map(f => [String(f.name).replace(/\.mp3$/, ''), f.size || 0]));
      for (const k of Object.keys(index)) if (!(onDisk.get(k) > 1024)) delete index[k];
      save();
      emit();
    } catch {}
  })();
  return ready;
}

/** The kept file's URL for the audio element, or null (→ stream it). */
export function localStoryUrl(url) {
  if (!base || !url) return null;
  const k = storyKey(url);
  if (!load()[k]) return null;
  try { return cap().convertFileSrc(`${base}/${k}.mp3`); } catch { return null; }
}

export const isStoryDownloaded = url => !!(url && load()[storyKey(url)]);
export const isStoryDownloading = url => busy.has(url);

/** Download one episode → Promise<boolean>. */
export function downloadStory(url) {
  if (!canDownloadStories() || !url) return Promise.resolve(false);
  if (busy.has(url)) return busy.get(url);
  const p = (async () => {
    await initStoryDownloads();
    const { Filesystem, Directory, FileTransfer } = await plugins();
    const k = storyKey(url);
    const path = `${DIR}/${k}.mp3`;
    try {
      try { await Filesystem.mkdir({ directory: Directory.LibraryNoCloud, path: DIR, recursive: true }); } catch {}
      const { uri } = await Filesystem.getUri({ directory: Directory.LibraryNoCloud, path });
      await FileTransfer.downloadFile({ url, path: uri });
      const st = await Filesystem.stat({ directory: Directory.LibraryNoCloud, path });
      if (!(st.size > 1024)) throw new Error('empty');
      load()[k] = { url, bytes: st.size, at: Date.now() };
      if (!base) base = uri.replace(/\/[^/]+$/, '');
      save();
      return true;
    } catch {
      try { await Filesystem.deleteFile({ directory: Directory.LibraryNoCloud, path }); } catch {}
      return false;
    } finally {
      busy.delete(url);
      emit();
    }
  })();
  busy.set(url, p);
  emit();
  return p;
}

/** Remove a kept episode. */
export async function removeStory(url) {
  if (!canDownloadStories() || !url) return;
  await initStoryDownloads();
  const { Filesystem, Directory } = await plugins();
  const k = storyKey(url);
  try { await Filesystem.deleteFile({ directory: Directory.LibraryNoCloud, path: `${DIR}/${k}.mp3` }); } catch {}
  delete load()[k];
  save();
  emit();
}

/** For tests: plugin stand-ins. */
export function _testSetup({ Filesystem, Directory, FileTransfer }) {
  fsMod = { Filesystem, Directory };
  ftMod = { FileTransfer };
  ready = null; index = null; base = '';
  busy.clear();
}
