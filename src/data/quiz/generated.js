// ─── Adults bank: questions built from the Mushaf's own data ─────────────────
// Ayah counts, the order of surahs and Makki/Madani are read from SURAHS_META
// (src/data.js), and scripts/test-quiz.mjs checks each answer against the Mushaf text
// and scripts/seo-data/surah-facts.json. Makki/Madani is asked only for surahs whose
// classification is not disputed.
// للمراجعة: see common.js.
import { SURAHS_META } from '../../data.js';

const COUNT = [2, 3, 12, 18, 19, 36, 55, 56, 67, 97, 112, 114];
const ORDER = [12, 18, 19, 36, 67, 96];
const UNDISPUTED = [6, 12, 18, 19, 20, 36, 67, 71, 2, 3, 24, 33, 48, 49];

const nm = (s, i) => (i === 0 || i === 4 ? SURAHS_META[s - 1][0] : SURAHS_META[s - 1][1]);
const six = f => [0, 1, 2, 3, 4, 5].map(f);

// Three wrong numbers near the right one (stable, distinct, positive).
function near(n) {
  const step = n < 10 ? 1 : n < 40 ? 3 : n < 120 ? 7 : 14;
  const out = [];
  for (const k of [1, -1, 2, -2, 3]) { const v = n + k * step; if (v > 0 && v !== n && !out.includes(v)) out.push(v); if (out.length === 3) break; }
  return out;
}

export function generatedAdults() {
  const out = [];
  for (const s of COUNT) {
    const n = SURAHS_META[s - 1][2];
    out.push({
      id: `a-gen-cnt-${s}`, cat: 'quran', level: n > 100 ? 2 : 1, type: 'mc',
      q: six(i => [
        `كم عدد آيات سورة ${nm(s, i)}؟`, `How many ayahs are in Surah ${nm(s, i)}?`, `${nm(s, i)} Suresi kaç ayettir?`,
        `Combien de versets compte la sourate ${nm(s, i)} ?`, `سورۃ ${nm(s, i)} میں کتنی آیات ہیں؟`, `Berapa jumlah ayat Surah ${nm(s, i)}?`][i]),
      o: [{ n }, ...near(n).map(v => ({ n: v }))], a: 0,
      x: six(i => [
        `سورة ${nm(s, i)} آياتها ${n} في العدّ الكوفي المعتمد في مصحف المدينة.`, `Surah ${nm(s, i)} has ${n} ayahs in the Kufan count used in the Madinah Mushaf.`,
        `${nm(s, i)} Suresi, Medine Mushafı’nda esas alınan Kûfe sayımına göre ${n} ayettir.`, `La sourate ${nm(s, i)} compte ${n} versets selon le décompte koufi du Mushaf de Médine.`,
        `سورۃ ${nm(s, i)} کی آیات مصحفِ مدینہ کے کوفی شمار کے مطابق ${n} ہیں۔`, `Surah ${nm(s, i)} berjumlah ${n} ayat menurut hitungan Kufah dalam Mushaf Madinah.`][i]),
      src: { k: 'q', s, a: 1, gen: 'count' },
    });
  }
  for (const s of ORDER) {
    out.push({
      id: `a-gen-ord-${s}`, cat: 'quran', level: 2, type: 'mc',
      q: six(i => [
        `ما ترتيب سورة ${nm(s, i)} في المصحف؟`, `What is the position of Surah ${nm(s, i)} in the Mushaf?`, `${nm(s, i)} Suresi Mushaf’ta kaçıncı suredir?`,
        `Quel est le rang de la sourate ${nm(s, i)} dans le Mushaf ?`, `مصحف میں سورۃ ${nm(s, i)} کا نمبر کیا ہے؟`, `Surah ${nm(s, i)} berada di urutan ke berapa dalam mushaf?`][i]),
      o: [{ n: s }, ...near(s).map(v => ({ n: v }))], a: 0,
      x: six(i => [
        `سورة ${nm(s, i)} هي السورة رقم ${s} في ترتيب المصحف.`, `Surah ${nm(s, i)} is surah number ${s} in the order of the Mushaf.`,
        `${nm(s, i)} Suresi, Mushaf sıralamasında ${s}. suredir.`, `La sourate ${nm(s, i)} est la ${s}e sourate dans l’ordre du Mushaf.`,
        `سورۃ ${nm(s, i)} مصحف کی ترتیب میں ${s} نمبر پر ہے۔`, `Surah ${nm(s, i)} adalah surah ke-${s} dalam susunan mushaf.`][i]),
      src: { k: 'q', s, a: 1, gen: 'order' },
    });
  }
  const MAKKI = ['مكية', 'Meccan', 'Mekkî', 'Mecquoise', 'مکی', 'Makkiyah'];
  const MADANI = ['مدنية', 'Medinan', 'Medenî', 'Médinoise', 'مدنی', 'Madaniyah'];
  for (const s of UNDISPUTED) {
    const makki = SURAHS_META[s - 1][3] === 'مكية';
    const right = makki ? MAKKI : MADANI;
    out.push({
      id: `a-gen-type-${s}`, cat: 'quran', level: 2, type: 'mc',
      q: six(i => [
        `هل سورة ${nm(s, i)} مكية أم مدنية؟`, `Is Surah ${nm(s, i)} Meccan or Medinan?`, `${nm(s, i)} Suresi Mekkî mi Medenî mi?`,
        `La sourate ${nm(s, i)} est-elle mecquoise ou médinoise ?`, `سورۃ ${nm(s, i)} مکی ہے یا مدنی؟`, `Apakah Surah ${nm(s, i)} Makkiyah atau Madaniyah?`][i]),
      o: [right, makki ? MADANI : MAKKI], a: 0,
      x: six(i => [
        `سورة ${nm(s, i)} ${makki ? 'نزلت بمكة قبل الهجرة' : 'نزلت بالمدينة بعد الهجرة'}.`,
        `Surah ${nm(s, i)} was revealed ${makki ? 'in Makkah, before the Hijrah' : 'in Madinah, after the Hijrah'}.`,
        `${nm(s, i)} Suresi ${makki ? 'hicretten önce Mekke’de' : 'hicretten sonra Medine’de'} inmiştir.`,
        `La sourate ${nm(s, i)} a été révélée ${makki ? 'à La Mecque, avant l’Hégire' : 'à Médine, après l’Hégire'}.`,
        `سورۃ ${nm(s, i)} ${makki ? 'ہجرت سے پہلے مکہ میں' : 'ہجرت کے بعد مدینہ میں'} نازل ہوئی۔`,
        `Surah ${nm(s, i)} turun ${makki ? 'di Makkah sebelum hijrah' : 'di Madinah setelah hijrah'}.`][i]),
      src: { k: 'q', s, a: 1, gen: 'type' },
    });
  }
  return out;
}
