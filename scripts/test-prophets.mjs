// Prophets' stories: the bundled data, the admin overrides merge (src/content/remoteContent.js)
// and the episodes kept on the phone (src/pages/prophets/storyDownloads.js) with stand-in plugins.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const store = new Map();   // path → size
globalThis.localStorage = { _d: {}, getItem(k) { return this._d[k] ?? null; }, setItem(k, v) { this._d[k] = String(v); }, removeItem(k) { delete this._d[k]; } };
globalThis.window = {
  location: { hostname: 'nuralquran.net' },
  Capacitor: { isNativePlatform: () => true, convertFileSrc: u => u.replace('file://', 'https://localhost/_capacitor_file_') },
};

const LANGS = ['ar', 'en', 'tr', 'fr', 'ur', 'id'];

test('bundled stories: 25 prophets, all languages, valid Quran references', async () => {
  const STORIES = (await import('../src/data/prophets/stories.js')).default;
  const { SURAHS_META } = await import('../src/data.js');
  assert.equal(STORIES.length, 25);
  assert.equal(new Set(STORIES.map(s => s.id)).size, 25);
  assert.deepEqual(STORIES.map(s => s.order), Array.from({ length: 25 }, (_, i) => i + 1));
  for (const s of STORIES) {
    assert.equal(s.reviewed, false, `${s.id} ships unreviewed`);
    for (const k of ['name', 'epithet', 'place', 'people', 'summary']) for (const l of LANGS) assert.ok(s[k][l], `${s.id}.${k}.${l}`);
    assert.ok(s.sections.length >= 5 && s.sections.length <= 8, `${s.id} sections`);
    for (const sec of s.sections) for (const l of ['ar', 'en']) assert.ok(sec.h[l] && sec.b[l], `${s.id} section ${l}`);
    for (const l of LANGS) assert.ok(s.lessons[l].length >= 3 && s.lessons[l].length <= 5 && s.lessons[l].length === s.lessons.ar.length, `${s.id} lessons ${l}`);
    assert.ok(s.refs.length > 0, `${s.id} refs`);
    for (const r of s.refs) {
      const n = SURAHS_META[r.s - 1]?.[2];
      assert.ok(n && r.a >= 1 && r.a <= r.b && r.b <= n, `${s.id} ref ${r.s}:${r.a}-${r.b}`);
    }
    assert.ok(Buffer.byteLength(JSON.stringify(s)) < 64000, `${s.id} fits the API's size limit`);
  }
});

