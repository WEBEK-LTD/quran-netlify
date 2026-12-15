// ─── Quiz banks: shared building blocks ─────────────────────────────────────
// للمراجعة: these banks were prepared for the site and must be reviewed by a qualified
// person (a sheikh or a specialist in the Islamic sciences) before they are published.
// Reviewed questions are marked in the admin dashboard («المسابقات» tab); the bundled
// copy carries reviewed:false.
//
// Every text is a tuple in this language order: [ar, en, tr, fr, ur, id].
// A question (the shape the admin dashboard edits too):
//   { id, cat, level, type: 'mc' | 'tf' | 'pick', q: [6], o: [options], a: index, x: [6], src }
//   options: [6] free text · {n} a number · {s} a surah name · {p} a prophet's name · {tf} true/false
//   src: { k: 'q', s, a, b?, v }  Quran surah:ayah (to ayah b); v = words the ayah must contain
//                                  (scripts/test-quiz.mjs checks them against the Mushaf text)
//        { k: 'h', book, n }      hadith: collection + number (Bukhari / Muslim first)
//        { k: 'r', ref }          a well-known reference (REFS below), or { k: 'r', t: [6] }
// Quotes of the Quran are written between ﴿ ﴾ in Arabic, also inside the other languages,
// and the test checks each one against the referenced ayah(s).

export const LANGS = ['ar', 'en', 'tr', 'fr', 'ur', 'id'];

export const N = n => ({ n });
export const S = s => ({ s });
export const P = p => ({ p });

// Correct option first while authoring: the game shuffles the options for every round.
export function Q(id, cat, level, q, o, x, src) {
  if (o === true || o === false) {
    return { id, cat, level, type: 'tf', q, o: [{ tf: true }, { tf: false }], a: o ? 0 : 1, x, src };
  }
  return { id, cat, level, type: 'mc', q, o, a: 0, x, src };
}
// «اختر الصحيح»: one true statement among the options (the prompt is generic).
export function PICK(id, cat, level, o, x, src) {
  return { id, cat, level, type: 'pick', q: null, o, a: 0, x, src };
}

export const Qr = (s, a, v, b) => (b ? { k: 'q', s, a, b, v } : { k: 'q', s, a, v });
export const H = (book, n) => ({ k: 'h', book, n });
export const R = ref => ({ k: 'r', ref });

// Hadith collections shown in the source line.
export const BOOKS = {
  bukhari: ['صحيح البخاري', 'Sahih al-Bukhari', 'Sahih-i Buhârî', 'Sahih al-Bukhari', 'صحیح بخاری', 'Shahih al-Bukhari'],
  muslim: ['صحيح مسلم', 'Sahih Muslim', 'Sahih-i Müslim', 'Sahih Muslim', 'صحیح مسلم', 'Shahih Muslim'],
};

// Well-known references (books of seerah and history, and agreed facts).
export const REFS = {
  ibnhisham: ['السيرة النبوية لابن هشام', 'Ibn Hisham, al-Sira al-Nabawiyya', 'İbn Hişâm, es-Sîretü’n-Nebeviyye', 'Ibn Hicham, al-Sîra an-Nabawiyya', 'ابن ہشام، السیرۃ النبویہ', 'Ibnu Hisyam, as-Sirah an-Nabawiyah'],
  bidaya: ['البداية والنهاية لابن كثير', 'Ibn Kathir, al-Bidaya wa’l-Nihaya', 'İbn Kesîr, el-Bidâye ve’n-Nihâye', 'Ibn Kathîr, al-Bidâya wa an-Nihâya', 'ابن کثیر، البدایہ والنہایہ', 'Ibnu Katsir, al-Bidayah wan-Nihayah'],
  isaba: ['الإصابة في تمييز الصحابة لابن حجر', 'Ibn Hajar, al-Isaba fi Tamyiz al-Sahaba', 'İbn Hacer, el-İsâbe', 'Ibn Hajar, al-Isâba', 'ابن حجر، الاصابہ فی تمییز الصحابہ', 'Ibnu Hajar, al-Ishabah'],
  tabari: ['تاريخ الطبري', 'Tarikh al-Tabari', 'Taberî Tarihi', 'Histoire d’al-Tabari', 'تاریخِ طبری', 'Tarikh ath-Thabari'],
  mushaf: ['مصحف المدينة النبوية (مجمع الملك فهد)', 'The Madinah Mushaf (King Fahd Complex)', 'Medine Mushafı (Kral Fahd Kompleksi)', 'Le Mushaf de Médine (Complexe du roi Fahd)', 'مصحفِ مدینہ (شاہ فہد کمپلیکس)', 'Mushaf Madinah (Kompleks Raja Fahd)'],
  ijma: ['محل إجماع بين العلماء', 'Agreed upon by the scholars', 'Âlimlerin ittifak ettiği bir husus', 'Point unanimement admis par les savants', 'علما کا اجماعی مسئلہ', 'Disepakati para ulama'],
  history: ['كتب التاريخ الإسلامي المعتمدة', 'Standard works of Islamic history', 'Temel İslam tarihi kaynakları', 'Ouvrages de référence d’histoire islamique', 'اسلامی تاریخ کی معتبر کتابیں', 'Kitab-kitab sejarah Islam yang muktabar'],
  b_dawat: ['صحيح البخاري — كتاب الدعوات', 'Sahih al-Bukhari — Book of Supplications', 'Sahih-i Buhârî — Daavât bölümü', 'Sahih al-Bukhari — Livre des invocations', 'صحیح بخاری — کتاب الدعوات', 'Shahih al-Bukhari — Kitab ad-Da’awat'],
  b_wakala: ['صحيح البخاري — كتاب الوكالة', 'Sahih al-Bukhari — Book of Agency', 'Sahih-i Buhârî — Vekâlet bölümü', 'Sahih al-Bukhari — Livre de la procuration', 'صحیح بخاری — کتاب الوکالہ', 'Shahih al-Bukhari — Kitab al-Wakalah'],
  b_istidhan: ['صحيح البخاري — كتاب الاستئذان', 'Sahih al-Bukhari — Book of Asking Permission', 'Sahih-i Buhârî — İsti’zân bölümü', 'Sahih al-Bukhari — Livre de la demande de permission', 'صحیح بخاری — کتاب الاستئذان', 'Shahih al-Bukhari — Kitab al-Isti’dzan'],
  b_fadail: ['صحيح البخاري — كتاب فضائل أصحاب النبي ﷺ', 'Sahih al-Bukhari — Virtues of the Companions', 'Sahih-i Buhârî — Ashâbın faziletleri', 'Sahih al-Bukhari — Mérites des Compagnons', 'صحیح بخاری — کتاب فضائل اصحاب النبی ﷺ', 'Shahih al-Bukhari — Keutamaan para Sahabat'],
  hadithsci: ['كتب علوم الحديث وتراجم المحدّثين', 'Works on hadith sciences and the biographies of hadith scholars', 'Hadis usûlü ve muhaddis biyografileri', 'Ouvrages de sciences du hadith et biographies des traditionnistes', 'علومِ حدیث اور محدثین کے تذکرے', 'Kitab ilmu hadis dan biografi ahli hadis'],
};

