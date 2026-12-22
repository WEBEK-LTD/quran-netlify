// The mushaf's tap-to-listen wording, the recitations page (/listen) and the
// tafsir page (/tafsir). Each row: [Arabic source, en, tr, fr, ur, id]. Keys are
// the exact Arabic strings. These rows are read first through quranTr(); anything
// not here falls back to the reader's own wording (core.js), then the shared
// dictionary.
import { getLang } from '../i18n';
import { coreTr, coreTrNow } from './core';

const ROWS = [
  // ── «صفحة كاملة» (the printed Madani pages) and full screen ──
  ['الصفحة {n}', 'Page {n}', 'Sayfa {n}', 'Page {n}', 'صفحہ {n}', 'Halaman {n}'],
  ['الصفحة السابقة', 'Previous page', 'Önceki sayfa', 'Page précédente', 'پچھلا صفحہ', 'Halaman sebelumnya'],
  ['الصفحة التالية', 'Next page', 'Sonraki sayfa', 'Page suivante', 'اگلا صفحہ', 'Halaman berikutnya'],
  ['اذهب إلى الصفحة', 'Go to page', 'Sayfaya git', 'Aller à la page', 'صفحے پر جائیں', 'Buka halaman'],
  ['صفحات المصحف', 'Mushaf pages', 'Mushaf sayfaları', 'Pages du Mushaf', 'مصحف کے صفحات', 'Halaman mushaf'],
  ['جاري تحميل الصفحة', 'Loading the page', 'Sayfa yükleniyor', 'Chargement de la page', 'صفحہ لوڈ ہو رہا ہے', 'Memuat halaman'],
  ['تعذّر تحميل الصفحة. تحقّق من اتصالك بالإنترنت.', 'Could not load the page. Check your internet connection.', 'Sayfa yüklenemedi. İnternet bağlantınızı kontrol edin.', 'Impossible de charger la page. Vérifiez votre connexion Internet.', 'صفحہ لوڈ نہیں ہو سکا۔ اپنا انٹرنیٹ کنکشن چیک کریں۔', 'Halaman tidak dapat dimuat. Periksa koneksi internet Anda.'],
  ['الخروج من ملء الشاشة', 'Exit full screen', 'Tam ekrandan çık', 'Quitter le plein écran', 'پوری اسکرین سے باہر نکلیں', 'Keluar dari layar penuh'],
  ['المصحف كاملاً محفوظ على جهازك، ويُقرأ دون إنترنت.', 'The whole Mushaf is saved on your device and opens without internet.', 'Mushaf’ın tamamı cihazınıza kaydedildi; internetsiz açılır.', 'Le Mushaf entier est enregistré sur votre appareil et s’ouvre sans Internet.', 'پورا مصحف آپ کے آلے پر محفوظ ہے اور انٹرنیٹ کے بغیر کھلتا ہے۔', 'Seluruh mushaf tersimpan di perangkat Anda dan bisa dibuka tanpa internet.'],
  ['جارٍ حفظ الصفحات: {n} من {t}', 'Saving pages: {n} of {t}', 'Sayfalar kaydediliyor: {n} / {t}', 'Enregistrement des pages : {n} sur {t}', 'صفحات محفوظ ہو رہے ہیں: {t} میں سے {n}', 'Menyimpan halaman: {n} dari {t}'],
  ['إيقاف', 'Stop', 'Durdur', 'Arrêter', 'روکیں', 'Hentikan'],
  ['{n} صفحة محفوظة على جهازك.', '{n} pages are saved on your device.', 'Cihazınızda {n} sayfa kayıtlı.', '{n} pages sont enregistrées sur votre appareil.', 'آپ کے آلے پر {n} صفحات محفوظ ہیں۔', '{n} halaman tersimpan di perangkat Anda.'],
  ['احفظ المصحف على جهازي', 'Save the Mushaf on my device', 'Mushaf’ı cihazıma kaydet', 'Enregistrer le Mushaf sur mon appareil', 'مصحف میرے آلے پر محفوظ کریں', 'Simpan mushaf di perangkat saya'],
  ['توقّف الحفظ. تحقّق من اتصالك ثم أعد المحاولة.', 'Saving stopped. Check your connection and try again.', 'Kaydetme durdu. Bağlantınızı kontrol edip tekrar deneyin.', 'L’enregistrement s’est arrêté. Vérifiez votre connexion et réessayez.', 'محفوظ کرنا رک گیا۔ کنکشن چیک کر کے دوبارہ کوشش کریں۔', 'Penyimpanan terhenti. Periksa koneksi lalu coba lagi.'],
  ['خط مصحف المدينة النبوية ونصّه من مجمع الملك فهد لطباعة المصحف الشريف.', 'The Madinah Mushaf script and text are from the King Fahd Glorious Quran Printing Complex.', 'Medine Mushafı’nın hattı ve metni Kral Fahd Kur’an-ı Kerim Basım Kompleksi’ne aittir.', 'L’écriture et le texte du Mushaf de Médine proviennent du Complexe du Roi Fahd pour l’impression du Saint Coran.', 'مدینہ مصحف کا خط اور متن شاہ فہد قرآن کریم پرنٹنگ کمپلیکس کا ہے۔', 'Khat dan teks Mushaf Madinah dari Kompleks Percetakan Al-Quran Raja Fahd.'],
  // ── zooming the printed page ──
  ['حجم الصفحة', 'Page size', 'Sayfa boyutu', 'Taille de la page', 'صفحے کا سائز', 'Ukuran halaman'],
  ['تكبير الصفحة', 'Zoom in', 'Sayfayı büyüt', 'Agrandir la page', 'صفحہ بڑا کریں', 'Perbesar halaman'],
  ['تصغير الصفحة', 'Zoom out', 'Sayfayı küçült', 'Réduire la page', 'صفحہ چھوٹا کریں', 'Perkecil halaman'],
  ['الحجم الأصلي', 'Original size', 'Asıl boyut', 'Taille d’origine', 'اصل سائز', 'Ukuran asli'],
  // ── the other printed mushafs ──
  ['المصحف', 'Mushaf', 'Mushaf', 'Mushaf', 'مصحف', 'Mushaf'],
  ['مصحف المدينة', 'Madinah Mushaf', 'Medine Mushafı', 'Mushaf de Médine', 'مدینہ مصحف', 'Mushaf Madinah'],
  ['المصحف التركي', 'Turkish Mushaf', 'Türkiye Mushafı', 'Mushaf turc', 'ترکی مصحف', 'Mushaf Turki'],
  ['المصحف الهندي الباكستاني (١٣ سطرًا)', 'Indo-Pak Mushaf (13 lines)', 'Hint-Pakistan Mushafı (13 satır)', 'Mushaf indo-pakistanais (13 lignes)', 'انڈو پاک مصحف (13 سطری)', 'Mushaf India-Pakistan (13 baris)'],
  ['أسطر المصحف الهندي الباكستاني ذي الثلاثة عشر سطرًا من مشروع «Open 13-line Mushaf» (برخصة CC BY 4.0) عن مكتبة القرآن الشاملة (QUL)، بخط النستعليق من مجمع الملك فهد لطباعة المصحف الشريف.', 'The lines of the 13-line Indo-Pak Mushaf are from the Open 13-line Mushaf project (CC BY 4.0), based on the Quranic Universal Library (QUL), in the Nastaleeq script of the King Fahd Glorious Quran Printing Complex.', '13 satırlık Hint-Pakistan Mushafı’nın satırları Open 13-line Mushaf projesinden (CC BY 4.0), Quranic Universal Library (QUL) temellidir; nesta‘lîk hattı Kral Fahd Kur’an-ı Kerim Basım Kompleksi’ne aittir.', 'Les lignes du Mushaf indo-pakistanais de 13 lignes proviennent du projet Open 13-line Mushaf (CC BY 4.0), d’après la Quranic Universal Library (QUL), dans l’écriture nastaliq du Complexe du Roi Fahd pour l’impression du Saint Coran.', '13 سطری انڈو پاک مصحف کی سطریں Open 13-line Mushaf منصوبے (CC BY 4.0) سے ہیں، جو Quranic Universal Library (QUL) پر مبنی ہے، اور نستعلیق خط شاہ فہد قرآن کریم پرنٹنگ کمپلیکس کا ہے۔', 'Baris Mushaf India-Pakistan 13 baris dari proyek Open 13-line Mushaf (CC BY 4.0), berdasarkan Quranic Universal Library (QUL), dengan khat Nastaliq dari Kompleks Percetakan Al-Quran Raja Fahd.'],
  ['مصحف ورش', 'Warsh Mushaf', 'Verş Mushafı', 'Mushaf Warsh', 'ورش مصحف', 'Mushaf Warsy'],
  ['مصحف قالون', 'Qalun Mushaf', 'Kālûn Mushafı', 'Mushaf Qalun', 'قالون مصحف', 'Mushaf Qalun'],
  ['رواية حفص عن عاصم', 'Hafs from Asim', 'Hafs an Âsım rivayeti', 'Hafs d’après Asim', 'روایتِ حفص عن عاصم', 'Riwayat Hafs dari Ashim'],
  ['رواية ورش عن نافع', 'Warsh from Nafi', 'Verş an Nâfi rivayeti', 'Warsh d’après Nafi', 'روایتِ ورش عن نافع', 'Riwayat Warsy dari Nafi'],
  ['رواية قالون عن نافع', 'Qalun from Nafi', 'Kālûn an Nâfi rivayeti', 'Qalun d’après Nafi', 'روایتِ قالون عن نافع', 'Riwayat Qalun dari Nafi'],
  ['احفظ صفحات هذا المصحف كلها لتقرأها دون إنترنت (نحو {n} م.ب).', 'Save every page of this Mushaf to read without internet (about {n} MB).', 'İnternetsiz okumak için bu Mushaf’ın tüm sayfalarını kaydedin (yaklaşık {n} MB).', 'Enregistrez toutes les pages de ce Mushaf pour les lire sans Internet (environ {n} Mo).', 'انٹرنیٹ کے بغیر پڑھنے کے لیے اس مصحف کے تمام صفحات محفوظ کریں (تقریباً {n} MB)۔', 'Simpan semua halaman mushaf ini untuk dibaca tanpa internet (sekitar {n} MB).'],
  ['هذا المصحف للقراءة. الاستماع والتفسير وأدوات الآيات على ترقيم رواية حفص، فتجدها في مصحف المدينة والمصحف التركي.', 'This Mushaf is for reading. Listening, tafsir and the ayah tools follow the Hafs numbering, so they are in the Madinah and Turkish Mushafs.', 'Bu Mushaf okumak içindir. Dinleme, tefsir ve ayet araçları Hafs numaralandırmasına göredir; Medine ve Türkiye Mushaflarında bulunur.', 'Ce Mushaf est destiné à la lecture. L’écoute, le tafsir et les outils des versets suivent la numérotation de Hafs : ils sont dans les Mushafs de Médine et turc.', 'یہ مصحف پڑھنے کے لیے ہے۔ سننا، تفسیر اور آیات کے ٹولز روایتِ حفص کی ترقیم پر ہیں، اس لیے وہ مدینہ اور ترکی مصحف میں ملیں گے۔', 'Mushaf ini untuk dibaca. Mendengarkan, tafsir, dan alat ayat mengikuti penomoran riwayat Hafs, jadi tersedia di Mushaf Madinah dan Mushaf Turki.'],
  ['نص المصحف التركي وصفحاته من رئاسة الشؤون الدينية التركية (بيانات مفتوحة برخصة CC BY 4.0)، بخط «شهرزاد الجديد» من SIL.', 'The Turkish Mushaf text and pages are from the Presidency of Religious Affairs of Türkiye (open data, CC BY 4.0), set in Scheherazade New by SIL.', 'Türkiye Mushafı’nın metni ve sayfaları Diyanet İşleri Başkanlığı’na aittir (açık veri, CC BY 4.0); SIL’in Scheherazade New yazı tipiyle.', 'Le texte et les pages du Mushaf turc proviennent de la Présidence des affaires religieuses de Turquie (données ouvertes, CC BY 4.0), en police Scheherazade New de SIL.', 'ترکی مصحف کا متن اور صفحات ترکی کے دیانت (مذہبی امور) سے ہیں (کھلا ڈیٹا، CC BY 4.0)، SIL کے Scheherazade New فونٹ میں۔', 'Teks dan halaman Mushaf Turki dari Kepresidenan Urusan Agama Turki (data terbuka, CC BY 4.0), dengan huruf Scheherazade New dari SIL.'],
  ['نص رواية ورش وخطّها وصفحاتها من مجمع الملك فهد لطباعة المصحف الشريف.', 'The Warsh text, script and pages are from the King Fahd Glorious Quran Printing Complex.', 'Verş rivayetinin metni, hattı ve sayfaları Kral Fahd Kur’an-ı Kerim Basım Kompleksi’ne aittir.', 'Le texte, l’écriture et les pages de Warsh proviennent du Complexe du Roi Fahd pour l’impression du Saint Coran.', 'روایتِ ورش کا متن، خط اور صفحات شاہ فہد قرآن کریم پرنٹنگ کمپلیکس کے ہیں۔', 'Teks, khat, dan halaman riwayat Warsy dari Kompleks Percetakan Al-Quran Raja Fahd.'],
  ['نص رواية قالون وخطّها وصفحاتها من مجمع الملك فهد لطباعة المصحف الشريف.', 'The Qalun text, script and pages are from the King Fahd Glorious Quran Printing Complex.', 'Kālûn rivayetinin metni, hattı ve sayfaları Kral Fahd Kur’an-ı Kerim Basım Kompleksi’ne aittir.', 'Le texte, l’écriture et les pages de Qalun proviennent du Complexe du Roi Fahd pour l’impression du Saint Coran.', 'روایتِ قالون کا متن، خط اور صفحات شاہ فہد قرآن کریم پرنٹنگ کمپلیکس کے ہیں۔', 'Teks, khat, dan halaman riwayat Qalun dari Kompleks Percetakan Al-Quran Raja Fahd.'],
  // ── mushaf: one tap plays ──
  ['اضغط للاستماع من هذه الآية، واضغط مطوّلاً لبقية الأدوات', 'Tap to listen from this ayah; press and hold for more tools', 'Bu ayetten dinlemek için dokunun; diğer araçlar için basılı tutun', 'Touchez pour écouter à partir de ce verset ; appui long pour les autres outils', 'اس آیت سے سننے کے لیے دبائیں، باقی ٹولز کے لیے دیر تک دبائیں', 'Ketuk untuk mendengarkan dari ayat ini; tekan lama untuk alat lainnya'],
  ['المزيد: التفسير، المفضلة، النسخ…', 'More: tafsir, favorites, copy…', 'Daha fazla: tefsir, favoriler, kopyala…', 'Plus : tafsir, favoris, copier…', 'مزید: تفسیر، پسندیدہ، کاپی…', 'Lainnya: tafsir, favorit, salin…'],
  ['في المفضلة', 'In favorites', 'Favorilerde', 'Dans les favoris', 'پسندیدہ میں', 'Di favorit'],

  // ── /listen ──
  ['استمع إلى كتاب الله', 'Listen to the Book of Allah', "Allah'ın Kitabı'nı dinleyin", "Écoutez le Livre d'Allah", 'اللہ کی کتاب سنیں', 'Dengarkan Kitab Allah'],
  ['اختر القارئ، ثم اضغط على السورة لتستمع إليها كاملة. تبقى التلاوة مستمرة وأنت تتنقّل في التطبيق.', 'Choose a reciter, then tap a surah to hear it in full. The recitation keeps playing while you move around the app.', 'Bir kâri seçin, ardından tamamını dinlemek için bir sureye dokunun. Uygulamada gezinirken tilavet devam eder.', "Choisissez un récitateur, puis touchez une sourate pour l'écouter en entier. La récitation continue pendant que vous naviguez dans l'application.", 'قاری منتخب کریں، پھر پوری سورت سننے کے لیے اس پر دبائیں۔ ایپ میں دوسری جگہ جانے پر بھی تلاوت جاری رہتی ہے۔', 'Pilih qari, lalu ketuk surah untuk mendengarkannya sampai selesai. Bacaan tetap berlanjut saat Anda berpindah halaman di aplikasi.'],
  ['استمع إلى سورة {name} كاملة', 'Listen to Surah {name} in full', '{name} Suresi’ni baştan sona dinle', 'Écouter la sourate {name} en entier', 'سورۃ {name} مکمل سنیں', 'Dengarkan Surah {name} lengkap'],
  ['إيقاف سورة {name} مؤقتاً', 'Pause Surah {name}', '{name} Suresi’ni duraklat', 'Mettre en pause la sourate {name}', 'سورۃ {name} روکیں', 'Jeda Surah {name}'],
  ['متابعة سورة {name}', 'Resume Surah {name}', '{name} Suresi’ne devam et', 'Reprendre la sourate {name}', 'سورۃ {name} جاری رکھیں', 'Lanjutkan Surah {name}'],
  ['اقرأ سورة {name} في المصحف', 'Read Surah {name} in the Mushaf', "{name} Suresi’ni Mushaf'ta oku", 'Lire la sourate {name} dans le Mushaf', 'سورۃ {name} مصحف میں پڑھیں', 'Baca Surah {name} di mushaf'],
  ['اقرأها في المصحف', 'Read it in the Mushaf', "Mushaf'ta oku", 'La lire dans le Mushaf', 'مصحف میں پڑھیں', 'Baca di mushaf'],
  ['اقرأ مع التلاوة', 'Read along', 'Tilavetle birlikte oku', 'Lire en écoutant', 'تلاوت کے ساتھ پڑھیں', 'Baca sambil mendengar'],
  ['{n} سورة', '{n} surahs', '{n} sure', '{n} sourates', '{n} سورتیں', '{n} surah'],
  ['ابحث باسم السورة أو رقمها', 'Search by surah name or number', 'Sure adı veya numarasıyla ara', 'Chercher par nom ou numéro de sourate', 'سورت کے نام یا نمبر سے تلاش کریں', 'Cari dengan nama atau nomor surah'],

  // ── /tafsir ──
  ['السورة', 'Surah', 'Sure', 'Sourate', 'سورۃ', 'Surah'],
  ['الآية', 'Ayah', 'Ayet', 'Verset', 'آیت', 'Ayat'],
  ['استمع', 'Listen', 'Dinle', 'Écouter', 'سنیں', 'Dengarkan'],
  ['{name} · {ayah}', '{name} · {ayah}', '{name} · {ayah}', '{name} · {ayah}', '{name} · {ayah}', '{name} · {ayah}'],
  ['تعذّر تحميل التفسير — تحقّق من اتصالك بالإنترنت', 'Could not load the tafsir — check your internet connection', 'Tefsir yüklenemedi — internet bağlantınızı kontrol edin', 'Impossible de charger le tafsir — vérifiez votre connexion Internet', 'تفسیر لوڈ نہیں ہو سکی — انٹرنیٹ کنکشن دیکھیں', 'Tafsir tidak dapat dimuat — periksa koneksi internet Anda'],
  ['لا يوجد تفسير لهذه الآية في هذا المصدر.', 'This source has no tafsir for this ayah.', 'Bu kaynakta bu ayet için tefsir yok.', "Cette source n'a pas de tafsir pour ce verset.", 'اس ماخذ میں اس آیت کی تفسیر موجود نہیں۔', 'Sumber ini tidak memiliki tafsir untuk ayat ini.'],
  ['التنقل بين الآيات', 'Move between ayahs', 'Ayetler arasında gezin', 'Naviguer entre les versets', 'آیات کے درمیان جائیں', 'Berpindah antar ayat'],
];

const LANGS = ['en', 'tr', 'fr', 'ur', 'id'];
const out = { en: {}, tr: {}, fr: {}, ur: {}, id: {} };
for (const [ar, ...t] of ROWS) LANGS.forEach((l, i) => { out[l][ar] = t[i]; });
// Short keys here («الآية», «السورة», «استمع») mean the same everywhere, but this area
// keeps them to itself like tadhkira.js: nothing is added to the shared dictionary.
export default {};

const fill = (s, vars) => (vars ? s.replace(/\{(\w+)\}/g, (all, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : all)) : s);

//   const tr = quranTr(useTr());   in components
//   quranTrNow('…')                in handlers / utilities
export function quranTr(tr) {
  const core = coreTr(tr);
  const f = (ar, vars) => {
    const own = out[tr.lang] && out[tr.lang][ar];
    return own ? fill(own, vars) : core(ar, vars);
  };
  f.lang = tr.lang;
  f.dir = tr.dir;
  return f;
}
export function quranTrNow(ar, vars) {
  const lang = getLang();
  const own = out[lang] && out[lang][ar];
  return own ? fill(own, vars) : coreTrNow(ar, vars);
}
