// Microphone for the recitation check: 16 kHz mono pieces cut at the reciter's pauses, plus the
// whole recording (to listen back to it).
//
// The browser gives audio at its own rate (44.1/48 kHz); an AudioWorklet (or, on old WebViews, a
// ScriptProcessor) brings it down to 16 kHz. A piece starts when the voice rises above the room's
// noise and ends after a pause (a breath between phrases), or at MAX_PIECE seconds. Each piece is
// handed to onPiece(Float32Array) in order. Nothing leaves the phone from here.
//
// iPhone: the app's audio session must be in recording mode before getUserMedia, the same as the
// voice rooms (src/community/audioMode.js).
import { setAudioMode, requestMicPermission } from '../community/audioMode';

export const RATE = 16000;
const FRAME = 480;                 // 30 ms
const PRE_FRAMES = 10;             // 300 ms kept before the voice starts
const END_SILENCE_FRAMES = 23;     // ~0.7 s of quiet ends a piece
const MIN_PIECE_FRAMES = 13;       // pieces under ~0.4 s are dropped (a cough, a click)
const MAX_PIECE_S = 14;
const MIN_LEVEL = 0.006;           // never treat quieter than this as voice

const WORKLET = `
class NqDown extends AudioWorkletProcessor {
  constructor(o) { super(); this.r = o.processorOptions.ratio; this.acc = 0; this.n = 0; this.pos = 0; this.out = new Float32Array(480); this.k = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      this.acc += ch[i]; this.n++; this.pos += 1;
      if (this.pos >= this.r) {
        this.pos -= this.r;
        this.out[this.k++] = this.acc / this.n; this.acc = 0; this.n = 0;
        if (this.k === 480) { this.port.postMessage(this.out.slice(0)); this.k = 0; }
      }
    }
    return true;
  }
}
registerProcessor('nq-down', NqDown);
`;

function pickRecorderType() {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const t of ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus']) {
    try { if (MediaRecorder.isTypeSupported(t)) return t; } catch {}
  }
  return '';
}

/** Kinds of microphone failure, for the message on screen. */
export function micErrorKind(e) {
  const n = (e && e.name) || '';
  if (n === 'NotAllowedError' || n === 'SecurityError' || n === 'PermissionDeniedError') return 'denied';
  if (n === 'NotFoundError' || n === 'OverconstrainedError' || n === 'DevicesNotFoundError') return 'none';
  if (n === 'NotReadableError' || n === 'AbortError' || n === 'InvalidStateError') return 'busy';
  return 'other';
}

/**
 * Start listening.
 * @param onPiece(Float32Array) a piece of recitation at 16 kHz, in order
 * @param onLevel(0..1)         the voice level, ~10 times a second (for the meter)
 * @param onVoice(bool)         the reciter started / stopped a piece
 * @returns { stop(): Promise<{ blob, type, seconds } | null> }   throws on microphone failure
 */
export async function startMic({ onPiece, onLevel, onVoice, record = true } = {}) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    const e = new Error('no microphone API'); e.name = 'NotFoundError'; throw e;
  }
  const granted = await requestMicPermission();
  if (granted === false) { const e = new Error('denied'); e.name = 'NotAllowedError'; throw e; }
  await setAudioMode('voice', { force: true });

  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true },
    });
  } catch (e) {
    if (micErrorKind(e) !== 'busy') { await setAudioMode('media'); throw e; }
    // iPhone: the first capture can fail while the audio session changes — once more, plainly
    await new Promise((r) => setTimeout(r, 300));
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch (e2) { await setAudioMode('media'); throw e2; }
  }

  // from here on a failure must not leave the microphone on
  let ctx = null;
  try {
    return await listen(stream, (c) => { ctx = c; }, { onPiece, onLevel, onVoice, record });
  } catch (e) {
    stream.getTracks().forEach((t) => { try { t.stop(); } catch {} });
    try { ctx && await ctx.close(); } catch {}
    await setAudioMode('media');
    throw e;
  }
}

