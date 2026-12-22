// Quiz banks (src/data/quiz/): schema, ids, sources checked against the Mushaf text,
// answers, duplicates, translations; the kids' stories and pairs; the game engine.
//   node --test scripts/test-quiz.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { SURAHS_META } from '../src/data.js';
import { LANGS, PROPHETS } from '../src/data/quiz/common.js';
import { validateQuestion, checkTuple, checkSource, normAr, dupKey, quotesOf, CATEGORIES } from '../src/data/quiz/validate.js';
import { generatedAdults, generatedKids, juzOf } from '../src/data/quiz/generated.js';

const root = resolve(import.meta.dirname, '..');
const MUSHAF = JSON.parse(readFileSync(resolve(root, 'scripts/seo-data/quran-uthmani-hafs.json'), 'utf8'));
const FACTS = JSON.parse(readFileSync(resolve(root, 'scripts/seo-data/surah-facts.json'), 'utf8'));
// The text of every hadith the banks cite, by collection and number (built by scripts/quiz-hadith.mjs).
const HADITH = JSON.parse(readFileSync(resolve(root, 'scripts/seo-data/quiz-hadith.json'), 'utf8'));
const quizDir = resolve(root, 'src/data/quiz');
const bankFiles = readdirSync(quizDir).filter(f => /^(kids|adults)-.+\.js$/.test(f));

const BANKS = { kids: [], adults: [] };
for (const f of bankFiles) {
  const mod = await import(resolve(quizDir, f));
  BANKS[f.startsWith('kids') ? 'kids' : 'adults'].push(...mod.default.map(q => ({ ...q, _file: f })));
}
BANKS.adults.push(...generatedAdults().map(q => ({ ...q, _file: 'generated.js' })));
BANKS.kids.push(...generatedKids().map(q => ({ ...q, _file: 'generated.js' })));
const ALL = [...BANKS.kids.map(q => ['kids', q]), ...BANKS.adults.map(q => ['adults', q])];
const label = q => `${q._file} ${q.id}`;

// Normalised text of an ayah range.
function ayahText(s, a, b = a, also) {
  const list = MUSHAF[s - 1];
  const t = normAr(list.slice(a - 1, b || a).join(' '));
  return also ? t + ' | ' + ayahText(also[0], also[1]) : t;
}

test('the Mushaf text and SURAHS_META agree (114 surahs, 6236 ayahs)', () => {
  assert.equal(MUSHAF.length, 114);
  assert.equal(MUSHAF.reduce((n, s) => n + s.length, 0), 6236);
  SURAHS_META.forEach((m, i) => assert.equal(MUSHAF[i].length, m[2], `surah ${i + 1}`));
});

test('banks have the expected size', () => {
  assert.ok(BANKS.kids.length >= 500, `kids: ${BANKS.kids.length}`);
  assert.ok(BANKS.adults.length >= 500, `adults: ${BANKS.adults.length}`);
});

test('every question matches the schema, in all 6 languages', () => {
  const errs = [];
  for (const [aud, q] of ALL) for (const e of validateQuestion(q, aud)) errs.push(`${label(q)}: ${e}`);
  assert.deepEqual(errs, []);
});

test('ids are unique across both audiences', () => {
  const seen = new Map();
  for (const [, q] of ALL) {
    assert.ok(!seen.has(q.id), `${q.id} in ${q._file} and ${seen.get(q.id)}`);
    seen.set(q.id, q._file);
  }
});

test('no duplicate questions in an audience', () => {
  for (const aud of Object.keys(BANKS)) {
    const seen = new Map();
    for (const q of BANKS[aud]) {
      const k = dupKey(q);
      assert.ok(!seen.has(k), `${label(q)} repeats ${seen.get(k)}`);
      seen.set(k, q.id);
    }
  }
});

test('the correct answer is one of the options', () => {
  for (const [, q] of ALL) {
    assert.ok(Number.isInteger(q.a) && q.a >= 0 && q.a < q.o.length, label(q));
    assert.ok(q.o[q.a] !== undefined, label(q));
  }
});

