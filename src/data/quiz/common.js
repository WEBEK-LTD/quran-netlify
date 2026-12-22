// ─── Quiz banks: shared building blocks ─────────────────────────────────────
// للمراجعة: these banks were prepared for the site and must be reviewed by a qualified
// person (a sheikh or a specialist in the Islamic sciences) before they are published.
// Reviewed questions are marked in the admin dashboard («المسابقات» tab); the bundled
// copy carries reviewed:false.
//
// Every text is a tuple in this language order: [ar, en, tr, fr, ur, id].
// A question (the shape the admin dashboard edits too):
//   { id, cat, level, type: 'mc' | 'tf' | 'pick', q: [6], o: [options], a: index, x: [6], src }
//   options: [6] free text · {n} a number · {s} a surah name · {p} a prophet's name · {c} a companion's name · {tf} true/false
//   src: { k: 'q', s, a, b?, v }  Quran surah:ayah (to ayah b); v = words the ayah must contain
//                                  (scripts/test-quiz.mjs checks them against the Mushaf text)
//        { k: 'h', book, n, v? }  hadith: collection + number (Bukhari / Muslim), v = words of the hadith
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
// v (optional, required in new questions): a few words of the hadith as it reads in the collection
// under that number; scripts/test-quiz.mjs checks them against scripts/seo-data/quiz-hadith.json.
export const H = (book, n, v) => (v ? { k: 'h', book, n, v } : { k: 'h', book, n });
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

