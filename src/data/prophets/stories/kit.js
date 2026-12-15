// Small helpers that keep the story files readable. They only build plain objects:
// the same shape is stored as JSON when a story is edited from the admin dashboard.

/** One text in the six UI languages. */
export const L = (ar, en, tr, fr, ur, id) => ({ ar, en, tr, fr, ur, id });

/** One section of a story: heading + body, in Arabic and English (other languages fall back to English). */
export const S = (arH, enH, arB, enB) => ({ h: { ar: arH, en: enH }, b: { ar: arB, en: enB } });

/** Quran references, written '2:30-39' or '2:255'. */
export const R = (...specs) => specs.map((x) => {
  const [s, range] = x.split(':');
  const [a, b] = range.split('-').map(Number);
  return { s: Number(s), a, b: b || a };
});
