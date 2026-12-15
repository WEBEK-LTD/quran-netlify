// ─── «حديث اليوم» ────────────────────────────────────────────────────────────
// Light on purpose: the app's home screen imports it. The texts are bundled
// (src/data/hadith/daily/*.json, one lazy chunk per language), so the card works
// offline and never waits for the CDN.
import { DAILY_REFS } from '../data/hadith/daily-refs.js';
import { dailyIndex, translationFor, TRANSLATION_LANGS } from './core.js';

const FILES = import.meta.glob('../data/hadith/daily/*.json', { import: 'default' });
const load = lang3 => {
  const f = FILES[`../data/hadith/daily/${lang3}.json`];
  return f ? f() : Promise.resolve(null);
};

export const DAILY_COUNT = DAILY_REFS.length;

/** Today's reference: { book, number, index } — the same for everyone on that date. */
export function dailyRef(date = new Date()) {
  const index = dailyIndex(date, DAILY_REFS.length);
  const [book, number] = DAILY_REFS[index];
  return { book, number, index };
}

/**
 * Today's hadith with the translation for the interface language:
 * { book, number, arabicnumber?, text, grade, basis, tr: { lang3, text, fallback } | null }
 */
export async function loadDaily(uiLang, date = new Date()) {
  const { index } = dailyRef(date);
  const ar = await load('ara');
  const item = ar && ar[index];
  if (!item) return null;
  let tr = null;
  const want = translationFor(TRANSLATION_LANGS, uiLang);
  if (want) {
    let text = ((await load(want.lang3)) || [])[index] || null;
    let lang3 = want.lang3, fallback = want.fallback;
    if (!text && lang3 !== 'eng') { text = ((await load('eng')) || [])[index] || null; lang3 = 'eng'; fallback = true; }
    if (text) tr = { lang3, text, fallback };
  }
  return { ...item, tr };
}

/** Bundled copy of one daily hadith in one language (Arabic: the item; others: the text). */
export async function dailyEntry(book, number, lang3) {
  const i = DAILY_REFS.findIndex(([b, n]) => b === book && n === number);
  if (i === -1) return null;
  const arr = await load(lang3);
  return arr ? arr[i] || null : null;
}
