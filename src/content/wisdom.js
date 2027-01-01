// «حِكم ومعلومات»: the list as shown (bundled copy + the dashboard's corrections, kind 'wisdom'),
// today's order, and what is written on each card. Data: src/data/wisdom.json (scripts/wisdom-data.mjs).
import WISDOM from '../data/wisdom.json';
import { useRemoteContent } from './remoteContent.js';
import { num, surahName, translate } from '../l10n.js';
import { LANGS } from '../data/quiz/common.js';

export { WISDOM };
export const WISDOM_KINDS = [
  { id: 'ayah', label: 'آيات', one: 'آية' },
  { id: 'hadith', label: 'أحاديث', one: 'حديث' },
  { id: 'lesson', label: 'عِبر', one: 'عبرة' },
  { id: 'fact', label: 'معلومات', one: 'معلومة' },
];
// whose words the backs of the ayat are: [ar, en, tr, fr, ur, id]
export const MEANING_BY = ['التفسير الميسّر', 'Saheeh International', 'Diyanet İşleri', 'Muhammad Hamidullah', 'فتح محمد جالندھری', 'Kementerian Agama RI'];

export const useWisdom = () => useRemoteContent('wisdom', WISDOM);

/** The text in this language, else in Arabic (also for a list written in Arabic only). */
export const pick = (t, lang) => (Array.isArray(t) ? t[LANGS.indexOf(lang)] || t[0] || '' : '');
const own = (t, lang) => (Array.isArray(t) ? t[LANGS.indexOf(lang)] || '' : '');

export function refParts(ref) {
  const m = /^(\d{1,3}):(\d{1,3})(?:-(\d{1,3}))?$/.exec(ref || '');
  return m ? { s: +m[1], a: +m[2], b: m[3] ? +m[3] : +m[2] } : null;
}
export function refLabel(ref, lang) {
  const r = refParts(ref);
  return r ? `${translate(lang, 'سورة {s}|wisdom', { s: surahName(r.s, lang) })} · ${num(r.a, lang)}${r.b > r.a ? `–${num(r.b, lang)}` : ''}` : '';
}

/** A new order every day, the same all day; the kinds take turns. */
export function dailyOrder(items, day = new Date()) {
  let a = (day.getFullYear() * 372 + day.getMonth() * 31 + day.getDate()) | 0;
  const rnd = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const groups = WISDOM_KINDS.map(k => items.filter(x => x.kind === k.id)).filter(g => g.length);
  for (const g of groups) for (let i = g.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [g[i], g[j]] = [g[j], g[i]]; }
  // spread each kind evenly over the whole list
  return groups.flatMap((g, k) => g.map((x, i) => [(i + .5 + k * .01) / g.length, x])).sort((p, q) => p[0] - q[0]).map(p => p[1]);
}

/** What is written on the card, in the visitor's language. Quran and hadith stay in Arabic, with their meaning. */
export function cardText(x, lang) {
  const t = (s, v) => translate(lang, s, v), ar = lang === 'ar';
  const cat = t((WISDOM_KINDS.find(k => k.id === x.kind) || WISDOM_KINDS[3]).one + '|wisdom');
  const ref = refLabel(x.ref, lang), by = (lang === 'ur' ? MEANING_BY[4] : MEANING_BY[LANGS.indexOf(lang)]) || MEANING_BY[0];
  const meaning = own(x.more, lang);
  const text = pick(x.text, lang), arabic = (x.text || [])[0] || '';
  const out = { id: x.id, kind: x.kind, cat, big: x.big ? num(x.big, lang) : '', arabic: '', text: '', gloss: '', src: '', backTitle: '', backAyah: '', back: '', backSrc: '' };
  if (x.kind === 'ayah') {
    return { ...out, arabic, quran: true, src: ref, backTitle: t('معنى الآية|wisdom'), back: meaning || pick(x.more, lang), backSrc: by };
  }
  if (x.kind === 'hadith') {
    return { ...out, arabic, gloss: ar ? '' : own(x.gloss, lang), src: pick(x.src, lang), backTitle: t('من رواه|wisdom'), back: pick(x.more, lang), backSrc: pick(x.src, lang) };
  }
  if (x.kind === 'lesson') {
    return { ...out, text, src: pick(x.src, lang), backTitle: t('القصة باختصار|wisdom'), back: pick(x.more, lang), backSrc: pick(x.src, lang) };
  }
  return {
    ...out, text, src: pick(x.src, lang) || ref, backTitle: x.ayah ? t('من القرآن الكريم|wisdom') : t('تفصيل المعلومة|wisdom'),
    backAyah: x.ayah || '', back: x.ayah ? (ar ? '' : meaning) : pick(x.more, lang) || ref, backSrc: x.ayah ? ref : '',
  };
}

// ── kept cards (this device) ──
const KEY = 'nq_wisdom_saved';
export function savedWisdom() { try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a.filter(x => typeof x === 'string') : []; } catch { return []; } }
export function toggleSaved(id) {
  const a = savedWisdom(), next = a.includes(id) ? a.filter(x => x !== id) : [id, ...a].slice(0, 300);
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
  return next;
}
