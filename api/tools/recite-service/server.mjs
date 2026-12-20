// Listening service of the recitation check («سمّع لنفسك»), on the API server itself.
// The PHP API (POST /v1/recite/transcribe, app/Core/Recite.php) forwards each piece of the
// reciter's voice here; nothing else can reach it (it listens on 127.0.0.1 only).
// Audio is held in memory only while it is heard, never written anywhere.
//
//   POST /transcribe   16 kHz mono 16-bit WAV → {"text": "…", "ms": 812}
//   GET  /health       {"ok": true, "model": "small", "workers": 6, "busy": 1, "queued": 0}
//
// Settings (environment):
//   RECITE_MODEL_DIR  folder holding the model folders   (default: ./models next to this file)
//   RECITE_MODEL      model folder name                  (default: small)
//   RECITE_WORKERS    listeners working at the same time (default: 6)
//   RECITE_THREADS    processor threads per listener     (default: 4)
//   RECITE_QUEUE      pieces allowed to wait; more → 503 (default: 60)
//   RECITE_PORT       (default: 8765)
// Workers × threads is the processor share it may use: leave room for the website and the API.
import http from 'node:http';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const cfg = {
  modelDir: process.env.RECITE_MODEL_DIR || join(here, 'models'),
  model: process.env.RECITE_MODEL || 'small',
  workers: Math.max(1, +(process.env.RECITE_WORKERS || 6)),
  threads: Math.max(1, +(process.env.RECITE_THREADS || 4)),
  queue: Math.max(1, +(process.env.RECITE_QUEUE || 60)),
  port: +(process.env.RECITE_PORT || 8765),
};
const RATE = 16000, MAX_BYTES = 900000, MAX_SECONDS = 25;

const pool = [];
const queue = [];
let seq = 0;

// Each listener is its own process (the ONNX runtime for Node must not share a process between
// threads); a model takes ~0.5–1 GB of memory per listener.
function startWorker(slot) {
  const w = fork(join(here, 'worker.mjs'), [], {
    serialization: 'advanced',
    env: { ...process.env, RECITE_W_DIR: cfg.modelDir, RECITE_W_MODEL: cfg.model, RECITE_W_THREADS: String(cfg.threads) },
  });
  const entry = { w, ready: false, job: null };
  pool[slot] = entry;
  w.on('message', (m) => {
    if (m.type === 'ready') { entry.ready = true; pump(); return; }
    if (m.type === 'done' && entry.job && entry.job.id === m.id) {
      const job = entry.job; entry.job = null;
      m.error ? job.reject(new Error(m.error)) : job.resolve(m.text);
      pump();
    }
  });
  w.on('error', (e) => console.error(`listener ${slot}:`, e && e.message));
  w.on('exit', (code) => {
    if (stopping) return;
    if (entry.job) { entry.job.reject(new Error('listener stopped')); entry.job = null; }
    console.error(`listener ${slot} exited (${code}), restarting in 5 s`);
    setTimeout(() => startWorker(slot), 5000);
  });
}

function pump() {
  for (const e of pool) {
    if (!queue.length) return;
    if (e && e.ready && !e.job) {
      e.job = queue.shift();
      e.w.send({ id: e.job.id, audio: e.job.audio });
    }
  }
}

function hear(audio) {
  return new Promise((resolve, reject) => { queue.push({ id: ++seq, audio, resolve, reject }); pump(); });
}

/** 16 kHz mono 16-bit PCM WAV → Float32Array, or null. */
function decodeWav(buf) {
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return null;
  let pos = 12, fmtOk = false;
  while (pos + 8 <= buf.length) {
    const id = buf.toString('ascii', pos, pos + 4), size = buf.readUInt32LE(pos + 4);
    if (id === 'fmt ') {
      fmtOk = buf.readUInt16LE(pos + 8) === 1 && buf.readUInt16LE(pos + 10) === 1 && buf.readUInt32LE(pos + 12) === RATE && buf.readUInt16LE(pos + 22) === 16;
    } else if (id === 'data') {
      if (!fmtOk) return null;
      const n = Math.floor(Math.min(size, buf.length - pos - 8) / 2);
      if (n < RATE / 4 || n > RATE * MAX_SECONDS) return null;
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = buf.readInt16LE(pos + 8 + i * 2) / 32768;
      return out;
    }
    pos += 8 + size + (size % 2);
  }
  return null;
}

const send = (res, status, obj) => {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
};

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    return send(res, 200, {
      ok: pool.some((e) => e && e.ready), model: cfg.model, workers: pool.filter((e) => e && e.ready).length,
      busy: pool.filter((e) => e && e.job).length, queued: queue.length,
    });
  }
  if (req.method !== 'POST' || req.url !== '/transcribe') return send(res, 404, { error: 'not_found' });
  if (queue.length >= cfg.queue) return send(res, 503, { error: 'busy' });
  const chunks = []; let size = 0, tooBig = false;
  req.on('data', (c) => { size += c.length; if (size > MAX_BYTES) { tooBig = true; req.destroy(); } else chunks.push(c); });
  req.on('end', async () => {
    if (tooBig) return;
    const audio = decodeWav(Buffer.concat(chunks));
    if (!audio) return send(res, 400, { error: 'bad_audio' });
    const t0 = Date.now();
    try {
      const text = await hear(audio);
      send(res, 200, { text, ms: Date.now() - t0 });
    } catch (e) {
      console.error('hear failed:', e && e.message);
      send(res, 500, { error: 'failed' });
    }
  });
});

let stopping = false;
const stop = () => { stopping = true; pool.forEach((e) => { try { e.w.kill(); } catch {} }); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);

for (let i = 0; i < cfg.workers; i++) startWorker(i);
server.listen(cfg.port, '127.0.0.1', () => {
  console.log(`recite service on 127.0.0.1:${cfg.port} — model ${cfg.model}, ${cfg.workers} listeners × ${cfg.threads} threads`);
});