test('bundled media: https links, YouTube ids, place pictures from Wikimedia Commons', () => {
  const raw = JSON.parse(fs.readFileSync(new URL('../src/data/prophets/media.json', import.meta.url), 'utf8'));
  for (const m of raw.items) {
    for (const eps of Object.values(m.audio || {})) for (const e of eps) {
      assert.match(e.url, /^https:\/\//, `${m.id} audio`);
      assert.ok(e.title, `${m.id} audio title`);
    }
    for (const v of m.videos || []) assert.match(v.id, /^[\w-]{11}$/, `${m.id} video`);
    if (m.image) {
      assert.match(m.image.thumb, /^https:\/\/upload\.wikimedia\.org\//, `${m.id} image`);
      assert.ok(m.image.author && m.image.license && m.image.page, `${m.id} attribution`);
    }
  }
});

test('mergeContent: edits, additions, deletions and the review flag', async () => {
  const { mergeContent } = await import('../src/content/remoteContent.js');
  const bundled = [{ id: 'adam', order: 1, name: { ar: 'آدم' }, reviewed: false }, { id: 'nuh', order: 3, reviewed: false }];
  const out = mergeContent(bundled, {
    rev: '7',
    items: [
      { id: 'adam', data: { name: { ar: 'آدم عليه السلام' } }, reviewed: true },
      { id: 'nuh', deleted: true },
      { id: 'new1', data: { order: 26, name: { ar: 'جديد' } }, reviewed: false },
      { id: 'gone', deleted: true },
    ],
  });
  assert.deepEqual(out.map(s => [s.id, s._origin, s._reviewed]), [['adam', 'edited', true], ['new1', 'added', false]]);
  assert.equal(out[0].name.ar, 'آدم عليه السلام');
  assert.equal(out[0].order, 1, 'fields the admin did not touch are kept');
  // No server answer → the bundled list as is.
  assert.deepEqual(mergeContent(bundled, null).map(s => s._origin), ['bundled', 'bundled']);
});

test('loadRemoteContent: caches the answer, falls back to it when offline', async () => {
  const rc = await import('../src/content/remoteContent.js');
  let calls = 0;
  globalThis.fetch = async (url) => {
    calls++;
    assert.match(String(url), /\/v1\/content\/stories$/);
    return { ok: true, json: async () => ({ ok: true, data: { rev: '3', items: [{ id: 'adam', data: {}, reviewed: true }] } }) };
  };
  const a = await rc.loadRemoteContent('stories');
  assert.equal(a.rev, '3');
  assert.equal(rc.readCachedContent('stories').items.length, 1);
  await rc.loadRemoteContent('stories');
  assert.equal(calls, 1, 'fresh copy reused for five minutes');
  globalThis.fetch = async () => { throw new Error('offline'); };
  const b = await rc.loadRemoteContent('stories', { force: true });
  assert.equal(b.rev, '3', 'offline → the kept copy');
});

test('story downloads: keep, use locally, remove', async () => {
  const Directory = { LibraryNoCloud: 'LIBRARY_NO_CLOUD' };
  const ROOT = 'file:///data/files';
  const Filesystem = {
    async getUri({ path }) { return { uri: `${ROOT}/${path}` }; },
    async mkdir() {},
    async readdir({ path }) {
      const pre = path + '/';
      const files = [...store].filter(([p]) => p.startsWith(pre)).map(([p, size]) => ({ name: p.slice(pre.length), size }));
      if (!files.length) throw new Error('no dir');
      return { files };
    },
    async stat({ path }) { if (!store.has(path)) throw new Error('missing'); return { size: store.get(path) }; },
    async deleteFile({ path }) { store.delete(path); },
  };
  const FileTransfer = {
    async downloadFile({ url, path }) {
      if (url.includes('broken')) throw new Error('HTTP 404');
      store.set(path.replace(ROOT + '/', ''), url.includes('tiny') ? 10 : 4_000_000);
      return { path };
    },
  };
  const sd = await import('../src/pages/prophets/storyDownloads.js');
  sd._testSetup({ Filesystem, Directory, FileTransfer });
  const url = 'https://archive.org/download/x/01.mp3';
  assert.equal(sd.storyKey(url), sd.storyKey(url));
  assert.notEqual(sd.storyKey(url), sd.storyKey(url + '?'));
  await sd.initStoryDownloads();
  assert.equal(sd.localStoryUrl(url), null);
  let changes = 0;
  const off = sd.onStoryDownloadsChange(() => changes++);
  const p = sd.downloadStory(url);
  assert.equal(sd.isStoryDownloading(url), true);
  assert.equal(await p, true);
  assert.ok(changes >= 2);
  assert.equal(sd.isStoryDownloaded(url), true);
  assert.equal(sd.localStoryUrl(url), `https://localhost/_capacitor_file_/data/files/stories/${sd.storyKey(url)}.mp3`);
  assert.equal(await sd.downloadStory('https://x.test/broken.mp3'), false);
  assert.equal(await sd.downloadStory('https://x.test/tiny.mp3'), false, 'an empty file is not kept');
  assert.equal(store.size, 1);
  // A restart re-checks the list against the folder.
  sd._testSetup({ Filesystem, Directory, FileTransfer });
  await sd.initStoryDownloads();
  assert.equal(sd.isStoryDownloaded(url), true);
  await sd.removeStory(url);
  assert.equal(sd.isStoryDownloaded(url), false);
  assert.equal(store.size, 0);
  off();
});