// Companions and other people of the Prophet's life, used as options ({c: key}).
export const COMPANIONS = {
  abubakr: ['أبو بكر الصديق', 'Abu Bakr al-Siddiq', 'Hz. Ebû Bekir', 'Abou Bakr as-Siddiq', 'ابوبکر صدیق', 'Abu Bakar ash-Shiddiq'],
  umar: ['عمر بن الخطاب', '‘Umar ibn al-Khattab', 'Hz. Ömer', '‘Omar ibn al-Khattâb', 'عمر بن خطاب', 'Umar bin Khattab'],
  uthman: ['عثمان بن عفان', '‘Uthman ibn ‘Affan', 'Hz. Osman', '‘Othmân ibn ‘Affân', 'عثمان بن عفان', 'Utsman bin Affan'],
  ali: ['علي بن أبي طالب', '‘Ali ibn Abi Talib', 'Hz. Ali', '‘Ali ibn Abi Tâlib', 'علی بن ابی طالب', 'Ali bin Abi Thalib'],
  khadija: ['خديجة بنت خويلد', 'Khadijah bint Khuwaylid', 'Hz. Hatice', 'Khadija bint Khouwaylid', 'خدیجہ بنت خویلد', 'Khadijah binti Khuwailid'],
  aisha: ['عائشة بنت أبي بكر', '‘A’ishah bint Abi Bakr', 'Hz. Âişe', '‘Aïcha bint Abi Bakr', 'عائشہ بنت ابی بکر', 'Aisyah binti Abu Bakar'],
  fatima: ['فاطمة الزهراء', 'Fatimah al-Zahra’', 'Hz. Fâtıma', 'Fâtima az-Zahrâ’', 'فاطمہ زہرا', 'Fatimah az-Zahra'],
  bilal: ['بلال بن رباح', 'Bilal ibn Rabah', 'Bilâl-i Habeşî', 'Bilâl ibn Rabâh', 'بلال بن رباح', 'Bilal bin Rabah'],
  khalid: ['خالد بن الوليد', 'Khalid ibn al-Walid', 'Hâlid bin Velîd', 'Khâlid ibn al-Walîd', 'خالد بن ولید', 'Khalid bin Walid'],
  hamza: ['حمزة بن عبد المطلب', 'Hamzah ibn ‘Abd al-Muttalib', 'Hz. Hamza', 'Hamza ibn ‘Abd al-Muttalib', 'حمزہ بن عبدالمطلب', 'Hamzah bin Abdul Muthalib'],
  saad: ['سعد بن أبي وقاص', 'Sa‘d ibn Abi Waqqas', 'Sa‘d bin Ebû Vakkâs', 'Sa‘d ibn Abi Waqqâs', 'سعد بن ابی وقاص', 'Sa’ad bin Abi Waqqash'],
  abuubayda: ['أبو عبيدة بن الجراح', 'Abu ‘Ubaydah ibn al-Jarrah', 'Ebû Ubeyde bin Cerrâh', 'Abou ‘Oubayda ibn al-Jarrâh', 'ابوعبیدہ بن جراح', 'Abu Ubaidah bin Jarrah'],
  zubayr: ['الزبير بن العوام', 'al-Zubayr ibn al-‘Awwam', 'Zübeyr bin Avvâm', 'az-Zoubayr ibn al-‘Awwâm', 'زبیر بن عوام', 'Zubair bin Awwam'],
  talha: ['طلحة بن عبيد الله', 'Talhah ibn ‘Ubaydillah', 'Talha bin Ubeydullah', 'Talha ibn ‘Oubaydillah', 'طلحہ بن عبیداللہ', 'Thalhah bin Ubaidillah'],
  abdurrahman: ['عبد الرحمن بن عوف', '‘Abd al-Rahman ibn ‘Awf', 'Abdurrahman bin Avf', '‘Abd ar-Rahmân ibn ‘Awf', 'عبدالرحمن بن عوف', 'Abdurrahman bin Auf'],
  zaydthabit: ['زيد بن ثابت', 'Zayd ibn Thabit', 'Zeyd bin Sâbit', 'Zayd ibn Thâbit', 'زید بن ثابت', 'Zaid bin Tsabit'],
  zaydharitha: ['زيد بن حارثة', 'Zayd ibn Harithah', 'Zeyd bin Hârise', 'Zayd ibn Hâritha', 'زید بن حارثہ', 'Zaid bin Haritsah'],
  muadh: ['معاذ بن جبل', 'Mu‘adh ibn Jabal', 'Muâz bin Cebel', 'Mou‘âdh ibn Jabal', 'معاذ بن جبل', 'Mu’adz bin Jabal'],
  ubayy: ['أبي بن كعب', 'Ubayy ibn Ka‘b', 'Übey bin Kâ‘b', 'Oubayy ibn Ka‘b', 'ابی بن کعب', 'Ubay bin Ka’ab'],
  ibnmasud: ['عبد الله بن مسعود', '‘Abdullah ibn Mas‘ud', 'Abdullah bin Mes‘ûd', '‘Abdallah ibn Mas‘oud', 'عبداللہ بن مسعود', 'Abdullah bin Mas’ud'],
  ibnabbas: ['عبد الله بن عباس', '‘Abdullah ibn ‘Abbas', 'Abdullah bin Abbâs', '‘Abdallah ibn ‘Abbâs', 'عبداللہ بن عباس', 'Abdullah bin Abbas'],
  ibnumar: ['عبد الله بن عمر', '‘Abdullah ibn ‘Umar', 'Abdullah bin Ömer', '‘Abdallah ibn ‘Omar', 'عبداللہ بن عمر', 'Abdullah bin Umar'],
  abuhurayra: ['أبو هريرة', 'Abu Hurayrah', 'Ebû Hüreyre', 'Abou Hourayra', 'ابوہریرہ', 'Abu Hurairah'],
  anas: ['أنس بن مالك', 'Anas ibn Malik', 'Enes bin Mâlik', 'Anas ibn Mâlik', 'انس بن مالک', 'Anas bin Malik'],
  salman: ['سلمان الفارسي', 'Salman al-Farisi', 'Selmân-ı Fârisî', 'Salmân al-Fârisi', 'سلمان فارسی', 'Salman al-Farisi'],
  musab: ['مصعب بن عمير', 'Mus‘ab ibn ‘Umayr', 'Mus‘ab bin Umeyr', 'Mous‘ab ibn ‘Oumayr', 'مصعب بن عمیر', 'Mush’ab bin Umair'],
  sumayya: ['سمية بنت خياط', 'Sumayyah bint Khayyat', 'Sümeyye bint Hayyât', 'Soumayya bint Khayyât', 'سمیہ بنت خیاط', 'Sumayyah binti Khayyath'],
  ammar: ['عمار بن ياسر', '‘Ammar ibn Yasir', 'Ammâr bin Yâsir', '‘Ammâr ibn Yâsir', 'عمار بن یاسر', 'Ammar bin Yasir'],
  abudharr: ['أبو ذر الغفاري', 'Abu Dharr al-Ghifari', 'Ebû Zer el-Gıfârî', 'Abou Dharr al-Ghifâri', 'ابوذر غفاری', 'Abu Dzar al-Ghifari'],
  usama: ['أسامة بن زيد', 'Usamah ibn Zayd', 'Üsâme bin Zeyd', 'Oussâma ibn Zayd', 'اسامہ بن زید', 'Usamah bin Zaid'],
  hassan: ['حسان بن ثابت', 'Hassan ibn Thabit', 'Hassân bin Sâbit', 'Hassân ibn Thâbit', 'حسان بن ثابت', 'Hassan bin Tsabit'],
  abuayyub: ['أبو أيوب الأنصاري', 'Abu Ayyub al-Ansari', 'Ebû Eyyûb el-Ensârî', 'Abou Ayyoub al-Ansâri', 'ابوایوب انصاری', 'Abu Ayyub al-Anshari'],
  saadmuadh: ['سعد بن معاذ', 'Sa‘d ibn Mu‘adh', 'Sa‘d bin Muâz', 'Sa‘d ibn Mou‘âdh', 'سعد بن معاذ', 'Sa’ad bin Mu’adz'],
  amr: ['عمرو بن العاص', '‘Amr ibn al-‘As', 'Amr bin Âs', '‘Amr ibn al-‘Âs', 'عمرو بن العاص', 'Amr bin Ash'],
  muawiya: ['معاوية بن أبي سفيان', 'Mu‘awiyah ibn Abi Sufyan', 'Muâviye bin Ebû Süfyân', 'Mou‘âwiya ibn Abi Soufyân', 'معاویہ بن ابی سفیان', 'Mu’awiyah bin Abi Sufyan'],
  abutalib: ['أبو طالب', 'Abu Talib', 'Ebû Tâlib', 'Abou Tâlib', 'ابوطالب', 'Abu Thalib'],
  abdulmuttalib: ['عبد المطلب', '‘Abd al-Muttalib', 'Abdülmuttalib', '‘Abd al-Muttalib', 'عبدالمطلب', 'Abdul Muthalib'],
  halima: ['حليمة السعدية', 'Halimah al-Sa‘diyyah', 'Halîme es-Sa‘diyye', 'Halîma as-Sa‘diyya', 'حلیمہ سعدیہ', 'Halimah as-Sa’diyah'],
  amina: ['آمنة بنت وهب', 'Aminah bint Wahb', 'Âmine bint Vehb', 'Âmina bint Wahb', 'آمنہ بنت وہب', 'Aminah binti Wahab'],
  waraqa: ['ورقة بن نوفل', 'Waraqah ibn Nawfal', 'Varaka bin Nevfel', 'Waraqa ibn Nawfal', 'ورقہ بن نوفل', 'Waraqah bin Naufal'],
  hafsa: ['حفصة بنت عمر', 'Hafsah bint ‘Umar', 'Hz. Hafsa', 'Hafsa bint ‘Omar', 'حفصہ بنت عمر', 'Hafshah binti Umar'],
  asma: ['أسماء بنت أبي بكر', 'Asma’ bint Abi Bakr', 'Esmâ bint Ebû Bekir', 'Asmâ’ bint Abi Bakr', 'اسماء بنت ابی بکر', 'Asma binti Abu Bakar'],
  abujahl: ['أبو جهل', 'Abu Jahl', 'Ebû Cehil', 'Abou Jahl', 'ابوجہل', 'Abu Jahal'],
  abulahab: ['أبو لهب', 'Abu Lahab', 'Ebû Leheb', 'Abou Lahab', 'ابولہب', 'Abu Lahab'],
};
export const C = c => ({ c });
