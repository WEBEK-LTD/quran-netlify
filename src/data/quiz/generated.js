// ─── Questions built from the Mushaf's own data (adults and kids) ────────────
// Ayah counts, the order of surahs, Makki/Madani and the juz' a surah begins in are read
// from SURAHS_META / JUZ_DATA (src/data.js), and scripts/test-quiz.mjs checks each answer
// against the Mushaf text and scripts/seo-data/surah-facts.json. Makki/Madani is asked
// only for surahs whose classification is not disputed.
// للمراجعة: see common.js.
import { SURAHS_META, JUZ_DATA } from '../../data.js';

const COUNT = [2, 3, 12, 18, 19, 36, 55, 56, 67, 97, 112, 114,
  13, 5, 6, 7, 8, 9, 10, 17, 20, 24, 25, 26, 33, 48, 49, 59, 62, 71, 73, 78];
const ORDER = [12, 18, 19, 36, 67, 96, 2, 3, 20, 24, 25, 32, 48, 55, 56, 57, 62, 73, 87, 103];
const UNDISPUTED = [6, 12, 18, 19, 20, 36, 67, 71, 2, 3, 24, 33, 48, 49,
  // Makki
  7, 15, 17, 21, 23, 26, 27, 28, 30, 31, 34, 35, 37, 38, 43, 44, 51, 52, 54, 56, 69, 78, 79, 80, 109, 111,
  // Madani
  4, 5, 8, 9, 47, 58, 59, 60, 62, 63, 65, 66, 110];
// «in which juz' does surah X begin?»
const JUZ = [6, 8, 9, 10, 17, 19, 20, 23, 25, 29, 33, 36, 39, 41, 46, 51, 57, 58, 67, 72];
// Kids: short surahs (Juz' 'Amma and Al-Fatiha)
const KIDS_COUNT = [97, 99, 100, 101, 102, 103, 104, 105, 106, 107, 109, 110, 111, 112, 113, 114, 93, 94, 95];
const KIDS_NEXT = [93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 1];

/** The juz' that holds surah s, ayah a (from JUZ_DATA). */
export function juzOf(s, a = 1) {
  let j = 1;
  for (const z of JUZ_DATA) if (z.surah < s || (z.surah === s && z.ayah <= a)) j = z.juz;
  return j;
}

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
  for (const s of JUZ) {
    const j = juzOf(s);
    out.push({
      id: `a-gen-juz-${s}`, cat: 'quran', level: 3, type: 'mc',
      q: six(i => [
        `في أيّ جزء من أجزاء القرآن تبدأ سورة ${nm(s, i)}؟`, `In which juz’ of the Quran does Surah ${nm(s, i)} begin?`, `${nm(s, i)} Suresi Kur’an’ın kaçıncı cüzünde başlar?`,
        `Dans quel juz’ du Coran commence la sourate ${nm(s, i)} ?`, `سورۃ ${nm(s, i)} قرآن کے کس پارے میں شروع ہوتی ہے؟`, `Surah ${nm(s, i)} dimulai di juz ke berapa dalam Al-Qur’an?`][i]),
      o: [{ n: j }, ...nearJuz(j).map(v => ({ n: v }))], a: 0,
      x: six(i => [
        `تبدأ سورة ${nm(s, i)} في الجزء ${j} من المصحف.`, `Surah ${nm(s, i)} begins in juz’ ${j} of the Mushaf.`,
        `${nm(s, i)} Suresi Mushaf’ın ${j}. cüzünde başlar.`, `La sourate ${nm(s, i)} commence dans le juz’ ${j} du Mushaf.`,
        `سورۃ ${nm(s, i)} مصحف کے ${j}ویں پارے میں شروع ہوتی ہے۔`, `Surah ${nm(s, i)} dimulai di juz ke-${j} dalam mushaf.`][i]),
      src: { k: 'q', s, a: 1, gen: 'juz' },
    });
  }
  return out;
}

