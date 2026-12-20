// ─── Sharing a file or text: website and app ─────────────────────────────────
// App (Capacitor): the PNG is written to the cache folder (@capacitor/filesystem)
// and handed to the system share sheet (@capacitor/share) — the WebViews have no
// usable Web Share with files (Android has none at all) and cannot download.
// Website: Web Share with files where the browser has it, else a download.
//
// On the web, call shareBlob() straight from the click: Safari drops the user
// gesture after slow awaits, so the image must already be made (ShareCard draws
// it when it opens).
import { isNative } from '../native/platform';

let mods = null;
async function plugins() {
  if (!mods) {
    const [fs, sh] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
    mods = { Filesystem: fs.Filesystem, Directory: fs.Directory, Share: sh.Share };
  }
  return mods;
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

const cancelled = e => /cancel|abort/i.test(String(e && (e.name || '') + ' ' + (e.message || e)));

/** Save the blob as a file (website). */
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/**
 * Share an image. Resolves to 'shared' | 'downloaded' | 'cancelled'.
 * @param {Blob} blob
 * @param {{ filename:string, title?:string, text?:string, download?:boolean }} o
 *   download: website only — save instead of opening the share sheet.
 */
export async function shareBlob(blob, { filename, title = '', text = '', download = false }) {
  if (isNative()) {
    const { Filesystem, Directory, Share } = await plugins();
    const path = `share/${filename}`;
    await Filesystem.writeFile({ path, data: await blobToBase64(blob), directory: Directory.Cache, recursive: true });
    const { uri } = await Filesystem.getUri({ path, directory: Directory.Cache });
    try {
      await Share.share({ files: [uri], title: title || undefined, dialogTitle: title || undefined });
      return 'shared';
    } catch (e) { if (cancelled(e)) return 'cancelled'; throw e; }
  }
  if (!download) {
    const file = new File([blob], filename, { type: blob.type || 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: title || undefined });
        return 'shared';
      } catch (e) {
        if (e && e.name === 'AbortError') return 'cancelled';
        // NotAllowedError (gesture lost) or anything else: fall back to the download
      }
    }
  }
  downloadBlob(blob, filename);
  return 'downloaded';
}

/** Is there a system share sheet for text (app, or Web Share)? */
export function canShareText() {
  return isNative() || (typeof navigator !== 'undefined' && !!navigator.share);
}

/** Share plain text through the system sheet. */
export async function shareText(text, title = '') {
  try {
    if (isNative()) {
      const { Share } = await plugins();
      await Share.share({ text, title: title || undefined, dialogTitle: title || undefined });
    } else if (navigator.share) {
      await navigator.share({ text, title: title || undefined });
    }
    return true;
  } catch { return false; }
}
