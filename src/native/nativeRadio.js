// ─── The radio a widget plays without opening the app ───────────────────────
// The radio widget's ▶ starts the last station in a small native player (iOS: an audio
// App Intent + AVPlayer; Android: a media-playback foreground service), so it plays with
// the app closed. Inside the app the radio page stays the one player:
//   • the page shows that station as playing, and its stop button stops the native player;
//   • playing anything in the app (a station, the recitation) stops the native player first;
//   • a voice room stops it at once (nothing plays over a room — src/audio/roomGuard.js).
import { registerPlugin } from '@capacitor/core';
import { isNative } from './platform';

export const NQWidgets = registerPlugin('NQWidgets');

let lastPlaying = false;
const listeners = new Set();
const emit = (s) => listeners.forEach(fn => { try { fn(s); } catch {} });

/** { playing, id } of the native player ({ playing: false } on the web / older builds). */
export async function nativeRadioState() {
  if (!isNative()) return { playing: false, id: null };
  try {
    const r = await NQWidgets.radioState();
    const s = { playing: !!(r && r.playing), id: r && r.id != null && r.id !== '' ? String(r.id) : null };
    if (s.playing !== lastPlaying) { lastPlaying = s.playing; emit(s); }
    return s;
  } catch { return { playing: false, id: null }; }
}

/** Stop the native player (no-op when it is not playing). */
export async function stopNativeRadio() {
  if (!isNative()) return;
  const was = lastPlaying;
  lastPlaying = false;
  try { await NQWidgets.radioStop(); } catch {}
  if (was) emit({ playing: false, id: null });
}

/** fn({ playing, id }) whenever the native player starts / stops (as seen by the app). */
export function onNativeRadio(fn) { listeners.add(fn); return () => listeners.delete(fn); }

let started = false;
/** From initWidgets(): keep the native player out of the way of everything else. */
export function initNativeRadio({ engine } = {}) {
  if (started || !isNative()) return;
  started = true;
  // a voice room: nothing but the room
  window.addEventListener('nq-room-session', (e) => { if (e && e.detail && e.detail.active) stopNativeRadio(); });
  // the recitation started
  if (engine && engine.subscribe) {
    engine.subscribe(() => {
      try { if (lastPlaying && engine.getSnapshot().playing) stopNativeRadio(); } catch {}
    });
  }
  try {
    NQWidgets.addListener('radio', (r) => {
      const s = { playing: !!(r && r.playing), id: r && r.id != null && r.id !== '' ? String(r.id) : null };
      lastPlaying = s.playing;
      emit(s);
    });
  } catch {}
  nativeRadioState();
}