// Wrong juz' numbers next to the right one (1–30).
function nearJuz(j) {
  const out = [];
  for (const k of [1, -1, 2, -2, 3, -3]) { const v = j + k; if (v >= 1 && v <= 30 && !out.includes(v)) out.push(v); if (out.length === 3) break; }
  return out;
}

/** Kids: ayah counts of short surahs and «which surah comes next». */
export function generatedKids() {
  const out = [];
  for (const s of KIDS_COUNT) {
    const n = SURAHS_META[s - 1][2];
    out.push({
      id: `k-gen-cnt-${s}`, cat: 'quran', level: 2, type: 'mc',
      q: six(i => [
        `كم آية في سورة ${nm(s, i)}؟`, `How many ayahs are in Surah ${nm(s, i)}?`, `${nm(s, i)} Suresi kaç ayettir?`,
        `Combien de versets compte la sourate ${nm(s, i)} ?`, `سورۃ ${nm(s, i)} میں کتنی آیات ہیں؟`, `Berapa ayat Surah ${nm(s, i)}?`][i]),
      o: [{ n }, ...near(n).map(v => ({ n: v }))], a: 0,
      x: six(i => [
        `سورة ${nm(s, i)} ${n} آيات. عُدّها وأنت تقرؤها!`, `Surah ${nm(s, i)} has ${n} ayahs. Count them as you recite it!`,
        `${nm(s, i)} Suresi ${n} ayettir. Okurken say!`, `La sourate ${nm(s, i)} compte ${n} versets. Compte-les en la récitant !`,
        `سورۃ ${nm(s, i)} میں ${n} آیات ہیں۔ پڑھتے ہوئے گنو!`, `Surah ${nm(s, i)} berjumlah ${n} ayat. Hitunglah sambil membacanya!`][i]),
      src: { k: 'q', s, a: 1, gen: 'count' },
    });
  }
  for (const s of KIDS_NEXT) {
    const next = s + 1;
    // wrong options: other surahs close by, never the right one
    const wrong = [s + 2, s - 1, s + 3, s - 2].filter(v => v >= 1 && v <= 114 && v !== next && v !== s && (s !== 1 || v > 77)).slice(0, 3);
    while (wrong.length < 3) wrong.push([112, 113, 114, 110, 109].find(v => v !== next && v !== s && !wrong.includes(v)));
    out.push({
      id: `k-gen-next-${s}`, cat: 'quran', level: 2, type: 'mc',
      q: six(i => [
        `ما السورة التي تأتي بعد سورة ${nm(s, i)} في المصحف؟`, `Which surah comes after Surah ${nm(s, i)} in the Mushaf?`, `Mushaf’ta ${nm(s, i)} Suresi’nden sonra hangi sure gelir?`,
        `Quelle sourate vient après la sourate ${nm(s, i)} dans le Mushaf ?`, `مصحف میں سورۃ ${nm(s, i)} کے بعد کون سی سورت آتی ہے؟`, `Surah apa yang datang setelah Surah ${nm(s, i)} dalam mushaf?`][i]),
      o: [{ s: next }, ...wrong.map(v => ({ s: v }))], a: 0,
      x: six(i => [
        `بعد سورة ${nm(s, i)} (رقم ${s}) تأتي سورة ${nm(next, i)} (رقم ${next}).`, `After Surah ${nm(s, i)} (number ${s}) comes Surah ${nm(next, i)} (number ${next}).`,
        `${nm(s, i)} Suresi’nden (${s}) sonra ${nm(next, i)} Suresi (${next}) gelir.`, `Après la sourate ${nm(s, i)} (n° ${s}) vient la sourate ${nm(next, i)} (n° ${next}).`,
        `سورۃ ${nm(s, i)} (نمبر ${s}) کے بعد سورۃ ${nm(next, i)} (نمبر ${next}) آتی ہے۔`, `Setelah Surah ${nm(s, i)} (nomor ${s}) datang Surah ${nm(next, i)} (nomor ${next}).`][i]),
      src: { k: 'q', s: next, a: 1, gen: 'next', after: s },
    });
  }
  return out;
}
