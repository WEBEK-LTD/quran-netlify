// The recitation check: follows the reciter through the expected ayat and marks each word.
//
// The reciter's voice arrives as short pieces of text (one per breath / pause). Each piece is
// placed on the expected text by a letter-level alignment (so «يا أيها» heard as two words still
// matches the Uthmani «يَٰٓأَيُّهَا», and a letter heard differently costs one letter, not a word):
//   – it may start where the reciter is (the next expected word), a little before it (he went
//     back to repeat), or further on (he skipped words or whole ayat: those are marked missed);
//   – it may end anywhere (the piece stops mid-ayah).
// Word states: pending (not reached yet), ok, wrong (read differently), missed (left out),
// fixed (wrong or missed, then repeated correctly), skip (an optional word left out: the basmala
// before a surah, which is not a mistake).
// Pure functions, no DOM; tested by scripts/test-recite.mjs.
import { normRecite, normWords, letterCost, stripBasmala, dropIstiadha } from './normalize.js';

const BACK_WORDS = 15;       // how far back a piece may start (repeating)
const SKIP_COST = 0.4;       // per letter jumped over ahead of the reciter
const REPEAT_COST = 3;       // fixed cost to start a piece behind the reciter
const INS = 1, DEL = 1;      // a letter heard that is not in the text / a letter of the text not heard
const OK_RATIO = 0.7;        // share of a word's letters that must match for it to count as read
const TAIL_RATIO = 0.6;      // a word cut by the end of a piece
const UNCLEAR_RATIO = 0.4;   // fewer matched letters than this share of the piece: not used

/**
 * Expected words for a passage.
 * @param ayat [{ s, a, text }] in reading order (Uthmani text as shown)
 * @param opts.basmala true to accept an optional basmala before the first ayah
 */
export function buildExpected(ayat, { basmala = false } = {}) {
  const words = [];
  const push = (s, a, text, opt) => {
    text.trim().split(/\s+/).forEach((raw) => {
      const n = normRecite(raw).replace(/ /g, '');
      if (n) words.push({ s, a, w: words.filter((x) => x.s === s && x.a === a).length, text: raw, n, opt });
    });
  };
  const first = ayat[0];
  if (basmala && first && first.a === 1 && first.s !== 1 && first.s !== 9) {
    push(first.s, 0, 'بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ', true);
  }
  for (const { s, a, text } of ayat) push(s, a, stripBasmala(text, s, a), false);
  return words;
}

export function createSession(words) {
  return { words, st: words.map(() => 'pending'), pos: 0, heard: 0, unclear: 0, extra: 0 };
}

function wordStart(words, k) {
  let c = 0;
  for (let i = 0; i < k; i++) c += words[i].n.length;
  return c;
}

/**
 * Feed one piece of recognised text.
 * @returns { status: 'ok'|'repeat'|'unclear'|'empty', changed: number[], pos }
 */
