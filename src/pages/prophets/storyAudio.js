// ─── Stories of the prophets: one <audio> element for the whole section ──────
// Streams the narrators' episodes from where they are hosted (archive.org, Islamweb), or the
// copy kept on the phone (storyDownloads.js). Same rules as the radio (pages/radio/useRadioPlayer.js):
//   • starting a story pauses the Mushaf recitation and stops the radio ('nq-story-state');
//     the recitation or the radio starting pauses the story;
//   • nothing plays during a voice room ('nq-room-session', engine.suspended; src/audio/roomGuard.js
//     also refuses play() then);
//   • the lock screen / notification (Media Session; Android mirrors it into its media service,
//     src/native/mediaBridge.js, which keeps the app alive with the screen off) shows the episode
//     and has play/pause, ±15 s, seek and previous/next episode; stop hands it back to the Mushaf player.
// The position of each episode is kept (localStorage nq_story_pos) and resumed on the next start.
import { engine } from '../../audio/controller';
import { releaseMediaSession } from '../radio/mediaSession';
import { localStoryUrl } from './storyDownloads';

const POS_KEY = 'nq_story_pos';
const RATE_KEY = 'nq_story_rate';
const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2];
const MAX_POS = 80;
export const SKIP = 15;

const ART = [
  { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
  { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
];

function readJson(key, fallback) {
  try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v == null ? fallback : v; } catch { return fallback; }
}

/** Saved position of an episode (seconds), or 0. */
export function savedPosition(url) {
  const p = readJson(POS_KEY, {})[url];
  return p && typeof p.t === 'number' && p.t > 0 ? p.t : 0;
}

function savePosition(url, t, d) {
  if (!url) return;
  const all = readJson(POS_KEY, {});
  if (!t || t < 5 || (d && t > d - 10)) delete all[url];           // the start, or finished
  else all[url] = { t: Math.floor(t), d: Math.floor(d || 0), at: Date.now() };
  const keys = Object.keys(all);
  if (keys.length > MAX_POS) keys.sort((a, b) => (all[a].at || 0) - (all[b].at || 0)).slice(0, keys.length - MAX_POS).forEach(k => delete all[k]);
  try { localStorage.setItem(POS_KEY, JSON.stringify(all)); } catch {}
}

const ms = () => (typeof navigator !== 'undefined' && 'mediaSession' in navigator ? navigator.mediaSession : null);
const setAction = (m, a, fn) => { try { m.setActionHandler(a, fn); } catch {} };

class StoryPlayer {
  constructor() {
    this.el = null;
    this.ep = null;            // { url, title, duration, … }
    this.meta = null;          // { title, artist, album } for the lock screen
    this.list = [];            // the episodes around it (previous / next)
    this.status = 'idle';      // idle | loading | playing | paused | error
    this.error = '';           // '' | 'load' | 'room' | 'blocked'
    this.buffering = false;
    this.rate = RATES.includes(readJson(RATE_KEY, 1)) ? readJson(RATE_KEY, 1) : 1;
    this.listeners = new Set();
    this._snap = null;
    this._lastSave = 0;
    this._lastPos = 0;
    this._ownPause = 0;
    this._wired = false;
  }

  subscribe = fn => { this.listeners.add(fn); return () => this.listeners.delete(fn); };
  getSnapshot = () => {
    if (!this._snap) {
      const el = this.el;
      this._snap = {
        ep: this.ep, status: this.status, error: this.error, buffering: this.buffering, rate: this.rate,
        playing: this.status === 'playing' || (this.status === 'loading' && !!this._want),
        time: el ? el.currentTime || 0 : 0,
        duration: el && Number.isFinite(el.duration) && el.duration > 0 ? el.duration : (this.ep && this.ep.duration) || 0,
      };
    }
    return this._snap;
  };
  _emit() { this._snap = null; this.listeners.forEach(fn => { try { fn(); } catch {} }); }

  _audio() {
    if (this.el || typeof Audio === 'undefined') return this.el;
    const a = new Audio();
    a.preload = 'metadata';
    a.setAttribute('playsinline', '');
    a.setAttribute('webkit-playsinline', '');
    a.setAttribute('x-webkit-airplay', 'allow');
    this.el = a;
    const on = (ev, fn) => a.addEventListener(ev, fn);
    on('loadedmetadata', () => {
      if (a._resumeAt) { try { a.currentTime = Math.min(a._resumeAt, Math.max(0, a.duration - 5)); } catch {} a._resumeAt = 0; }
      a.playbackRate = this.rate;
      this._position();
      this._emit();
    });
    on('playing', () => { this.status = 'playing'; this.buffering = false; this.error = ''; this._state('playing'); this._emit(); });
    on('waiting', () => { if (this._want) { this.buffering = true; this._emit(); } });
    on('timeupdate', () => {
      const now = Date.now();
      if (now - this._lastSave > 5000) { this._lastSave = now; savePosition(this.ep && this.ep.url, a.currentTime, a.duration); }
      if (now - this._lastPos > 5000) { this._lastPos = now; this._position(); }
      this._emit();
    });
    on('pause', () => {
      savePosition(this.ep && this.ep.url, a.currentTime, a.duration);
      if (a.ended) return;
      // paused by the system (headphones unplugged, a call, the room guard…)
      if (Date.now() - this._ownPause > 800 && this.status === 'playing') { this._want = false; this.status = 'paused'; this._state('paused'); this._emit(); }
    });
    on('ended', () => {
      savePosition(this.ep && this.ep.url, 0, 0);
      const next = this._neighbour(1);
      if (next) this.load(next, this.meta && this.meta._for ? this.meta._for(next) : this.meta, { autoplay: true, list: this.list });
      else { this._want = false; this.status = 'paused'; this._state('paused'); this._emit(); }
    });
    on('error', () => {
      if (!a.getAttribute('src')) return;
      this._want = false; this.status = 'error'; this.error = 'load'; this.buffering = false; this._state('paused'); this._emit();
    });
    this._wireOutside();
    return a;
  }

  // the recitation / radio / a voice room take over
  _wireOutside() {
    if (this._wired || typeof window === 'undefined') return;
    this._wired = true;
    engine.subscribe(() => { try { if (engine.getSnapshot().playing && this._want) this.pause(); } catch {} });
    window.addEventListener('nq-radio-state', e => { if (e && e.detail && e.detail.playing && this._want) this.pause(); });
    window.addEventListener('nq-room-session', e => { if (e && e.detail && e.detail.active && this._want) this.pause(); });
  }

  _neighbour(step) {
    if (!this.ep || !this.list.length) return null;
    const i = this.list.findIndex(x => x.url === this.ep.url);
    return i >= 0 ? this.list[i + step] || null : null;
  }

  /** Load an episode (and start it when autoplay; call from a tap). meta: { title, artist, album }. */
  load(ep, meta, { autoplay = false, list } = {}) {
    const a = this._audio();
    if (!a || !ep || !ep.url) return;
    if (list) this.list = list;
    const same = this.ep && this.ep.url === ep.url && a.getAttribute('src');
    this.ep = ep;
    this.meta = meta || this.meta;
    if (!same) {
      this._ownPause = Date.now();
      try { a.pause(); } catch {}
      this.status = 'loading'; this.error = ''; this.buffering = false;
      a._resumeAt = savedPosition(ep.url);
      a.src = localStoryUrl(ep.url) || ep.url;
      try { a.load(); } catch {}
    }
    this._emit();
    if (autoplay) this.play();
    else if (!same) { this.status = 'paused'; this._emit(); }
  }

  play() {
    const a = this._audio();
    if (!a || !this.ep) return;
    // in a voice room nothing plays over the room
    if (engine.suspended) { this._want = false; this.status = 'paused'; this.error = 'room'; this._emit(); return; }
    try { if (engine.getSnapshot().playing) engine.pause(); } catch {}
    this._want = true;
    this.error = '';
    if (this.status !== 'playing') this.status = 'loading';
    try { window.dispatchEvent(new CustomEvent('nq-story-state', { detail: { playing: true } })); } catch {}
    this._claim();
    a.playbackRate = this.rate;
    const p = a.play();
    if (p && p.catch) p.catch(err => {
      if (err && err.name === 'AbortError') { if (engine.suspended) { this._want = false; this.status = 'paused'; this.error = 'room'; this._emit(); } return; }
      this._want = false;
      this.status = err && err.name === 'NotAllowedError' ? 'paused' : 'error';
      this.error = err && err.name === 'NotAllowedError' ? 'blocked' : 'load';
      this._emit();
    });
    this._emit();
  }

  pause() {
    const a = this.el;
    this._want = false;
    if (!a) return;
    this._ownPause = Date.now();
    try { a.pause(); } catch {}
    savePosition(this.ep && this.ep.url, a.currentTime, a.duration);
    if (this.status !== 'idle' && this.status !== 'error') this.status = 'paused';
    this.buffering = false;
    this._state('paused');
    try { window.dispatchEvent(new CustomEvent('nq-story-state', { detail: { playing: false } })); } catch {}
    this._emit();
  }

  toggle() { if (this._want) this.pause(); else this.play(); }

  seek(t) {
    const a = this.el;
    if (!a || !Number.isFinite(t)) return;
    const d = Number.isFinite(a.duration) ? a.duration : (this.ep && this.ep.duration) || 0;
    try { a.currentTime = Math.max(0, d ? Math.min(t, d - 0.5) : t); } catch {}
    this._position();
    this._emit();
  }

  skip(sec) { if (this.el) this.seek((this.el.currentTime || 0) + sec); }

  setRate(r) {
    if (!RATES.includes(r)) return;
    this.rate = r;
    if (this.el) this.el.playbackRate = r;
    try { localStorage.setItem(RATE_KEY, JSON.stringify(r)); } catch {}
    this._position();
    this._emit();
  }

  /** Leave the section: pause, keep the position, give the lock screen back. */
  stop() {
    if (!this.el) return;
    this.pause();
    this.ep = null;
    this.status = 'idle';
    this._ownPause = Date.now();
    try { this.el.removeAttribute('src'); this.el.load(); } catch {}
    releaseMediaSession();
    this._emit();
  }

  // ── lock screen ────────────────────────────────────────────────────────────
  _claim() {
    const m = ms();
    if (!m || !this.ep) return;
    const meta = this.meta || {};
    try {
      m.metadata = new window.MediaMetadata({
        title: meta.title || this.ep.title, artist: meta.artist || '', album: meta.album || '',
        artwork: ART.map(x => ({ ...x, src: new URL(x.src, location.origin).href })),
      });
    } catch {}
    setAction(m, 'play', () => this.play());
    setAction(m, 'pause', () => this.pause());
    setAction(m, 'stop', () => this.pause());
    setAction(m, 'seekbackward', d => this.skip(-((d && d.seekOffset) || SKIP)));
    setAction(m, 'seekforward', d => this.skip((d && d.seekOffset) || SKIP));
    setAction(m, 'seekto', d => { if (d && typeof d.seekTime === 'number') this.seek(d.seekTime); });
    setAction(m, 'previoustrack', this._neighbour(-1) ? () => { const p = this._neighbour(-1); if (p) this.load(p, this.meta && this.meta._for ? this.meta._for(p) : this.meta, { autoplay: true }); } : null);
    setAction(m, 'nexttrack', this._neighbour(1) ? () => { const n = this._neighbour(1); if (n) this.load(n, this.meta && this.meta._for ? this.meta._for(n) : this.meta, { autoplay: true }); } : null);
  }

  _state(s) { const m = ms(); if (m) try { m.playbackState = s; } catch {} }

  _position() {
    const m = ms(); const a = this.el;
    if (!m || !a || !m.setPositionState) return;
    const d = a.duration;
    if (!Number.isFinite(d) || d <= 0) return;
    try { m.setPositionState({ duration: d, position: Math.min(a.currentTime || 0, d), playbackRate: this.rate }); } catch {}
  }
}

export const RATE_STEPS = RATES;
export const storyPlayer = new StoryPlayer();
