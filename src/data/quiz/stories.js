// ─── Kids games: «رتّب القصة» and «وصّل» ─────────────────────────────────────
// للمراجعة: a qualified person must review these stories and pairs before they are
// published (see common.js). Every event and pair cites the ayah or reference it
// comes from; scripts/test-quiz.mjs checks the ayah words against the Mushaf.
import { Qr, H, R } from './common.js';

// A story: { id, prophet, title[6], events: [{ t[6], src }] } — events in the right order.
export const STORIES = [
  {
    id: 'st-adam', prophet: 'adam',
    title: ['قصة آدم عليه السلام', 'The story of Adam', 'Hz. Âdem’in kıssası', 'L’histoire d’Adam', 'آدم علیہ السلام کا قصہ', 'Kisah Nabi Adam'],
    events: [
      { t: ['علّم الله آدم الأسماء كلها', 'Allah taught Adam all the names', 'Allah Âdem’e bütün isimleri öğretti', 'Allah apprit à Adam tous les noms', 'اللہ نے آدم کو سب نام سکھائے', 'Allah mengajari Adam semua nama'], src: Qr(2, 31, 'وعلم آدم الأسماء كلها') },
      { t: ['سجدت الملائكة لآدم إلا إبليس', 'The angels bowed to Adam, except Iblis', 'Melekler Âdem’e secde etti, İblis hariç', 'Les anges se prosternèrent devant Adam, sauf Iblis', 'فرشتوں نے آدم کو سجدہ کیا سوائے ابلیس کے', 'Para malaikat sujud kepada Adam kecuali Iblis'], src: Qr(2, 34, 'وإذ قلنا للملائكة اسجدوا لآدم') },
      { t: ['سكن آدم وزوجه الجنة', 'Adam and his wife lived in the Garden', 'Âdem ve eşi cennette yaşadı', 'Adam et son épouse habitèrent le Jardin', 'آدم اور ان کی بیوی جنت میں رہے', 'Adam dan istrinya tinggal di surga'], src: Qr(2, 35, 'اسكن أنت وزوجك الجنة') },
      { t: ['وسوس لهما الشيطان فأكلا من الشجرة', 'Satan tempted them and they ate from the tree', 'Şeytan onları kandırdı, ağaçtan yediler', 'Satan les tenta et ils mangèrent de l’arbre', 'شیطان نے بہکایا اور دونوں نے درخت سے کھایا', 'Setan menggoda mereka lalu keduanya makan dari pohon itu'], src: Qr(2, 36, 'فأزلهما الشيطان عنها') },
      { t: ['تاب آدم فتاب الله عليه', 'Adam repented and Allah forgave him', 'Âdem tövbe etti, Allah tövbesini kabul etti', 'Adam se repentit et Allah lui pardonna', 'آدم نے توبہ کی اور اللہ نے قبول کی', 'Adam bertobat dan Allah menerima tobatnya'], src: Qr(2, 37, 'فتلقى آدم من ربه كلمات') },
    ],
  },
  {
    id: 'st-nuh', prophet: 'nuh',
    title: ['قصة نوح عليه السلام', 'The story of Nuh', 'Hz. Nuh’un kıssası', 'L’histoire de Nouh', 'نوح علیہ السلام کا قصہ', 'Kisah Nabi Nuh'],
    events: [
      { t: ['دعا نوح قومه ليلًا ونهارًا', 'Nuh called his people night and day', 'Nuh kavmini gece gündüz davet etti', 'Nouh appela son peuple nuit et jour', 'نوح نے قوم کو دن رات دعوت دی', 'Nuh menyeru kaumnya siang dan malam'], src: Qr(71, 5, 'قال رب إني دعوت قومي ليلا ونهارا') },
      { t: ['صنع نوح السفينة بأمر الله', 'Nuh built the ark by Allah’s command', 'Nuh Allah’ın emriyle gemiyi yaptı', 'Nouh construisit l’arche sur l’ordre d’Allah', 'نوح نے اللہ کے حکم سے کشتی بنائی', 'Nuh membuat kapal atas perintah Allah'], src: Qr(11, 37, 'واصنع الفلك بأعيننا') },
      { t: ['جاء الطوفان وركب المؤمنون السفينة', 'The flood came and the believers boarded the ark', 'Tufan geldi, inananlar gemiye bindi', 'Le déluge vint et les croyants montèrent dans l’arche', 'طوفان آیا اور مومن کشتی میں سوار ہوئے', 'Banjir datang dan orang beriman naik kapal'], src: Qr(11, 40, 'حتى إذا جاء أمرنا وفار التنور') },
      { t: ['رست السفينة على جبل الجودي', 'The ark came to rest on Mount al-Judi', 'Gemi Cûdî dağına oturdu', 'L’arche s’immobilisa sur le mont al-Joudi', 'کشتی جودی پہاڑ پر ٹھہر گئی', 'Kapal berlabuh di Bukit Judi'], src: Qr(11, 44, 'واستوت على الجودي') },
    ],
  },
  {
    id: 'st-ibrahim', prophet: 'ibrahim',
    title: ['قصة إبراهيم عليه السلام', 'The story of Ibrahim', 'Hz. İbrahim’in kıssası', 'L’histoire d’Ibrahim', 'ابراہیم علیہ السلام کا قصہ', 'Kisah Nabi Ibrahim'],
    events: [
      { t: ['كسر إبراهيم الأصنام إلا كبيرها', 'Ibrahim broke the idols, all but the biggest', 'İbrahim putları kırdı, en büyüğü hariç', 'Ibrahim brisa les idoles, sauf la plus grande', 'ابراہیم نے بت توڑے سوائے بڑے کے', 'Ibrahim menghancurkan berhala kecuali yang terbesar'], src: Qr(21, 58, 'فجعلهم جذاذا إلا كبيرا لهم') },
      { t: ['ألقوه في النار فجعلها الله بردًا وسلامًا', 'They threw him into the fire, and Allah made it cool and safe', 'Onu ateşe attılar, Allah ateşi serin ve esenlik kıldı', 'On le jeta au feu, et Allah le rendit frais et paisible', 'انہیں آگ میں ڈالا تو اللہ نے اسے ٹھنڈی اور سلامتی والی بنا دیا', 'Mereka melemparnya ke api, lalu Allah menjadikannya dingin dan selamat'], src: Qr(21, 69, 'كوني بردا وسلاما على إبراهيم') },
      { t: ['هاجر إبراهيم وقال: إني ذاهب إلى ربي', 'Ibrahim emigrated, saying: “I am going to my Lord”', 'İbrahim “Ben Rabbime gidiyorum” diyerek hicret etti', 'Ibrahim émigra en disant : « Je pars vers mon Seigneur »', 'ابراہیم نے ہجرت کی اور کہا: میں اپنے رب کی طرف جا رہا ہوں', 'Ibrahim berhijrah dan berkata: “Aku pergi menuju Tuhanku”'], src: Qr(37, 99, 'إني ذاهب إلى ربي سيهدين') },
      { t: ['بشّره الله بغلام حليم', 'Allah gave him glad tidings of a gentle son', 'Allah ona yumuşak huylu bir oğul müjdeledi', 'Allah lui annonça un garçon doux', 'اللہ نے انہیں بردبار بیٹے کی خوشخبری دی', 'Allah memberinya kabar gembira seorang anak yang sabar'], src: Qr(37, 101, 'فبشرناه بغلام حليم') },
      { t: ['رفع قواعد الكعبة مع ابنه إسماعيل', 'He raised the foundations of the Ka‘bah with his son Isma‘il', 'Oğlu İsmail ile Kâbe’nin temellerini yükseltti', 'Il éleva les fondations de la Ka‘ba avec son fils Ismaël', 'بیٹے اسماعیل کے ساتھ کعبہ کی بنیادیں اٹھائیں', 'Ia meninggikan fondasi Ka’bah bersama putranya Ismail'], src: Qr(2, 127, 'القواعد من البيت وإسماعيل') },
    ],
  },
  {
    id: 'st-yusuf', prophet: 'yusuf',
    title: ['قصة يوسف عليه السلام', 'The story of Yusuf', 'Hz. Yusuf’un kıssası', 'L’histoire de Youssouf', 'یوسف علیہ السلام کا قصہ', 'Kisah Nabi Yusuf'],
    events: [
      { t: ['رأى يوسف في منامه أحد عشر كوكبًا والشمس والقمر', 'Yusuf dreamt of eleven stars, the sun and the moon', 'Yusuf rüyasında on bir yıldız, güneş ve ay gördü', 'Youssouf vit en rêve onze astres, le soleil et la lune', 'یوسف نے خواب میں گیارہ ستارے، سورج اور چاند دیکھے', 'Yusuf bermimpi sebelas bintang, matahari, dan bulan'], src: Qr(12, 4, 'إني رأيت أحد عشر كوكبا') },
      { t: ['ألقاه إخوته في البئر', 'His brothers threw him into the well', 'Kardeşleri onu kuyuya attı', 'Ses frères le jetèrent dans le puits', 'بھائیوں نے انہیں کنویں میں ڈال دیا', 'Saudara-saudaranya melemparnya ke sumur'], src: Qr(12, 15, 'وأجمعوا أن يجعلوه في غيابت الجب') },
      { t: ['اشتراه عزيز مصر وأكرمه', 'A man of Egypt bought him and treated him well', 'Mısırlı bir adam onu satın alıp ikram etti', 'Un homme d’Égypte l’acheta et l’honora', 'مصر کے ایک شخص نے انہیں خریدا اور عزت دی', 'Seorang pembesar Mesir membelinya dan memuliakannya'], src: Qr(12, 21, 'وقال الذي اشتراه من مصر') },
      { t: ['دخل يوسف السجن وهو بريء', 'Yusuf was put in prison though innocent', 'Yusuf suçsuz olduğu halde zindana atıldı', 'Youssouf fut emprisonné bien qu’innocent', 'یوسف بے قصور ہوتے ہوئے قید ہوئے', 'Yusuf dipenjara padahal tidak bersalah'], src: Qr(12, 35, 'ليسجننه حتى حين') },
      { t: ['اجتمع بأبويه وإخوته في مصر', 'He was reunited with his parents and brothers in Egypt', 'Mısır’da anne babası ve kardeşleriyle kavuştu', 'Il retrouva ses parents et ses frères en Égypte', 'مصر میں والدین اور بھائیوں سے ملاقات ہوئی', 'Ia berkumpul dengan orang tua dan saudaranya di Mesir'], src: Qr(12, 100, 'ورفع أبويه على العرش') },
    ],
  },
  {
    id: 'st-musa', prophet: 'musa',
    title: ['قصة موسى عليه السلام', 'The story of Musa', 'Hz. Mûsâ’nın kıssası', 'L’histoire de Moussa', 'موسیٰ علیہ السلام کا قصہ', 'Kisah Nabi Musa'],
    events: [
      { t: ['ألقته أمه في النهر بأمر الله', 'His mother put him in the river by Allah’s command', 'Annesi Allah’ın emriyle onu nehre bıraktı', 'Sa mère le mit dans le fleuve sur l’ordre d’Allah', 'ماں نے اللہ کے حکم سے انہیں دریا میں ڈالا', 'Ibunya menghanyutkannya ke sungai atas perintah Allah'], src: Qr(28, 7, 'فألقيه في اليم') },
      { t: ['التقطه آل فرعون فنشأ في قصره', 'Pharaoh’s family picked him up and he grew up in the palace', 'Firavun ailesi onu buldu, sarayda büyüdü', 'La famille de Pharaon le recueillit et il grandit au palais', 'فرعون کے گھر والوں نے اٹھایا اور وہ محل میں پلے', 'Keluarga Firaun memungutnya dan ia tumbuh di istana'], src: Qr(28, 8, 'فالتقطه آل فرعون') },
      { t: ['خرج موسى إلى مدين', 'Musa set out for Madyan', 'Mûsâ Medyen’e gitti', 'Moussa partit pour Madyan', 'موسیٰ مدین کی طرف گئے', 'Musa pergi ke Madyan'], src: Qr(28, 22, 'ولما توجه تلقاء مدين') },
      { t: ['رأى نارًا فكلّمه الله وأرسله', 'He saw a fire, and Allah spoke to him and sent him', 'Bir ateş gördü; Allah onunla konuşup onu gönderdi', 'Il vit un feu ; Allah lui parla et l’envoya', 'انہوں نے آگ دیکھی، اللہ نے ان سے کلام کیا اور رسول بنایا', 'Ia melihat api, lalu Allah berbicara kepadanya dan mengutusnya'], src: Qr(20, 10, 'إني آنست نارا') },
      { t: ['ضرب البحر بعصاه فانفلق ونجا قومه', 'He struck the sea with his staff, it parted, and his people were saved', 'Asasıyla denize vurdu, deniz yarıldı ve kavmi kurtuldu', 'Il frappa la mer de son bâton, elle se fendit et son peuple fut sauvé', 'عصا سمندر پر مارا تو وہ پھٹ گیا اور قوم بچ گئی', 'Ia memukul laut dengan tongkatnya, laut terbelah dan kaumnya selamat'], src: Qr(26, 63, 'أن اضرب بعصاك البحر') },
    ],
  },
  {
    id: 'st-yunus', prophet: 'yunus',
    title: ['قصة يونس عليه السلام', 'The story of Yunus', 'Hz. Yûnus’un kıssası', 'L’histoire de Younous', 'یونس علیہ السلام کا قصہ', 'Kisah Nabi Yunus'],
    events: [
      { t: ['ركب يونس السفينة المشحونة', 'Yunus boarded the laden ship', 'Yûnus dolu gemiye bindi', 'Younous monta dans le navire chargé', 'یونس بھری ہوئی کشتی میں سوار ہوئے', 'Yunus naik kapal yang penuh muatan'], src: Qr(37, 140, 'إذ أبق إلى الفلك المشحون') },
      { t: ['التقمه الحوت', 'The fish swallowed him', 'Onu balık yuttu', 'Le poisson l’avala', 'مچھلی نے انہیں نگل لیا', 'Ikan besar menelannya'], src: Qr(37, 142, 'فالتقمه الحوت وهو مليم') },
      { t: ['دعا في الظلمات: لا إله إلا أنت سبحانك', 'He called out in the darkness: “There is no god but You, glory be to You”', 'Karanlıklarda “Senden başka ilah yoktur, Seni tenzih ederim” diye dua etti', 'Il invoqua dans les ténèbres : « Nul dieu sauf Toi, gloire à Toi »', 'اندھیروں میں پکارا: تیرے سوا کوئی معبود نہیں، تو پاک ہے', 'Ia berdoa dalam kegelapan: “Tiada Tuhan selain Engkau, Mahasuci Engkau”'], src: Qr(21, 87, 'لا إله إلا أنت سبحانك') },
      { t: ['نبذه الحوت على الشاطئ فنجّاه الله', 'The fish cast him onto the shore and Allah saved him', 'Balık onu sahile bıraktı, Allah onu kurtardı', 'Le poisson le rejeta sur le rivage et Allah le sauva', 'مچھلی نے انہیں کنارے پر ڈال دیا اور اللہ نے نجات دی', 'Ikan melemparkannya ke pantai dan Allah menyelamatkannya'], src: Qr(37, 145, 'فنبذناه بالعراء وهو سقيم') },
    ],
  },
  {
    id: 'st-muhammad', prophet: 'muhammad',
    title: ['من سيرة النبي ﷺ', 'From the life of the Prophet ﷺ', 'Peygamber ﷺ’in hayatından', 'De la vie du Prophète ﷺ', 'نبی ﷺ کی سیرت سے', 'Dari sirah Nabi ﷺ'],
    events: [
      { t: ['نزل الوحي في غار حراء', 'Revelation came in the cave of Hira’', 'Vahiy Hira mağarasında geldi', 'La révélation vint dans la grotte de Hirâ’', 'غارِ حرا میں وحی نازل ہوئی', 'Wahyu turun di Gua Hira'], src: H('bukhari', 3) },
      { t: ['هاجر إلى المدينة مع أبي بكر', 'He emigrated to Madinah with Abu Bakr', 'Ebû Bekir ile Medine’ye hicret etti', 'Il émigra à Médine avec Abou Bakr', 'ابوبکر کے ساتھ مدینہ ہجرت کی', 'Beliau hijrah ke Madinah bersama Abu Bakar'], src: Qr(9, 40, 'ثاني اثنين إذ هما في الغار') },
      { t: ['نصر الله المسلمين في بدر', 'Allah gave the Muslims victory at Badr', 'Allah Müslümanlara Bedir’de zafer verdi', 'Allah donna la victoire aux musulmans à Badr', 'اللہ نے بدر میں مسلمانوں کی مدد کی', 'Allah menolong kaum Muslimin di Badar'], src: Qr(3, 123, 'ولقد نصركم الله ببدر') },
      { t: ['فُتحت مكة', 'Makkah was opened to the Muslims', 'Mekke fethedildi', 'La Mecque fut ouverte aux musulmans', 'مکہ فتح ہوا', 'Makkah ditaklukkan'], src: R('ibnhisham') },
      { t: ['حجّ حجة الوداع', 'He made the Farewell Pilgrimage', 'Vedâ Haccı’nı yaptı', 'Il accomplit le Pèlerinage d’adieu', 'حجۃ الوداع ادا کیا', 'Beliau melaksanakan Haji Wada'], src: R('ibnhisham') },
    ],
  },
];

