// The wisdom cards as 3D plates (ring) and as an image to share.
import { createWisdomRing } from './wisdomRing';
import { drawFace, plateFonts } from './plate';

const q = (text, max = 128) => ({ text, font: 'quran', max, min: 44, lh: 2.05, dir: 'rtl' });

/** cardText() → what plate.js draws. */
export function plateCard(c, lang, dir) {
  const front = [];
  if (c.arabic) front.push(c.quran ? q(c.arabic) : { text: c.arabic, font: 'hadith', max: c.gloss ? 92 : 104, min: 44, lh: 1.75, dir: 'rtl' });
  if (c.gloss) front.push({ text: c.gloss, font: 'ui', max: 58, min: 32, lh: 1.55, soft: true });
  if (c.text) front.push({ text: c.text, font: 'ui', weight: 600, max: c.big ? 72 : 88, min: 40, lh: 1.6 });
  const back = [];
  if (c.backAyah) back.push(q(c.backAyah, 88));
  if (c.back) back.push({ text: c.back, font: 'ui', max: c.backAyah ? 46 : 60, min: 30, lh: 1.72, soft: true });
  return { id: c.id, lang, dir, cat: c.cat, front: { big: c.big, blocks: front, src: c.src }, back: { title: c.backTitle, blocks: back, src: c.backSrc } };
}

export async function openRing(host, o) { await plateFonts(o.lang); return o.cancelled() ? null : createWisdomRing(host, o); }

/** The front of a card as a PNG (an ayah carries its meaning for readers of other languages). */
export async function cardImage(c, lang, dir) {
  await plateFonts(lang);
  const withMeaning = c.quran && lang !== 'ar' ? { ...c, gloss: c.back } : c;
  const [A] = drawFace(plateCard(withMeaning, lang, dir), 0, 1080, 'nuralquran.net');
  return new Promise((ok, no) => A.toBlob(b => (b ? ok(b) : no(new Error('toBlob'))), 'image/png'));
}
