// Turns pieces of recitation into text, on our server or on the phone.
//
//   server: POST /v1/recite/transcribe (16 kHz WAV) — the larger, more accurate model; needs internet.
//   phone:  a Web Worker with the listening pack (src/recite/pack.js, src/recite/worker.js) — no
//           internet; app only, after the pack was downloaded.
// 'auto' uses the server while there is internet and moves to the phone (for the rest of the
// session) when the server cannot be reached and the pack is there.
// Pieces are heard one after another, in order: the follow engine needs them in reading order.
import { API_BASE, CLIENT, getToken } from '../apiClient';
import { toWav } from './mic';
import { packState, packUrls } from './pack';

export class ReciteError extends Error {
  constructor(code, message) { super(message || code); this.code = code; }
}

const SERVER_TIMEOUT = 30000;

async function serverHear(samples) {
  const headers = { 'Content-Type': 'audio/wav', 'Accept': 'application/json', 'X-NQ-Client': CLIENT };
  const t = getToken();
  if (t) headers.Authorization = `Bearer ${t}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), SERVER_TIMEOUT);
  let res;
  try {
    res = await fetch(`${API_BASE}/recite/transcribe`, { method: 'POST', headers, body: toWav(samples), credentials: 'include', signal: ctrl.signal });
  } catch {
    throw new ReciteError('network');
  } finally {
    clearTimeout(timer);
  }
  let j = null;
  try { j = await res.json(); } catch {}
  if (res.status === 429) throw new ReciteError('limit');
  if (res.status === 503 || res.status === 502 || res.status === 504) throw new ReciteError('busy');
  if (!res.ok || !j || !j.ok) throw new ReciteError((j && j.error && j.error.code) || 'server');
  return String((j.data && j.data.text) || '');
}

let worker = null;
let workerReady = null;
let seq = 0;
const waiting = new Map();

function workerCall(msg, transfer) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    waiting.set(id, { resolve, reject });
    worker.postMessage({ ...msg, id }, transfer || []);
  });
}

/** Load the phone listener (once per app run). */
export function loadDevice() {
  if (workerReady) return workerReady;
  let mine = null;
  const ready = (async () => {
    if (packState() !== 'ready') throw new ReciteError('no_pack');
    const urls = await packUrls().catch(() => { throw new ReciteError('no_pack'); });
    worker = mine = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      const w = waiting.get(data.id);
      if (!w) return;
      waiting.delete(data.id);
      if (data.ok) w.resolve(data); else w.reject(new ReciteError('device', data.error));
    };
    worker.onerror = (e) => {
      waiting.forEach((w) => w.reject(new ReciteError('device', String((e && e.message) || e))));
      waiting.clear();
      // the worker is gone: the next piece starts a fresh one
      try { mine.terminate(); } catch {}
      if (worker === mine) { worker = null; workerReady = null; }
    };
    await workerCall({ type: 'load', base: urls.base, model: 'base', wasm: urls.wasm });
  })();
  workerReady = ready;
  ready.catch(() => {
    try { mine && mine.terminate(); } catch {}
    if (workerReady === ready) { workerReady = null; worker = null; }
  });
  return ready;
}

async function deviceHear(samples) {
  await loadDevice();
  const copy = samples.slice(0);
  const r = await workerCall({ type: 'run', audio: copy }, [copy.buffer]);
  return String(r.text || '');
}

const online = () => (typeof navigator === 'undefined' || navigator.onLine !== false);

/**
 * @param prefer 'auto' | 'server' | 'device'
 * @param onMode(kind) called when the listener in use changes ('server' | 'device')
 * → { mode, hear(samples): Promise<string> } — hear() calls are queued in order
 */
export function createRecognizer({ prefer = 'auto', onMode } = {}) {
  const canDevice = () => packState() === 'ready';
  let mode = prefer === 'device' ? 'device' : prefer === 'server' ? 'server' : (online() || !canDevice() ? 'server' : 'device');
  if (mode === 'device' && !canDevice()) throw new ReciteError('no_pack');
  if (mode === 'server' && !online() && !canDevice()) throw new ReciteError('offline');
  if (mode === 'device') loadDevice().catch(() => {});

  let chain = Promise.resolve();
  const setMode = (m) => { if (m !== mode) { mode = m; try { onMode && onMode(m); } catch {} } };

  async function hearOne(samples) {
    if (mode === 'server') {
      try {
        return await serverHear(samples);
      } catch (e) {
        // no internet / server down: the phone carries on, if it can
        if (prefer === 'auto' && (e.code === 'network' || e.code === 'busy') && canDevice()) {
          setMode('device');
          return deviceHear(samples);
        }
        throw e;
      }
    }
    return deviceHear(samples);
  }

  return {
    get mode() { return mode; },
    hear(samples) {
      const p = chain.then(() => hearOne(samples));
      chain = p.catch(() => {});
      return p;
    },
  };
}
