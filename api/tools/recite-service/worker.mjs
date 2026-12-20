// One listener (a child process of server.mjs): loads the model once, then turns 16 kHz pieces into text.
import { pipeline, env } from '@huggingface/transformers';

const modelDir = process.env.RECITE_W_DIR, model = process.env.RECITE_W_MODEL, threads = +process.env.RECITE_W_THREADS || 1;
env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = modelDir.replace(/\/?$/, '/');
const asr = await pipeline('automatic-speech-recognition', model, {
  dtype: 'q8',
  session_options: { intraOpNumThreads: threads, interOpNumThreads: 1 },
});
await asr(new Float32Array(16000), { language: 'arabic', task: 'transcribe' });   // warm up
process.send({ type: 'ready' });

process.on('message', async ({ id, audio }) => {
  try {
    const out = await asr(audio, { language: 'arabic', task: 'transcribe' });
    process.send({ type: 'done', id, text: (out && out.text) || '' });
  } catch (e) {
    process.send({ type: 'done', id, error: String((e && e.message) || e) });
  }
});

// the service stopped: stop too
process.on('disconnect', () => process.exit(0));
