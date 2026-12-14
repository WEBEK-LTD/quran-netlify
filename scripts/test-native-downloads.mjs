// Recitations kept on the phone (src/audio/nativeDownloads.js) with stand-in plugins.
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();   // path → size
globalThis.localStorage = { _d: {}, getItem(k) { return this._d[k] ?? null; }, setItem(k, v) { this._d[k] = String(v); }, removeItem(k) { delete this._d[k]; } };
globalThis.window = { Capacitor: { isNativePlatform: () => true, convertFileSrc: u => u.replace('file://', 'https://localhost/_capacitor_file_') } };
const Directory = { LibraryNoCloud: 'LIBRARY_NO_CLOUD' };
const ROOT = 'file:///data/files';
const fail = new Set(['002003']);
const Filesystem = {
  async getUri({ path }) { return { uri: `${ROOT}/${path}` }; },
  async mkdir() {},
  async readdir({ path }) {
    const pre = path + '/';
    const names = new Map();
    for (const [p, size] of store) if (p.startsWith(pre)) { const rest = p.slice(pre.length); const [first, ...more] = rest.split('/'); names.set(first, more.length ? { type: 'directory' } : { type: 'file', size }); }
    if (!names.size && path !== 'audio') throw new Error('no dir');
    return { files: [...names].map(([name, v]) => ({ name, ...v })) };
  },
  async stat({ path }) { if (!store.has(path)) throw new Error('missing'); return { size: store.get(path) }; },
  async deleteFile({ path }) { store.delete(path); },
  async rmdir({ path }) { for (const p of [...store.keys()]) if (p.startsWith(path + '/')) store.delete(p); },
};
const FileTransfer = {
  async downloadFile({ url, path }) {
    const code = url.match(/(\d{6})\.mp3$/)[1];
    if (fail.has(code)) throw new Error('HTTP 404');
    store.set(path.replace(ROOT + '/', ''), 50000);
    return { path };
  },
};

const nd = await import('../src/audio/nativeDownloads.js');
nd._testSetup({ Filesystem, Directory, FileTransfer });

test('download a surah: progress, failures, local URLs', async () => {
  await nd.initNativeDownloads();
  assert.equal(nd.localAudioUrl('Alafasy_128kbps', 2, 1), null);
  const items = [[1, 1], [2, 1], [2, 2], [2, 3]];
  const seen = [];
  const r = await nd.downloadFiles('Alafasy_128kbps', items, p => seen.push(p)).promise;
  assert.deepEqual({ done: r.done, failed: r.failed, total: r.total, cancelled: r.cancelled }, { done: 3, failed: 1, total: 4, cancelled: false });
  assert.deepEqual(seen.at(-1), { done: 3, failed: 1, total: 4 });
  assert.equal(nd.localAudioUrl('Alafasy_128kbps', 2, 1), 'https://localhost/_capacitor_file_/data/files/audio/Alafasy_128kbps/002001.mp3');
  assert.equal(nd.localAudioUrl('Alafasy_128kbps', 2, 3), null);
  assert.deepEqual(nd.statusOf('Alafasy_128kbps', items), { have: 3, total: 4 });
  assert.deepEqual(nd.summary(), { files: 3, bytes: 150000 });
});

test('resume: only the missing file is fetched', async () => {
  fail.clear();
  let calls = 0;
  const orig = FileTransfer.downloadFile;
  FileTransfer.downloadFile = async (o) => { calls++; return orig(o); };
  const r = await nd.downloadFiles('Alafasy_128kbps', [[1, 1], [2, 1], [2, 2], [2, 3]]).promise;
  FileTransfer.downloadFile = orig;
  assert.equal(calls, 1);
  assert.equal(r.done, 4);
});

test('the folder is the truth after a restart', async () => {
  localStorage.setItem('nq_dl_audio_v1', JSON.stringify({ Ghost: { '001001': 1 } }));
  nd._testSetup({ Filesystem, Directory, FileTransfer });
  await nd.initNativeDownloads();
  assert.equal(nd.hasLocal('Ghost', 1, 1), false);
  assert.equal(nd.hasLocal('Alafasy_128kbps', 2, 3), true);
  assert.equal(nd.summary('Alafasy_128kbps').files, 4);
});

test('cancel stops the queue', async () => {
  const items = Array.from({ length: 40 }, (_, i) => [3, i + 1]);
  const job = nd.downloadFiles('Minshawy_Murattal_128kbps', items);
  job.cancel();
  const r = await job.promise;
  assert.equal(r.cancelled, true);
  assert.ok(r.done < 40);
});

test('remove some, then everything', async () => {
  await nd.removeFiles([['Alafasy_128kbps', 2, 1]]);
  assert.equal(nd.hasLocal('Alafasy_128kbps', 2, 1), false);
  assert.equal(store.has('audio/Alafasy_128kbps/002001.mp3'), false);
  await nd.removeFiles();
  assert.deepEqual(nd.summary(), { files: 0, bytes: 0 });
  assert.equal(store.size, 0);
});

test('everyayah URL parsing', () => {
  assert.deepEqual(nd.parseAudioUrl('https://everyayah.com/data/Husary_64kbps/114006.mp3'), { reader: 'Husary_64kbps', s: 114, a: 6 });
  assert.equal(nd.parseAudioUrl('https://example.com/x.mp3'), null);
});
