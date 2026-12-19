// On-phone listening for the recitation check (no internet). Runs in a Web Worker so the page
// stays smooth while a piece is being heard.
// The listening files (the Quran recitation model of Tarteel, Apache-2.0, and the runtime that
// runs it) are downloaded once into the app's storage (src/recite/pack.js); nothing is fetched
// from anywhere else.
import { pipeline, env } from '@huggingface/transformers';

let asr = null;
let loading = null;

// The app's file server may not label .mjs / .wasm with the types a module import and the
// WebAssembly loader expect: hand them over as blobs with the right type.
async function blobUrl(url, type) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return URL.createObjectURL(new Blob([await res.arrayBuffer()], { type }));
}

async function load({ base, model, wasm }) {
  env.allowRemoteModels = false;
  env.allowLocalModels = true;
  env.useBrowserCache = false;
  env.localModelPath = base;
  env.backends.onnx.wasm.wasmPaths = {
    mjs: await blobUrl(wasm + 'ort-wasm-simd-threaded.jsep.mjs', 'text/javascript'),
    wasm: await blobUrl(wasm + 'ort-wasm-simd-threaded.jsep.wasm', 'application/wasm'),
  };
  env.backends.onnx.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, (self.navigator && self.navigator.hardwareConcurrency) || 2) : 1;
  asr = await pipeline('automatic-speech-recognition', model, { dtype: 'q8', device: 'wasm' });
  // first run warms up the runtime (the first piece is otherwise slow)
  await asr(new Float32Array(16000), { language: 'arabic', task: 'transcribe' });
}

self.onmessage = async ({ data }) => {
  const { id, type } = data || {};
  try {
    if (type === 'load') {
      if (!loading) loading = load(data);
      await loading;
      self.postMessage({ id, ok: true });
    } else if (type === 'run') {
      if (!asr) throw new Error('not loaded');
      const out = await asr(data.audio, { language: 'arabic', task: 'transcribe' });
      self.postMessage({ id, ok: true, text: (out && out.text) || '' });
    }
  } catch (e) {
    if (type === 'load') loading = null;
    self.postMessage({ id, ok: false, error: String((e && e.message) || e) });
  }
};