export function feed(sess, text) {
  const { words, st } = sess;
  let heard = normWords(text);
  if (!sess.heard) heard = dropIstiadha(heard);
  const R = heard.join('');
  if (R.length < 2) return { status: 'empty', changed: [], pos: sess.pos };
  sess.heard++;

  // window of expected words: a little behind the reciter, and enough ahead for the piece
  const pos = sess.pos;
  const w0 = Math.max(0, pos - BACK_WORDS);
  let w1 = pos, ahead = 0;
  const want = R.length * 2 + 60;
  while (w1 < words.length && ahead < want) { ahead += words[w1].n.length; w1++; }
  if (w1 === w0) return { status: 'unclear', changed: [], pos };

  let E = '';
  const wordOf = [], isStart = [], optional = [];
  for (let k = w0; k < w1; k++) {
    for (let c = 0; c < words[k].n.length; c++) {
      wordOf.push(k); isStart.push(c === 0); optional.push(!!words[k].opt);
    }
    E += words[k].n;
  }
  const pChar = wordStart(words, pos) - wordStart(words, w0);
  const nR = R.length, nE = E.length, W = nE + 1;

  // cost of starting the piece at letter j (word starts only)
  const startCost = new Float64Array(W).fill(Infinity);
  let skipped = 0;
  for (let j = 0; j < nE; j++) {
    if (j >= pChar) {
      if (isStart[j]) startCost[j] = SKIP_COST * skipped;
      if (!optional[j]) skipped++;
    } else if (isStart[j]) {
      startCost[j] = REPEAT_COST + 0.02 * (pChar - j);
    }
  }

  const D = new Float64Array((nR + 1) * W);
  const B = new Uint8Array((nR + 1) * W);  // 1 diag, 2 up (inserted letter), 3 left (deleted letter), 0 start
  for (let j = 0; j <= nE; j++) {
    let v = j < nE ? startCost[j] : Infinity, b = 0;
    if (j > 0 && D[j - 1] + DEL < v) { v = D[j - 1] + DEL; b = 3; }
    D[j] = v; B[j] = b;
  }
  for (let i = 1; i <= nR; i++) {
    const row = i * W, prev = row - W, rc = R[i - 1];
    for (let j = 0; j <= nE; j++) {
      let v = D[prev + j] + INS, b = 2;
      if (j > 0) {
        const d = D[prev + j - 1] + letterCost(E[j - 1], rc);
        if (d < v) { v = d; b = 1; }
        const l = D[row + j - 1] + DEL;
        if (l < v) { v = l; b = 3; }
      }
      D[row + j] = v; B[row + j] = b;
    }
  }
  // free end: the cheapest place to stop
  let jEnd = 0, best = Infinity;
  const last = nR * W;
  for (let j = 0; j <= nE; j++) if (D[last + j] < best) { best = D[last + j]; jEnd = j; }

  // walk back: how well each expected letter was read
  const got = new Float64Array(nE);      // 1 same letter, 0.5 near letter
  const covered = new Uint8Array(nE);    // a heard letter sits on it
  let i = nR, j = jEnd;
  while (i > 0 || (j > 0 && B[j] === 3)) {
    const b = B[i * W + j];
    if (b === 1) { covered[j - 1] = 1; got[j - 1] = 1 - letterCost(E[j - 1], R[i - 1]); i--; j--; }
    else if (b === 2) i--;
    else if (b === 3) j--;
    else break;
  }
  const jStart = j;
  const matched = got.reduce((a, b) => a + b, 0);
  // too little of what was heard lands on the text, or the stretch it lands on is mostly not read:
  // noise, talk, or a passage outside the one chosen. (Heard words before or after the passage,
  // e.g. the reciter carried on past the last ayah, are fine as long as the rest matches well.)
  if (jEnd <= jStart || matched < Math.max(4, UNCLEAR_RATIO * 0.6 * nR) || matched < 0.5 * (jEnd - jStart)) {
    sess.unclear++;
    return { status: 'unclear', changed: [], pos };
  }

  // per word in the aligned stretch
  const kStart = wordOf[jStart];
  const verdict = new Map();
  let cut = -1;  // index of a last word left pending because the piece ended in it
  for (let k = kStart; k < w1; k++) {
    const a = wordStart(words, k) - wordStart(words, w0), z = a + words[k].n.length;
    if (a >= jEnd) break;
    let g = 0, cov = 0;
    for (let c = a; c < z; c++) { g += got[c]; cov += covered[c]; }
    const ratio = g / words[k].n.length;
    if (z > jEnd) {               // the piece stopped inside this word
      if (ratio >= TAIL_RATIO) verdict.set(k, 'ok'); else cut = k;
      break;
    }
    verdict.set(k, ratio >= OK_RATIO ? 'ok' : cov === 0 ? (words[k].opt ? 'skip' : 'missed') : 'wrong');
  }
  // most of the stretch must be read right, otherwise it is talk or noise that happens to share
  // letters with the text (short words like «قل», «من» match by chance): change nothing
  let okLetters = 0, spanLetters = 0;
  for (const [k, v] of verdict) {
    spanLetters += words[k].n.length;
    if (v === 'ok') okLetters += words[k].n.length;
  }
  if (okLetters < 0.5 * spanLetters) {
    sess.unclear++;
    return { status: 'unclear', changed: [], pos };
  }
  // words jumped over between the reciter and where this piece starts
  for (let k = pos; k < kStart; k++) verdict.set(k, words[k].opt ? 'skip' : 'missed');

  const changed = [];
  let lastNew = pos - 1, lastSeen = -1;
  for (const [k, v] of verdict) {
    lastSeen = Math.max(lastSeen, k);
    if (k < pos) {
      // repeated: a word that was wrong or left out, now read right, is marked fixed
      if (v === 'ok' && (st[k] === 'wrong' || st[k] === 'missed')) { st[k] = 'fixed'; changed.push(k); }
      continue;
    }
    if (st[k] !== v) { st[k] = v; changed.push(k); }
    lastNew = Math.max(lastNew, k);
  }
  if (cut >= 0 && cut < pos) cut = -1;
  sess.pos = Math.max(pos, lastNew + 1);
  const status = lastSeen < pos ? 'repeat' : 'ok';
  return { status, changed: changed.sort((a, b) => a - b), pos: sess.pos };
}

/** Marks every word not reached yet as missed (the reciter pressed «finish»). */
export function finish(sess, { markRest = false } = {}) {
  const changed = [];
  if (markRest) {
    for (let k = sess.pos; k < sess.words.length; k++) {
      sess.st[k] = sess.words[k].opt ? 'skip' : 'missed'; changed.push(k);
    }
    sess.pos = sess.words.length;
  }
  return changed;
}

/**
 * Totals and the list of mistakes by ayah.
 * Only words reached count (the reciter may stop before the end of the passage).
 */
export function summary(sess) {
  const { words, st } = sess;
  let ok = 0, wrong = 0, missed = 0, fixed = 0, reached = 0;
  const byAyah = new Map();
  words.forEach((w, k) => {
    const s = st[k];
    if (w.opt || s === 'pending' || s === 'skip') return;
    reached++;
    if (s === 'ok') ok++;
    else if (s === 'fixed') fixed++;
    else if (s === 'wrong') wrong++;
    else if (s === 'missed') missed++;
    if (s === 'wrong' || s === 'missed' || s === 'fixed') {
      const key = `${w.s}:${w.a}`;
      if (!byAyah.has(key)) byAyah.set(key, { s: w.s, a: w.a, words: [] });
      byAyah.get(key).words.push({ k, text: w.text, kind: s });
    }
  });
  // an ayah whose words were all left out is a skipped ayah
  const ayahWords = new Map();
  words.forEach((w, k) => { if (!w.opt) { const key = `${w.s}:${w.a}`; (ayahWords.get(key) || ayahWords.set(key, []).get(key)).push(k); } });
  const mistakes = [...byAyah.values()].map((m) => {
    const all = ayahWords.get(`${m.s}:${m.a}`) || [];
    const skipped = all.length > 0 && all.every((k) => st[k] === 'missed');
    return { ...m, skipped };
  });
  const accuracy = reached ? Math.round(((ok + fixed) / reached) * 100) : 0;
  return { total: words.filter((w) => !w.opt).length, reached, ok, wrong, missed, fixed, accuracy, mistakes };
}
