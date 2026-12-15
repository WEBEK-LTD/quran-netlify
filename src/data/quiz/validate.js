// ─── Quiz question validation ────────────────────────────────────────────────
// One set of rules for scripts/test-quiz.mjs (the bundled banks) and the admin
// dashboard's question form (edits and additions saved to the server). The test adds
// what needs the Mushaf text: every surah:ayah's words and every ﴿quote﴾ are matched
// against the ayah itself.
import { SURAHS_META } from '../../data.js';
import { LANGS, BOOKS, REFS, PROPHETS, COMPANIONS } from './common.js';

export const AUDIENCES = ['kids', 'adults'];
export const CATEGORIES = {
  kids: ['pillars', 'prophets', 'quran', 'adhkar', 'manners', 'seerah'],
  adults: ['quran', 'seerah', 'prophets', 'aqeedah', 'fiqh', 'hadith', 'sahaba', 'history'],
};
export const LEVELS = { kids: [1, 2], adults: [1, 2, 3] };
export const TYPES = ['mc', 'tf', 'pick'];

const isText = t => typeof t === 'string' && t.trim() !== '' && t === t.trim();
// Latin-script languages must not be left in Arabic by mistake (a ﴿quote﴾ inside is fine).
const LATIN = /[A-Za-zÀ-ÿĞğİıŞşÇçÖöÜü]/;
const ARABIC = /[؀-ۿ]/;

export function checkTuple(t, label, errs) {
  if (!Array.isArray(t) || t.length !== LANGS.length) { errs.push(`${label}: needs ${LANGS.length} languages`); return; }
  t.forEach((s, i) => {
    const l = LANGS[i];
    if (!isText(s)) errs.push(`${label} [${l}]: missing or untrimmed text`);
    else if ((l === 'ar' || l === 'ur') && !ARABIC.test(s)) errs.push(`${label} [${l}]: not in Arabic script`);
    else if (l !== 'ar' && l !== 'ur' && !LATIN.test(s.replace(/﴿[^﴾]*﴾/g, ''))) errs.push(`${label} [${l}]: not translated`);
  });
}

// Stable key of an option, to tell options apart.
export function optionKey(o, li = 0) {
  if (o && typeof o === 'object' && !Array.isArray(o)) {
    if ('n' in o) return 'n:' + o.n;
    if ('s' in o) return 's:' + o.s;
    if ('p' in o) return 'p:' + o.p;
    if ('c' in o) return 'c:' + o.c;
    if ('tf' in o) return 'tf:' + o.tf;
  }
  return Array.isArray(o) ? 't:' + String(o[li] || '').trim() : '?';
}

export function checkSource(src, errs) {
  if (!src || typeof src !== 'object') { errs.push('source missing'); return; }
  if (src.k === 'q') {
    const meta = SURAHS_META[src.s - 1];
    if (!Number.isInteger(src.s) || !meta) { errs.push(`surah ${src.s} does not exist`); return; }
    if (!Number.isInteger(src.a) || src.a < 1 || src.a > meta[2]) errs.push(`ayah ${src.s}:${src.a} does not exist (${meta[2]} ayahs)`);
    if (src.b !== undefined && (!Number.isInteger(src.b) || src.b <= src.a || src.b > meta[2])) errs.push(`ayah range ${src.s}:${src.a}-${src.b} is not valid`);
    if (!src.gen && !isText(src.v || '')) errs.push(`Quran source ${src.s}:${src.a} needs the words to check (v)`);
  } else if (src.k === 'h') {
    if (!BOOKS[src.book]) errs.push(`unknown hadith collection "${src.book}"`);
    if (!Number.isInteger(src.n) || src.n < 1 || src.n > 8000) errs.push(`hadith number "${src.n}" is not valid`);
  } else if (src.k === 'r') {
    if (src.ref) { if (!REFS[src.ref]) errs.push(`unknown reference "${src.ref}"`); }
    else checkTuple(src.t, 'reference', errs);
  } else errs.push(`unknown source kind "${src.k}"`);
}