test('every surah:ayah exists and contains the words it is cited for', () => {
  const errs = [];
  for (const [, q] of ALL) {
    const s = q.src;
    if (s.k !== 'q') continue;
    const meta = SURAHS_META[s.s - 1];
    if (!meta || s.a < 1 || s.a > meta[2] || (s.b && s.b > meta[2])) { errs.push(`${label(q)}: ${s.s}:${s.a} out of range`); continue; }
    if (s.gen) continue;
    const text = ayahText(s.s, s.a, s.b, s.also);
    if (!text.includes(normAr(s.v))) errs.push(`${label(q)}: «${s.v}» not in ${s.s}:${s.a}${s.b ? '-' + s.b : ''}`);
  }
  assert.deepEqual(errs, []);
});

test('every ﴿quote﴾ is found word for word in the cited ayah(s)', () => {
  const errs = [];
  for (const [, q] of ALL) {
    const quotes = quotesOf(q);
    if (!quotes.length) continue;
    if (q.src.k !== 'q') { errs.push(`${label(q)}: quotes the Quran without a Quran source`); continue; }
    const text = ayahText(q.src.s, q.src.a, q.src.b, q.src.also);
    for (const qt of quotes) if (!text.includes(normAr(qt))) errs.push(`${label(q)}: ﴿${qt}﴾ not in ${q.src.s}:${q.src.a}`);
    // the same quote must also appear in every translated explanation/question
    for (const field of ['q', 'x']) {
      const t = q[field];
      if (!Array.isArray(t)) continue;
      const arQuotes = (t[0].match(/﴿[^﴾]+﴾/g) || []);
      for (let i = 1; i < LANGS.length; i++) {
        for (const aq of arQuotes) if (!t[i].includes(aq)) errs.push(`${label(q)}: ${field}[${LANGS[i]}] lacks the quote ${aq}`);
      }
    }
  }
  assert.deepEqual(errs, []);
});

test('every hadith source with words (v) has them under that number', () => {
  const errs = [];
  for (const [, q] of ALL) {
    const s = q.src;
    if (s.k !== 'h' || !s.v) continue;
    const text = (HADITH[s.book] || {})[String(s.n)];
    if (!text) errs.push(`${label(q)}: ${s.book} ${s.n} missing from quiz-hadith.json (run scripts/quiz-hadith.mjs)`);
    else if (!normAr(text).includes(normAr(s.v))) errs.push(`${label(q)}: «${s.v}» is not in ${s.book} ${s.n}`);
  }
  assert.deepEqual(errs, []);
});

test('questions built from the Mushaf data give the right answers', () => {
  for (const q of [...BANKS.adults, ...BANKS.kids].filter(x => x.src.gen)) {
    const s = q.src.s, right = q.o[q.a];
    if (q.src.gen === 'count') assert.equal(right.n, MUSHAF[s - 1].length, q.id);
    else if (q.src.gen === 'order') assert.equal(right.n, s, q.id);
    else if (q.src.gen === 'type') {
      const place = FACTS.find(f => f.n === s).place;
      assert.equal(right[0], place === 'makkah' ? 'مكية' : 'مدنية', q.id);
      assert.equal(SURAHS_META[s - 1][3], right[0], q.id);
    } else if (q.src.gen === 'juz') {
      assert.equal(right.n, juzOf(s), q.id);
      assert.equal(right.n, FACTS.find(f => f.n === s).juz[0], q.id);
    } else if (q.src.gen === 'next') {
      assert.equal(right.s, q.src.after + 1, q.id);
      assert.equal(right.s, s, q.id);
    } else assert.fail(`unknown generated kind ${q.src.gen}`);
    for (let i = 0; i < q.o.length; i++) if (i !== q.a && 'n' in right) assert.notEqual(q.o[i].n, right.n, q.id);
    for (let i = 0; i < q.o.length; i++) if (i !== q.a && 's' in right) assert.notEqual(q.o[i].s, right.s, q.id);
  }
});

test('every category and level has questions', () => {
  for (const aud of Object.keys(BANKS)) {
    for (const c of CATEGORIES[aud]) {
      const n = BANKS[aud].filter(q => q.cat === c).length;
      assert.ok(n >= 10, `${aud}/${c}: only ${n}`);
    }
  }
});

