// ─── The verse-of-the-day list (DailyAyahPage, the home page, the app widgets) ───
// `reason` is the Arabic source string; it is translated at render time via
// src/locales/library.js (tr(daily.reason)).
export const FEATURED_AYAHS = [
  { surah:2, ayah:255, reason:'آية الكرسي — سيدة آيات القرآن' },
  { surah:1, ayah:1,   reason:'فاتحة الكتاب' },
  { surah:2, ayah:286, reason:'لا يكلف الله نفساً إلا وسعها' },
  { surah:3, ayah:173, reason:'حسبنا الله ونعم الوكيل' },
  { surah:9, ayah:51,  reason:'قل لن يصيبنا إلا ما كتب الله' },
  { surah:13,ayah:28,  reason:'ألا بذكر الله تطمئن القلوب' },
  { surah:14,ayah:7,   reason:'لئن شكرتم لأزيدنكم' },
  { surah:2, ayah:152, reason:'فاذكروني أذكركم' },
  { surah:65,ayah:3,   reason:'ومن يتوكل على الله فهو حسبه' },
  { surah:94,ayah:5,   reason:'فإن مع العسر يسراً' },
  { surah:39,ayah:53,  reason:'لا تقنطوا من رحمة الله' },
  { surah:2, ayah:183, reason:'كتب عليكم الصيام' },
  { surah:17,ayah:23,  reason:'وقضى ربك ألا تعبدوا إلا إياه' },
  { surah:3, ayah:190, reason:'إن في خلق السماوات والأرض' },
  { surah:55,ayah:13,  reason:'فبأي آلاء ربكما تكذبان' },
  { surah:36,ayah:82,  reason:'إنما أمره إذا أراد شيئاً أن يقول له كن' },
  { surah:67,ayah:1,   reason:'تبارك الذي بيده الملك' },
  { surah:112,ayah:1,  reason:'قل هو الله أحد' },
  { surah:18,ayah:10,  reason:'ربنا آتنا من لدنك رحمة' },
  { surah:24,ayah:35,  reason:'الله نور السماوات والأرض' },
  { surah:59,ayah:22,  reason:'هو الله الذي لا إله إلا هو' },
  { surah:2, ayah:201, reason:'ربنا آتنا في الدنيا حسنة' },
  { surah:3, ayah:8,   reason:'ربنا لا تزغ قلوبنا' },
  { surah:28,ayah:24,  reason:'رب إني لما أنزلت إليّ من خير فقير' },
  { surah:21,ayah:87,  reason:'دعاء يونس في بطن الحوت' },
  { surah:27,ayah:62,  reason:'أمن يجيب المضطر إذا دعاه' },
  { surah:93,ayah:1,   reason:'والضحى والليل إذا سجى' },
  { surah:89,ayah:27,  reason:'يا أيتها النفس المطمئنة' },
  { surah:4, ayah:36,  reason:'واعبدوا الله ولا تشركوا به شيئاً' },
  { surah:33,ayah:56,  reason:'إن الله وملائكته يصلون على النبي' },
];

// Get consistent daily ayah (changes every day)
export function getDailyIndex(today = new Date()) {
  const dayOfYear = Math.floor((today - new Date(today.getFullYear(), 0, 0)) / 86400000);
  return dayOfYear % FEATURED_AYAHS.length;
}
export function getDailyAyah(date = new Date()) {
  return FEATURED_AYAHS[getDailyIndex(date)];
}
