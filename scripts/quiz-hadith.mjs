// Saves the text of every hadith the quiz banks cite (Sahih al-Bukhari, Sahih Muslim) to
// scripts/seo-data/quiz-hadith.json, so scripts/test-quiz.mjs can check each question's hadith
// words (src.v) against the hadith under that number. Run it after adding questions:
//   node scripts/quiz-hadith.mjs            (downloads the two collections)
//   node scripts/quiz-hadith.mjs <dir>      (uses <dir>/ara-bukhari.json and <dir>/ara-muslim.json)
// Source: fawazahmed0/hadith-api (public domain, Unlicense). Bukhari by its number; Muslim by
// the Fu'ad 'Abd al-Baqi number (its sub-narrations joined), the numbering usually cited.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { normAr } from '../src/data/quiz/validate.js';

const root = resolve(import.meta.dirname, '..');
const quiz = resolve(root, 'src/data/quiz');
const BASE = 'https://raw.githubusercontent.com/fawazahmed0/hadith-api/1/editions';

const cited = { bukhari: new Set(), muslim: new Set() };
for (const f of readdirSync(quiz).filter(f => /^(kids|adults)-.+\.js$/.test(f))) {
  for (const q of (await import(resolve(quiz, f))).default) {
    if (q.src && q.src.k === 'h' && cited[q.src.book]) cited[q.src.book].add(String(q.src.n));
  }
}

async function edition(book) {
  if (process.argv[2]) return JSON.parse(readFileSync(resolve(process.argv[2], `ara-${book}.json`), 'utf8'));
  const r = await fetch(`${BASE}/ara-${book}.min.json`);
  if (!r.ok) throw new Error(`${book}: HTTP ${r.status}`);
  return r.json();
}

const out = {};
for (const book of Object.keys(cited)) {
  const all = {};
  for (const h of (await edition(book)).hadiths) {
    // Muslim: only entries that carry the 'Abd al-Baqi number (a few have none and are left out)
    const n = Math.floor(Number(book === 'muslim' ? h.arabicnumber : (h.arabicnumber || h.hadithnumber)));
    if (!(n >= 1)) continue;
    all[n] = ((all[n] || '') + ' ' + h.text).trim();
  }
  out[book] = {};
  for (const n of [...cited[book]].sort((a, b) => a - b)) {
    if (!all[n]) throw new Error(`${book} ${n}: no such hadith`);
    out[book][n] = normAr(all[n]);
  }
}
writeFileSync(resolve(root, 'scripts/seo-data/quiz-hadith.json'), JSON.stringify(out) + '\n');
console.log(Object.entries(out).map(([b, m]) => `${b}: ${Object.keys(m).length}`).join(', '));
