// Text normalisation for the recitation check («سمّع لنفسك»).
//
// The Mushaf text (Uthmani script, from alquran.cloud or the King Fahd complex edition) and the
// text heard from the reciter (plain Arabic spelling) are brought to one bare form: no tashkeel or
// Quranic marks, one alef, ya for alef maqsura, ha for ta marbuta, and no hamza on the line.
// Uthmani spellings that differ from the plain spelling are mapped where it matters for matching:
// the dagger alef is a real alef (ٱلرَّحۡمَٰنِ → الرحمان, يَٰٓأَيُّهَا → ياايها), and «وٰ» reads as an
// alef (ٱلصَّلَوٰةَ → الصلاه). Small differences that remain are absorbed by the alignment, which
// compares letters, not whole words.

// tashkeel and Quranic marks: U+064B–U+065F, U+06D6–U+06ED (pause signs, small waw/ya, …),
// U+08D3–U+08FF (open tanween of the King Fahd text), tatweel U+0640
const MARKS_RE = /[\u064B-\u065F\u06D6-\u06ED\u08D3-\u08FF\u0640]/g;

export function normRecite(text) {
  if (!text) return '';
  return String(text)
    .normalize('NFC')
    // marks written between a letter and its dagger alef (مَٰ) out of the way first
    .replace(/[\u064B-\u065F\u06D6-\u06ED\u08D3-\u08FF\u0640]+(?=\u0670)/g, '')
    // dagger alef: silent after alef / alef maqsura, an alef after waw (الصلوٰة), else a plain alef
    .replace(/([اى])\u0670/g, '$1')
    .replace(/و\u0670/g, 'ا')
    .replace(/\u0670/g, 'ا')
    .replace(MARKS_RE, '')
    .replace(/[ٱأإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ء/g, '')
    // anything that is not an Arabic letter becomes a word break
    .replace(/[^\u0621-\u064A]+/g, ' ')
    .trim();
}

/** Words of a text in bare form (empty pieces dropped). */
export function normWords(text) {
  const n = normRecite(text);
  return n ? n.split(' ') : [];
}

// Letters a reciter (or the listener) easily confuses: a swap between them counts half.
const NEAR = ['سصث', 'زذظ', 'ضظد', 'تط', 'قك', 'هح', 'اع', 'يا'];
const NEAR_SET = new Set();
for (const g of NEAR) for (const a of g) for (const b of g) if (a !== b) NEAR_SET.add(a + b);

/** Cost of reading letter b where letter a was expected: 0 same, 0.5 near, 1 different. */
export function letterCost(a, b) {
  if (a === b) return 0;
  return NEAR_SET.has(a + b) ? 0.5 : 1;
}

// the basmala as alquran.cloud and the King Fahd text spell it, and in plain spelling
const BASMALA = new Set(['بسم الله الرحمن الرحيم', 'بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ', 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ']
  .map((t) => normRecite(t).replace(/ /g, '')));
const ISTIADHA = normRecite('أعوذ بالله من الشيطان الرجيم').split(' ');

/**
 * alquran.cloud puts the basmala at the start of ayah 1 of every surah but al-Fatiha and
 * at-Tawbah. Returns the ayah text without it (unchanged when it is not there).
 */
export function stripBasmala(text, surah, ayah) {
  if (ayah !== 1 || surah === 1 || surah === 9) return text;
  const words = String(text || '').trim().split(/\s+/);
  if (words.length > 4 && BASMALA.has(normRecite(words.slice(0, 4).join(' ')).replace(/ /g, ''))) {
    return words.slice(4).join(' ');
  }
  return text;
}

/** Recognised words with a leading «أعوذ بالله من الشيطان الرجيم» removed (the reciter's opening). */
export function dropIstiadha(words) {
  if (words.length < 4) return words;
  // allow the heard opening to differ a little: 4 of its 5 words in the first 6
  const head = words.slice(0, 6);
  let hit = 0, last = -1;
  for (const w of ISTIADHA) {
    const k = head.indexOf(w, last + 1);
    if (k >= 0) { hit++; last = k; }
  }
  return hit >= 4 ? words.slice(last + 1) : words;
}