// → array of error strings (empty when the question is valid).
export function validateQuestion(q, audience) {
  const errs = [];
  if (!q || typeof q !== 'object') return ['not an object'];
  if (typeof q.id !== 'string' || !/^[a-z0-9][a-z0-9-]{1,40}$/.test(q.id)) errs.push(`id "${q.id}" is not valid`);
  if (audience && !(CATEGORIES[audience] || []).includes(q.cat)) errs.push(`category "${q.cat}" is not valid for ${audience}`);
  if (audience && !(LEVELS[audience] || []).includes(q.level)) errs.push(`level "${q.level}" is not valid for ${audience}`);
  if (!TYPES.includes(q.type)) errs.push(`type "${q.type}" is not valid`);
  if (q.type === 'pick') { if (q.q != null) checkTuple(q.q, 'question', errs); }
  else checkTuple(q.q, 'question', errs);
  if (!Array.isArray(q.o)) errs.push('options missing');
  else {
    const min = 2, max = 4;
    if (q.o.length < min || q.o.length > max) errs.push(`needs ${min}–${max} options`);
    if (q.type === 'tf' && !(q.o.length === 2 && q.o.every(o => o && 'tf' in o))) errs.push('true/false needs the two true/false options');
    q.o.forEach((o, i) => {
      if (Array.isArray(o)) checkTuple(o, `option ${i + 1}`, errs);
      else if (!o || typeof o !== 'object') errs.push(`option ${i + 1} is empty`);
      else if ('n' in o) { if (!Number.isFinite(o.n)) errs.push(`option ${i + 1}: not a number`); }
      else if ('s' in o) { if (!SURAHS_META[o.s - 1]) errs.push(`option ${i + 1}: surah ${o.s} does not exist`); }
      else if ('p' in o) { if (!PROPHETS[o.p]) errs.push(`option ${i + 1}: unknown prophet "${o.p}"`); }
      else if ('c' in o) { if (!COMPANIONS[o.c]) errs.push(`option ${i + 1}: unknown name "${o.c}"`); }
      else if (!('tf' in o)) errs.push(`option ${i + 1} is not valid`);
    });
    for (let li = 0; li < LANGS.length; li++) {
      const keys = q.o.map(o => optionKey(o, li));
      if (new Set(keys).size !== keys.length) { errs.push(`two options are the same [${LANGS[li]}]`); break; }
    }
    if (!Number.isInteger(q.a) || q.a < 0 || q.a >= q.o.length) errs.push('the correct answer is not one of the options');
  }
  checkTuple(q.x, 'explanation', errs);
  checkSource(q.src, errs);
  return errs;
}

// Arabic for duplicate checks and Quran matching: no harakat or Quranic marks, one form of
// alef / ya / ta marbuta / hamza seats, alef dropped (Uthmani spelling writes it differently).
export function normAr(s) {
  return String(s || '').normalize('NFC')
    .replace(/[ؐ-ًؚ-ٰٟۖ-ۭ࣓-ࣿـ]/g, '')
    .replace(/[ٱأإآ]/g, 'ا').replace(/ى/g, '').replace(/ة/g, 'ه').replace(/ؤ/g, 'و')
    .replace(/[ءئ]/g, '').replace(/ا/g, '')
    // Uthmani spellings: الصلوة / الزكوة / الحيوة, and الّيل / الّذي written with one lam
    .replace(/(صل|زك|حي|نج|مشك)وه/g, '$1ه').replace(/لل/g, 'ل')
    // يا موسى → يموسى, إبرٰهم, النبيّن, داود
    .replace(/برهيم/g, 'برهم').replace(/يي/g, 'ي').replace(/وو/g, 'و')
    .replace(/[^ء-ي ]/g, ' ').replace(/\s+/g, ' ').trim()
    // vocative يا is joined to the name in the Uthmani script
    .replace(/(^| )ي (?=\S)/g, '$1ي');
}

// The Arabic text a duplicate check compares (the prompt, or the true statement of a pick).
export function dupKey(q) {
  if (q.type === 'pick') return 'pick:' + normAr((q.o[q.a] || [])[0]);
  return q.type + ':' + normAr((q.q || [])[0]);
}

// ﴿quotes﴾ in the Arabic texts of a question.
export function quotesOf(q) {
  const out = [];
  const take = s => { for (const m of String(s || '').matchAll(/﴿([^﴾]+)﴾/g)) out.push(m[1]); };
  take(q.q && q.q[0]);
  (q.o || []).forEach(o => Array.isArray(o) && take(o[0]));
  take(q.x && q.x[0]);
  return out;
}
