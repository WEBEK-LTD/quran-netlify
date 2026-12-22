// The other printed mushafs (public/mushaf/{turkish,indopak,warsh,qalun}): every ayah once, in order, on
// its pages; no more lines than the mushaf has; the index (src/mushaf/editions/*.js) agrees with the pages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const AYAHS = { turkish: 6236, indopak: 6236, warsh: 6214, qalun: 6214 };   // Kufi count; Madani count (Warsh, Qalun)

for (const ed of Object.keys(AYAHS)) {
  test(`${ed}: pages hold every ayah once, in order`, async () => {
    const idx = await import(join(ROOT, 'src', 'mushaf', 'editions', `${ed}.js`));
    assert.equal(idx.PAGE_FIRST.length, idx.PAGES);
    assert.equal(idx.PAGE_JUZ.length, idx.PAGES);
    assert.ok(idx.BASMALA.startsWith('بِس') && idx.BASMALA.length < 60);
    let last = [1, 0], count = 0, surahsOpened = 0;
    for (let p = 1; p <= idx.PAGES; p++) {
      const pg = JSON.parse(readFileSync(join(ROOT, 'public', 'mushaf', ed, `p${String(p).padStart(3, '0')}.json`), 'utf8'));
      assert.equal(pg.p, p);
      assert.ok(pg.l.length <= idx.LINES, `page ${p}: ${pg.l.length} lines`);
      assert.ok(pg.w > 5 && pg.w < 40, `page ${p}: width ${pg.w}`);
      let first = null;
      for (const l of pg.l) {
        if (l.t === 's') surahsOpened++;
        if (l.t !== 'a') continue;
        const words = l.x.split(' ');
        assert.equal(words.length, l.k.reduce((n, k) => n + k[2], 0), `page ${p}: words and ayah runs differ`);
        for (const [s, a] of l.k) {
          if (!first) first = [s, a];
          if (s === last[0] && a === last[1]) continue;            // the same ayah goes on
          const next = (s === last[0] && a === last[1] + 1) || (s === last[0] + 1 && a === 1);
          assert.ok(next, `page ${p}: ${s}:${a} after ${last.join(':')}`);
          last = [s, a];
          count++;
        }
      }
      assert.deepEqual(idx.PAGE_FIRST[p - 1], first, `page ${p}: first ayah`);
      assert.ok(idx.PAGE_JUZ[p - 1] >= (p > 1 ? idx.PAGE_JUZ[p - 2] : 1));
    }
    assert.equal(count, AYAHS[ed]);
    assert.deepEqual(last, [114, 6]);
    assert.equal(surahsOpened, 114);
    assert.equal(idx.PAGE_JUZ[idx.PAGES - 1], 30);
  });
}
