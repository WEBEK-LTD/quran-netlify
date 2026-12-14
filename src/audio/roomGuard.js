// ─── Nothing but the room while you are in a voice room ─────────────────────
// Website and app. While src/community/live.js reports an active room session
// ('nq-room-session'), no recitation, radio, adhan or any other <audio>/<video> may play:
//   • JS play() on such an element is refused (AbortError, which callers ignore);
//   • an element that starts anyway (WebKit resuming media after the audio session changed
//     when the microphone opens, a lock-screen / headset «play», autoplay…) is paused at once;
//   • every known element is paused again on each room state change (joined, mic opened…).
// The room's own audio is untouched: LiveKit plays MediaStreams (srcObject), never a URL.
// The recitation engine has its own suspend() (src/audio/engine.js); this is the safety net
// for everything else. Installed first thing from src/main.jsx so it sees every element.

const known = new Set();
let active = false;
let installed = false;

const isRoomAudio = (el) => {
  try { return typeof MediaStream !== 'undefined' && el.srcObject instanceof MediaStream; } catch { return false; }
};

function hush(el) {
  if (isRoomAudio(el)) return;
  try { if (!el.paused) el.pause(); } catch {}
}

function track(el) {
  if (known.has(el)) return;
  known.add(el);
  const stop = () => { if (active) hush(el); };
  try { el.addEventListener('play', stop); el.addEventListener('playing', stop); } catch {}
}

/** Pause every non-room media element (called on each room state change while active). */
export function hushAll() {
  known.forEach(el => {
    if (!el.isConnected && !el.getAttribute('src') && !el.currentSrc && !el.srcObject) { known.delete(el); return; }
    hush(el);
  });
  try { document.querySelectorAll('audio,video').forEach(el => { if (!isRoomAudio(el)) { track(el); hush(el); } }); } catch {}
}

export const roomAudioOnly = () => active;

export function installRoomGuard() {
  if (installed || typeof window === 'undefined' || typeof HTMLMediaElement === 'undefined') return;
  installed = true;
  const orig = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function play(...args) {
    if (!isRoomAudio(this)) {
      track(this);
      if (active) {
        hush(this);
        let err;
        try { err = new DOMException('Paused while in a voice room', 'AbortError'); } catch { err = Object.assign(new Error('Paused while in a voice room'), { name: 'AbortError' }); }
        return Promise.reject(err);
      }
    }
    return orig.apply(this, args);
  };
  window.addEventListener('nq-room-session', (e) => {
    active = !!(e && e.detail && e.detail.active);
    if (active) hushAll();
  });
}

installRoomGuard();