// Prophets' names (options and the matching game).
export const PROPHETS = {
  adam: ['آدم', 'Adam', 'Âdem', 'Adam', 'آدم', 'Adam'],
  idris: ['إدريس', 'Idris', 'İdris', 'Idris', 'ادریس', 'Idris'],
  nuh: ['نوح', 'Nuh (Noah)', 'Nuh', 'Nouh (Noé)', 'نوح', 'Nuh'],
  hud: ['هود', 'Hud', 'Hûd', 'Houd', 'ہود', 'Hud'],
  salih: ['صالح', 'Salih', 'Sâlih', 'Sâlih', 'صالح', 'Saleh'],
  ibrahim: ['إبراهيم', 'Ibrahim (Abraham)', 'İbrahim', 'Ibrahim (Abraham)', 'ابراہیم', 'Ibrahim'],
  lut: ['لوط', 'Lut (Lot)', 'Lût', 'Lout (Loth)', 'لوط', 'Luth'],
  ismail: ['إسماعيل', 'Ismail (Ishmael)', 'İsmail', 'Ismaël', 'اسماعیل', 'Ismail'],
  ishaq: ['إسحاق', 'Ishaq (Isaac)', 'İshak', 'Ishaq (Isaac)', 'اسحاق', 'Ishaq'],
  yaqub: ['يعقوب', 'Yaqub (Jacob)', 'Yakup', 'Ya‘qub (Jacob)', 'یعقوب', 'Ya’qub'],
  yusuf: ['يوسف', 'Yusuf (Joseph)', 'Yusuf', 'Youssouf (Joseph)', 'یوسف', 'Yusuf'],
  ayyub: ['أيوب', 'Ayyub (Job)', 'Eyyûb', 'Ayyoub (Job)', 'ایوب', 'Ayyub'],
  shuayb: ['شعيب', 'Shu‘ayb', 'Şuayb', 'Chou‘ayb', 'شعیب', 'Syu’aib'],
  musa: ['موسى', 'Musa (Moses)', 'Mûsâ', 'Moussa (Moïse)', 'موسیٰ', 'Musa'],
  harun: ['هارون', 'Harun (Aaron)', 'Hârûn', 'Haroun (Aaron)', 'ہارون', 'Harun'],
  dawud: ['داود', 'Dawud (David)', 'Dâvûd', 'Dawoud (David)', 'داؤد', 'Dawud'],
  sulayman: ['سليمان', 'Sulayman (Solomon)', 'Süleyman', 'Soulayman (Salomon)', 'سلیمان', 'Sulaiman'],
  yunus: ['يونس', 'Yunus (Jonah)', 'Yûnus', 'Younous (Jonas)', 'یونس', 'Yunus'],
  zakariyya: ['زكريا', 'Zakariyya (Zechariah)', 'Zekeriyyâ', 'Zakariya (Zacharie)', 'زکریا', 'Zakaria'],
  yahya: ['يحيى', 'Yahya (John)', 'Yahyâ', 'Yahya (Jean)', 'یحییٰ', 'Yahya'],
  isa: ['عيسى', '‘Isa (Jesus)', 'Îsâ', '‘Issa (Jésus)', 'عیسیٰ', 'Isa'],
  muhammad: ['محمد ﷺ', 'Muhammad ﷺ', 'Hz. Muhammed ﷺ', 'Muhammad ﷺ', 'محمد ﷺ', 'Muhammad ﷺ'],
  dhulkifl: ['ذو الكفل', 'Dhul-Kifl', 'Zülkifl', 'Dhoul-Kifl', 'ذوالکفل', 'Dzulkifli'],
};