test('kids stories and pairs: ordered events with sources, accurate pairs', async () => {
  const { STORIES, PAIR_SETS } = await import('../src/data/quiz/stories.js');
  const errs = [];
  const ids = new Set();
  for (const st of STORIES) {
    if (ids.has(st.id)) errs.push(`story ${st.id} repeated`); ids.add(st.id);
    if (!PROPHETS[st.prophet] && st.prophet !== null) errs.push(`story ${st.id}: unknown prophet`);
    checkTuple(st.title, `story ${st.id} title`, errs);
    if (st.events.length < 3 || st.events.length > 5) errs.push(`story ${st.id}: needs 3–5 events`);
    st.events.forEach((ev, i) => {
      checkTuple(ev.t, `story ${st.id} event ${i + 1}`, errs);
      checkSource(ev.src, errs);
      if (ev.src.k === 'q' && !ayahText(ev.src.s, ev.src.a, ev.src.b).includes(normAr(ev.src.v))) errs.push(`story ${st.id} event ${i + 1}: «${ev.src.v}» not in ${ev.src.s}:${ev.src.a}`);
    });
  }
  for (const set of PAIR_SETS) {
    checkTuple(set.title, `pairs ${set.id}`, errs);
    if (set.pairs.length < 4) errs.push(`pairs ${set.id}: needs at least 4 pairs`);
    const lefts = new Set(), rights = new Set();
    for (const p of set.pairs) {
      const lk = JSON.stringify(p.l), rk = JSON.stringify(p.r);
      if (lefts.has(lk) || rights.has(rk)) errs.push(`pairs ${set.id}: an item appears twice`);
      lefts.add(lk); rights.add(rk);
      for (const side of [p.l, p.r]) {
        if (Array.isArray(side)) checkTuple(side, `pairs ${set.id}`, errs);
        else if (side.p && !PROPHETS[side.p]) errs.push(`pairs ${set.id}: unknown prophet ${side.p}`);
        else if (side.s && !SURAHS_META[side.s - 1]) errs.push(`pairs ${set.id}: no surah ${side.s}`);
      }
      if (set.kind === 'surah-number' && p.r.n !== p.l.s) errs.push(`pairs ${set.id}: surah ${p.l.s} is not number ${p.r.n}`);
      if (p.src) {
        checkSource(p.src, errs);
        if (p.src.k === 'q' && !ayahText(p.src.s, p.src.a, p.src.b).includes(normAr(p.src.v))) errs.push(`pairs ${set.id}: «${p.src.v}» not in ${p.src.s}:${p.src.a}`);
      } else if (set.kind !== 'surah-number') errs.push(`pairs ${set.id}: a pair has no source`);
    }
  }
  assert.deepEqual(errs, []);
});

test('engine: daily set is the same for everyone that day, scoring and stars', async () => {
  const E = await import('../src/quiz/engine.js');
  const bank = BANKS.adults;
  const a = E.dailySet(bank, '2027-03-01', 5).map(q => q.id);
  const b = E.dailySet([...bank].reverse(), '2027-03-01', 5).map(q => q.id);
  const c = E.dailySet(bank, '2027-03-02', 5).map(q => q.id);
  assert.equal(a.length, 5);
  assert.deepEqual(a, b, 'order of the bank does not matter');
  assert.notDeepEqual(a, c, 'another day, another set');
  assert.equal(E.comboMultiplier(0), 1);
  assert.ok(E.comboMultiplier(8) > E.comboMultiplier(2));
  assert.equal(E.starsFor(10, 10), 3);
  assert.equal(E.starsFor(6, 10), 2);
  assert.equal(E.starsFor(1, 10), 1);
  assert.equal(E.starsFor(0, 10), 0);
  assert.ok(E.pointsFor({ correct: true, combo: 0, timeFrac: 1, timed: true }) > E.pointsFor({ correct: true, combo: 0, timeFrac: 0.1, timed: true }));
  assert.equal(E.pointsFor({ correct: false, combo: 3 }), 0);
  // rounds bring questions not asked yet before any repeat
  const pool = bank.slice(0, 30);
  const seen = new Set(pool.slice(0, 25).map(q => q.id));
  const round = E.pickRound(pool, { n: 10, seen });
  assert.equal(round.length, 10);
  assert.equal(round.filter(q => !seen.has(q.id)).length, 5, 'the 5 unseen questions all come first');
  assert.equal(new Set(round.map(q => q.id)).size, 10, 'no question twice in a round');
  assert.equal(E.nextStreak({ last: '2027-03-01', n: 4 }, '2027-03-02').n, 5);
  assert.equal(E.nextStreak({ last: '2027-03-01', n: 4 }, '2027-03-03').n, 1);
  assert.equal(E.nextStreak({ last: '2027-02-28', n: 2 }, '2027-03-01').n, 3);
});