// Pair sets for «وصّل»: { id, kind, title[6], pairs: [{ l, r, src? }] }.
// A side is a prophet {p}, a surah {s}, a number {n} or a text tuple [6].
export const PAIR_SETS = [
  {
    id: 'pr-people', kind: 'prophet-people',
    title: ['وصّل كل نبي بقومه', 'Match each prophet to his people', 'Her peygamberi kavmiyle eşleştir', 'Associe chaque prophète à son peuple', 'ہر نبی کو اس کی قوم سے ملاؤ', 'Pasangkan setiap nabi dengan kaumnya'],
    pairs: [
      { l: { p: 'hud' }, r: ['عاد', '‘Ad', 'Âd', '‘Âd', 'عاد', '‘Ad'], src: Qr(7, 65, 'وإلى عاد أخاهم هودا') },
      { l: { p: 'salih' }, r: ['ثمود', 'Thamud', 'Semûd', 'Thamoud', 'ثمود', 'Tsamud'], src: Qr(7, 73, 'وإلى ثمود أخاهم صالحا') },
      { l: { p: 'shuayb' }, r: ['مدين', 'Madyan', 'Medyen', 'Madyan', 'مدین', 'Madyan'], src: Qr(7, 85, 'وإلى مدين أخاهم شعيبا') },
      { l: { p: 'musa' }, r: ['فرعون وقومه', 'Pharaoh and his people', 'Firavun ve kavmi', 'Pharaon et son peuple', 'فرعون اور اس کی قوم', 'Firaun dan kaumnya'], src: Qr(20, 24, 'اذهب إلى فرعون إنه طغى') },
    ],
  },
  {
    id: 'pr-miracle', kind: 'prophet-miracle',
    title: ['وصّل كل نبي بآيته', 'Match each prophet to his sign', 'Her peygamberi mucizesiyle eşleştir', 'Associe chaque prophète à son signe', 'ہر نبی کو اس کے معجزے سے ملاؤ', 'Pasangkan setiap nabi dengan mukjizatnya'],
    pairs: [
      { l: { p: 'musa' }, r: ['العصا تصير حيّة', 'The staff that became a snake', 'Yılana dönüşen asa', 'Le bâton devenu serpent', 'عصا جو سانپ بن گیا', 'Tongkat menjadi ular'], src: Qr(20, 20, 'فإذا هي حية تسعى') },
      { l: { p: 'salih' }, r: ['الناقة', 'The she-camel', 'Dişi deve', 'La chamelle', 'اونٹنی', 'Unta betina'], src: Qr(7, 73, 'هذه ناقة الله لكم آية') },
      { l: { p: 'ibrahim' }, r: ['النار صارت بردًا وسلامًا', 'The fire made cool and safe', 'Serin ve esenlik olan ateş', 'Le feu devenu frais et paisible', 'آگ ٹھنڈی اور سلامتی والی ہوئی', 'Api menjadi dingin dan selamat'], src: Qr(21, 69, 'كوني بردا وسلاما على إبراهيم') },
      { l: { p: 'dawud' }, r: ['الحديد اللّيِّن', 'Iron made soft', 'Yumuşatılan demir', 'Le fer assoupli', 'نرم کیا ہوا لوہا', 'Besi yang dilunakkan'], src: Qr(34, 10, 'وألنا له الحديد') },
      { l: { p: 'sulayman' }, r: ['تسخير الريح', 'The wind made to serve him', 'Emrine verilen rüzgâr', 'Le vent soumis', 'ہوا کا تابع ہونا', 'Angin yang ditundukkan'], src: Qr(34, 12, 'ولسليمان الريح') },
      { l: { p: 'isa' }, r: ['الكلام في المهد', 'Speaking in the cradle', 'Beşikte konuşmak', 'Parler au berceau', 'گہوارے میں کلام', 'Berbicara dalam buaian'], src: Qr(19, 29, 'كيف نكلم من كان في المهد صبيا') },
    ],
  },
  {
    id: 'pr-book', kind: 'prophet-book',
    title: ['وصّل كل نبي بالكتاب الذي أُنزل عليه', 'Match each prophet to the scripture given to him', 'Her peygamberi kendisine verilen kitapla eşleştir', 'Associe chaque prophète à l’Écriture reçue', 'ہر نبی کو اس پر اتری کتاب سے ملاؤ', 'Pasangkan setiap nabi dengan kitab yang diturunkan kepadanya'],
    pairs: [
      { l: { p: 'musa' }, r: ['التوراة', 'The Torah', 'Tevrat', 'La Torah', 'تورات', 'Taurat'], src: Qr(2, 87, 'ولقد آتينا موسى الكتاب') },
      { l: { p: 'dawud' }, r: ['الزبور', 'The Zabur (Psalms)', 'Zebur', 'Les Psaumes (Zabour)', 'زبور', 'Zabur'], src: Qr(4, 163, 'وآتينا داوود زبورا') },
      { l: { p: 'isa' }, r: ['الإنجيل', 'The Injil (Gospel)', 'İncil', 'L’Évangile (Injîl)', 'انجیل', 'Injil'], src: Qr(5, 46, 'وآتيناه الإنجيل') },
      { l: { p: 'muhammad' }, r: ['القرآن', 'The Quran', 'Kur’an', 'Le Coran', 'قرآن', 'Al-Qur’an'], src: Qr(47, 2, 'وآمنوا بما نزل على محمد') },
      { l: { p: 'ibrahim' }, r: ['الصحف', 'The Scrolls (Suhuf)', 'Sahifeler', 'Les Feuillets', 'صحیفے', 'Shuhuf'], src: Qr(87, 19, 'صحف إبراهيم وموسى') },
    ],
  },
  {
    id: 'pr-surah-number', kind: 'surah-number',
    title: ['وصّل كل سورة برقمها في المصحف', 'Match each surah to its number in the Mushaf', 'Her sureyi Mushaf’taki sırasıyla eşleştir', 'Associe chaque sourate à son numéro dans le Mushaf', 'ہر سورت کو مصحف میں اس کے نمبر سے ملاؤ', 'Pasangkan setiap surah dengan nomornya di mushaf'],
    pairs: [1, 2, 18, 36, 55, 67, 97, 108, 112, 114].map(s => ({ l: { s }, r: { n: s } })),
  },
];
