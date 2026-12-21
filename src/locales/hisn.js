// «حصن المسلم» كاملاً on the adhkar page (src/adhkar/hisn.js, src/pages/AdhkarPage.jsx) and its
// dashboard tab. Chapter titles come with the data (src/data/hisn.json). Each row: [ar, en, tr, fr, ur, id].
const ROWS = [
  ['حصن المسلم كاملاً', 'Fortress of the Muslim (complete)', 'Müslüman’ın Kalesi (tamamı)', 'La citadelle du musulman (complète)', 'حصن المسلم (مکمل)', 'Hisnul Muslim (lengkap)'],
  ['أبواب حصن المسلم', 'Chapters of the Fortress of the Muslim', 'Müslüman’ın Kalesi bölümleri', 'Chapitres de la citadelle du musulman', 'حصن المسلم کے ابواب', 'Bab-bab Hisnul Muslim'],
  ['{c} باباً و{n} ذكراً من الكتاب والسنّة', '{c} chapters and {n} adhkar from the Quran and Sunnah', '{c} bölüm, Kur’an ve Sünnet’ten {n} zikir', '{c} chapitres et {n} invocations du Coran et de la Sunna', '{c} ابواب اور قرآن و سنت سے {n} اذکار', '{c} bab dan {n} zikir dari Al-Quran dan Sunnah'],
  ['من كتاب «حصن المسلم» للشيخ سعيد بن علي بن وهف القحطاني رحمه الله.', 'From “Fortress of the Muslim” by Sheikh Sa’id ibn Ali ibn Wahf al-Qahtani, may Allah have mercy on him.', 'Şeyh Saîd b. Ali b. Vehf el-Kahtânî’nin (rahimehullah) “Müslüman’ın Kalesi” kitabından.', 'Tiré de « La citadelle du musulman » du cheikh Sa‘îd ibn ‘Alî ibn Wahf al-Qahtânî, qu’Allah lui fasse miséricorde.', 'شیخ سعید بن علی بن وہف القحطانی رحمہ اللہ کی کتاب «حصن المسلم» سے۔', 'Dari kitab “Hisnul Muslim” karya Syekh Sa‘id bin Ali bin Wahf Al-Qahthani rahimahullah.'],
  ['أذكار الصباح والمساء والنوم والصلاة، وأدعية من القرآن والسنّة، وكتاب «حصن المسلم» كاملاً، مع عدّاد يحفظ تقدّمك لليوم.',
    'Morning, evening, sleep and prayer adhkar, supplications from the Quran and Sunnah, and the complete “Fortress of the Muslim”, with a counter that keeps today’s progress.',
    'Sabah, akşam, uyku ve namaz zikirleri, Kur’an ve Sünnet’ten dualar ve “Müslüman’ın Kalesi”nin tamamı; bugünkü ilerlemeni tutan bir sayaçla.',
    'Les adhkar du matin, du soir, du coucher et de la prière, des invocations du Coran et de la Sunna, et « La citadelle du musulman » complète, avec un compteur qui garde votre progression du jour.',
    'صبح، شام، نیند اور نماز کے اذکار، قرآن و سنت کی دعائیں اور مکمل «حصن المسلم»، آج کی پیش رفت محفوظ رکھنے والے کاؤنٹر کے ساتھ۔',
    'Zikir pagi, petang, tidur dan salat, doa dari Al-Quran dan Sunnah, serta “Hisnul Muslim” lengkap, dengan penghitung yang menyimpan kemajuan hari ini.'],
  // sections of the index
  ['الاستيقاظ واللباس والبيت', 'Waking, dressing and the home', 'Uyanma, giyinme ve ev', 'Le réveil, l’habillement et la maison', 'بیداری، لباس اور گھر', 'Bangun tidur, pakaian dan rumah'],
  ['المسجد والأذان والصلاة', 'The mosque, the adhan and prayer', 'Cami, ezan ve namaz', 'La mosquée, l’appel et la prière', 'مسجد، اذان اور نماز', 'Masjid, azan dan salat'],
  ['الصباح والمساء والنوم', 'Morning, evening and sleep', 'Sabah, akşam ve uyku', 'Le matin, le soir et le sommeil', 'صبح، شام اور نیند', 'Pagi, petang dan tidur'],
  ['الهم والكرب والشدائد', 'Worry, distress and hardship', 'Sıkıntı, keder ve zorluklar', 'L’inquiétude, l’angoisse et l’épreuve', 'غم، پریشانی اور مشکلات', 'Gelisah, kesusahan dan kesulitan'],
  ['الأولاد والمرض والعزاء', 'Children, illness and condolence', 'Çocuklar, hastalık ve taziye', 'Les enfants, la maladie et les condoléances', 'اولاد، بیماری اور تعزیت', 'Anak, sakit dan takziah'],
  ['الريح والمطر والهلال', 'Wind, rain and the new moon', 'Rüzgâr, yağmur ve hilal', 'Le vent, la pluie et le croissant', 'ہوا، بارش اور نیا چاند', 'Angin, hujan dan hilal'],
  ['الطعام والصيام', 'Food and fasting', 'Yemek ve oruç', 'La nourriture et le jeûne', 'کھانا اور روزہ', 'Makan dan puasa'],
  ['المجالس والمعاملات والآداب', 'Gatherings, dealings and manners', 'Meclisler, ilişkiler ve edep', 'Les assemblées, les relations et les bonnes manières', 'مجالس، معاملات اور آداب', 'Majelis, muamalah dan adab'],
  ['السفر', 'Travel', 'Yolculuk', 'Le voyage', 'سفر', 'Perjalanan'],
  ['الحج والعمرة', 'Hajj and Umrah', 'Hac ve umre', 'Le Hajj et la Omra', 'حج اور عمرہ', 'Haji dan umrah'],
  ['فضل الذكر والاستغفار', 'The virtue of dhikr and seeking forgiveness', 'Zikrin ve istiğfarın fazileti', 'Le mérite du rappel et de la demande de pardon', 'ذکر اور استغفار کی فضیلت', 'Keutamaan zikir dan istigfar'],
  ['أبواب مضافة', 'Added chapters', 'Eklenen bölümler', 'Chapitres ajoutés', 'شامل کیے گئے ابواب', 'Bab tambahan'],
];

const LANGS = ['en', 'tr', 'fr', 'ur', 'id'];
const out = { en: {}, tr: {}, fr: {}, ur: {}, id: {} };
for (const row of ROWS) LANGS.forEach((l, i) => { if (row[i + 1]) out[l][row[0]] = row[i + 1]; });
export default out;
