// Display names of the collections (Arabic source strings; translated in src/locales/hadith.js).
//   name     the book's title
//   by       who reported it, for «رواه {by} برقم {n}» (null: the title is used instead)
//   author   the compiler
//   grading  'sahihayn' (صحيح by the book) | 'graded' (scholars' grades in the data) | 'none'
export const BOOKS = {
  bukhari:  { name: 'صحيح البخاري', by: 'البخاري', author: 'الإمام محمد بن إسماعيل البخاري', grading: 'sahihayn' },
  muslim:   { name: 'صحيح مسلم', by: 'مسلم|book', author: 'الإمام مسلم بن الحجاج النيسابوري', grading: 'sahihayn' },
  nawawi:   { name: 'الأربعون النووية', by: null, author: 'الإمام يحيى بن شرف النووي', grading: 'none' },
  qudsi:    { name: 'الأحاديث القدسية', by: null, author: 'أربعون حديثًا قدسيًا', grading: 'none' },
  abudawud: { name: 'سنن أبي داود', by: 'أبو داود', author: 'الإمام أبو داود السجستاني', grading: 'graded' },
  tirmidhi: { name: 'سنن الترمذي', by: 'الترمذي', author: 'الإمام أبو عيسى الترمذي', grading: 'graded' },
  nasai:    { name: 'سنن النسائي', by: 'النسائي', author: 'الإمام أحمد بن شعيب النسائي', grading: 'graded' },
  ibnmajah: { name: 'سنن ابن ماجه', by: 'ابن ماجه', author: 'الإمام محمد بن يزيد ابن ماجه', grading: 'graded' },
};

// Translation edition languages, by their own names (for the «translation in English» note).
export const EDITION_LABEL = { eng: 'English', tur: 'Türkçe', fra: 'Français', urd: 'اردو', ind: 'Bahasa Indonesia' };

// Website address for shared links (inside the app, window.location is capacitor://…).
export const SITE = 'https://nuralquran.net';