async function listen(stream, keepCtx, { onPiece, onLevel, onVoice, record }) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  keepCtx(ctx);
  if (ctx.state === 'suspended') { try { await ctx.resume(); } catch {} }
  const src = ctx.createMediaStreamSource(stream);
  const ratio = ctx.sampleRate / RATE;

  // ── pieces: voice detection on 30 ms frames ──
  let floor = 0.01, voiced = false, quiet = 0, piece = [], pre = [], levelAt = 0, total = 0;
  const flush = () => {
    if (piece.length - quiet >= MIN_PIECE_FRAMES) {
      const keep = piece.slice(0, Math.max(0, piece.length - Math.max(0, quiet - 7)));  // ~200 ms of the pause kept
      const out = new Float32Array(keep.length * FRAME);
      keep.forEach((f, i) => out.set(f, i * FRAME));
      try { onPiece && onPiece(out); } catch {}
    }
    piece = []; quiet = 0;
    if (voiced) { voiced = false; try { onVoice && onVoice(false); } catch {} }
  };
  const onFrame = (f) => {
    total++;
    let e = 0;
    for (let i = 0; i < f.length; i++) e += f[i] * f[i];
    const rms = Math.sqrt(e / f.length);
    // the room's noise: follows quiet frames quickly, loud ones slowly
    floor = rms < floor ? floor * 0.9 + rms * 0.1 : floor * 0.995 + rms * 0.005;
    const thr = Math.max(MIN_LEVEL, floor * 2.5);
    const now = performance.now();
    if (onLevel && now - levelAt > 90) { levelAt = now; try { onLevel(Math.min(1, rms / 0.25)); } catch {} }
    if (!voiced) {
      pre.push(f); if (pre.length > PRE_FRAMES) pre.shift();
      if (rms > thr) {
        voiced = true; piece = pre.slice(); pre = []; quiet = 0;
        try { onVoice && onVoice(true); } catch {}
      }
      return;
    }
    piece.push(f);
    quiet = rms > thr ? 0 : quiet + 1;
    if (quiet >= END_SILENCE_FRAMES || piece.length * FRAME >= MAX_PIECE_S * RATE) flush();
  };

  let node, sink;
  try {
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
    await ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    node = new AudioWorkletNode(ctx, 'nq-down', { processorOptions: { ratio } });
    node.port.onmessage = (ev) => onFrame(ev.data);
    src.connect(node);
  } catch {
    // older WebViews: ScriptProcessor, same down-sampling here
    node = ctx.createScriptProcessor(4096, 1, 1);
    let acc = 0, n = 0, pos = 0, buf = new Float32Array(FRAME), k = 0;
    node.onaudioprocess = (ev) => {
      const ch = ev.inputBuffer.getChannelData(0);
      for (let i = 0; i < ch.length; i++) {
        acc += ch[i]; n++; pos += 1;
        if (pos >= ratio) {
          pos -= ratio; buf[k++] = acc / n; acc = 0; n = 0;
          if (k === FRAME) { onFrame(buf); buf = new Float32Array(FRAME); k = 0; }
        }
      }
    };
    src.connect(node);
  }
  // keep the graph pulling audio without playing the voice back
  sink = ctx.createGain(); sink.gain.value = 0;
  node.connect(sink); sink.connect(ctx.destination);

  // ── the whole recording, to listen back ──
  let rec = null; const chunks = []; const type = record ? pickRecorderType() : null;
  if (type !== null) {
    try {
      rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      rec.ondataavailable = (ev) => { if (ev.data && ev.data.size) chunks.push(ev.data); };
      rec.start(1000);
    } catch { rec = null; }
  }

  let stopped = false;
  return {
    async stop() {
      if (stopped) return null;
      stopped = true;
      if (voiced) flush();
      let result = null;
      if (rec && rec.state !== 'inactive') {
        result = await new Promise((resolve) => {
          rec.onstop = () => {
            const t = rec.mimeType || type || 'audio/webm';
            resolve(chunks.length ? { blob: new Blob(chunks, { type: t }), type: t, seconds: (total * FRAME) / RATE } : null);
          };
          try { rec.stop(); } catch { resolve(null); }
        });
      }
      try { src.disconnect(); node.disconnect(); sink.disconnect(); } catch {}
      stream.getTracks().forEach((t) => { try { t.stop(); } catch {} });
      try { await ctx.close(); } catch {}
      await setAudioMode('media');
      return result;
    },
  };
}

/** 16-bit PCM WAV of a 16 kHz piece (what the server takes). */
export function toWav(samples) {
  const n = samples.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) { const s = Math.max(-1, Math.min(1, samples[i])); v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
  return new Blob([buf], { type: 'audio/wav' });
}
