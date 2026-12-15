// ─── Stories of the prophets — bundled texts ──────────────────────────────────
// للمراجعة (REVIEW REQUIRED): these texts were written from the Quran, Ibn Kathir's tafsir /
// Qasas al-Anbiya and authentic hadith only, avoiding Isra'iliyyat and disputed details, but they
// MUST be reviewed by a qualified scholar before publishing. Corrections are made from the admin
// dashboard (tab «قصص الأنبياء», content kind 'stories'), which overrides these items without an
// app update and records who reviewed each one. The review state is never shown to visitors.
//
// Shape of an item (same JSON the admin editor stores):
//   { id, order, name{ar,en,tr,fr,ur,id}, epithet{…}, place{…}, people{…}, summary{…},
//     sections: [{ h:{ar,en}, b:{ar,en} }],         // full body in Arabic + English; other
//                                                   // languages fall back to English with a note
//     refs: [{ s:surah, a:fromAyah, b:toAyah }],     // links to /reader?surah=S&ayah=A
//     lessons: { ar:[…], en:[…], tr:[…], fr:[…], ur:[…], id:[…] } }
// Chronological order: Adam … Muhammad ﷺ (the 25 prophets named in the Quran).
import part1 from './stories/part1.js';
import part2 from './stories/part2.js';
import part3 from './stories/part3.js';
import part4 from './stories/part4.js';
import part5 from './stories/part5.js';

const STORIES = [...part1, ...part2, ...part3, ...part4, ...part5]
  .map((s) => ({ ...s, reviewed: false }));

export default STORIES;
