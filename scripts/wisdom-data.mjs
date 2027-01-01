// ─── «حِكم ومعلومات»: builds src/data/wisdom.json ────────────────────────────
//   node scripts/wisdom-data.mjs          write the file
//   node scripts/wisdom-data.mjs --check  fail if the file is not what the sources give
//
// Nothing religious is typed by hand here except the captions and the short hadith translations:
//   ayat      the verified Uthmani text + Tafsir Muyassar + the published translations (scripts/seo-data)
//   hadith    cut from src/data/hadith/nawawi.json (the cut must exist in the source, word for word)
//   lessons   «عِبر» of the prophets' stories (src/data/prophets/stories.js)
//   facts     explanations of the quiz questions that have a Quran reference, and numbers whose
//             ayah is shown on the back
// A sheikh reviews and edits every item from the dashboard (tab «حِكم ومعلومات», kind 'wisdom').
//
// Item: { id, kind: ayah|hadith|lesson|fact, text:[6], gloss?:[6], src?:[6], more?:[6],
//         (more = the back of the card: an ayah's tafsir / meaning, a hadith's narrator, a story's summary)
//         ref?: 's:a' | 's:a-b', ayah?: Quran text of ref (facts), big?: number, story?: prophet id }
// Every list of texts is [ar, en, tr, fr, ur, id]; a shorter list means «Arabic only».
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import STORIES from '../src/data/prophets/stories.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'src/data/wisdom.json');
const json = f => JSON.parse(readFileSync(join(ROOT, f), 'utf8'));
const seo = f => json(`scripts/seo-data/${f}.json`);
const Q = seo('quran-uthmani-hafs'), MUY = seo('tafsir-ar-muyassar'), FACTS = seo('surah-facts');
const TR = [null, seo('translation-en-saheeh'), seo('translation-tr-diyanet'), seo('translation-fr-hamidullah'), seo('translation-ur-jalandhry'), seo('translation-id-kemenag')];
const HAD = json('src/data/hadith/nawawi.json').hadiths;
const LANGS = ['ar', 'en', 'tr', 'fr', 'ur', 'id'];
const arN = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
const urN = n => String(n).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
const bare = s => s.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u08F0-\u08FF]/g, '');
const need = (ok, what) => { if (!ok) throw new Error(what); };

// ── Quran ──
const nums = ref => { const [s, r] = ref.split(':'); const [a, b = a] = r.split('-').map(Number); return [+s, Array.from({ length: b - a + 1 }, (_, i) => a + i)]; };
const quran = ref => { const [s, L] = nums(ref); return L.map(a => { const t = Q[s - 1]?.[a - 1]; need(t, `no ayah ${ref}`); return `${t} \u06dd${arN(a)}`; }).join(' '); };
const joined = (T, ref) => { const [s, L] = nums(ref); return [...new Set(L.map(a => T[s - 1][a - 1].trim()))].join(' '); };
const meanings = (ref, ar) => [ar ? joined(MUY, ref) : '', ...TR.slice(1).map(T => joined(T, ref))];

const AYAT = `39:53 4:110 20:82 3:133 11:114 42:25 11:90 35:2 21:107 9:128 30:21 4:28 4:40 6:160 18:30 55:60 17:9 4:124 94:5-6
  12:87 6:17 13:28 41:30 16:128 16:97 18:46 9:51 3:173 26:62 47:7 40:60 27:62 7:56 2:186 3:8 7:23 23:118 25:74 17:24 17:80
  28:24 2:153 3:200 16:96 11:115 12:86 29:69 2:45 3:139 64:11 11:6 51:58 34:39 42:19 62:10 14:7 2:152 16:18 16:53 93:11
  28:73 103:1-3 49:13 49:10 31:18 99:7-8 2:286 49:11`.split(/\s+/);
const ayat = AYAT.map(ref => ({
  id: `q-${ref.replace(':', '-')}`, kind: 'ayah', ref, text: [quran(ref)], more: meanings(ref, true),
})).filter(x => bare(x.text[0]).length <= 150);

// ── Hadith: [number, id suffix, first words, last words, narrator, source, en, tr, fr, ur, id] ──
const SRC = {
  bm: ['متفق عليه', 'Al-Bukhari and Muslim', 'Buhârî ve Müslim', 'Al-Boukhari et Mouslim', 'بخاری و مسلم', 'Al-Bukhari dan Muslim'],
  b: ['رواه البخاري', 'Al-Bukhari', 'Buhârî', 'Al-Boukhari', 'بخاری', 'Al-Bukhari'],
  m: ['رواه مسلم', 'Muslim', 'Müslim', 'Mouslim', 'مسلم', 'Muslim'],
  t: ['رواه الترمذي', 'At-Tirmidhi', 'Tirmizî', 'At-Tirmidhi', 'ترمذی', 'At-Tirmidzi'],
  tn: ['رواه الترمذي والنسائي', 'At-Tirmidhi and An-Nasa’i', 'Tirmizî ve Nesâî', 'At-Tirmidhi et An-Nasâ’i', 'ترمذی و نسائی', 'At-Tirmidzi dan An-Nasa’i'],
  ij: ['رواه ابن ماجه', 'Ibn Majah', 'İbn Mâce', 'Ibn Mâja', 'ابن ماجہ', 'Ibnu Majah'],
};
const WHO = {
  umar: ['عمر بن الخطاب رضي الله عنه', '‘Umar ibn al-Khattab', 'Ömer b. Hattâb', '‘Omar ibn al-Khattâb', 'عمر بن خطاب رضی اللہ عنہ', 'Umar bin al-Khattab'],
  numan: ['النعمان بن بشير رضي الله عنهما', 'An-Nu‘man ibn Bashir', 'Nu‘mân b. Beşîr', 'An-Nou‘mân ibn Bachîr', 'نعمان بن بشیر رضی اللہ عنہما', 'An-Nu‘man bin Basyir'],
  tamim: ['تميم بن أوس الداري رضي الله عنه', 'Tamim ibn Aws ad-Dari', 'Temîm ed-Dârî', 'Tamîm ibn Aws ad-Dâri', 'تمیم بن اوس داری رضی اللہ عنہ', 'Tamim bin Aus ad-Dari'],
  hasan: ['الحسن بن علي رضي الله عنهما', 'Al-Hasan ibn ‘Ali', 'Hasan b. Ali', 'Al-Hasan ibn ‘Ali', 'حسن بن علی رضی اللہ عنہما', 'Al-Hasan bin Ali'],
  hurayra: ['أبي هريرة رضي الله عنه', 'Abu Hurayrah', 'Ebû Hüreyre', 'Abou Hourayra', 'ابو ہریرہ رضی اللہ عنہ', 'Abu Hurairah'],
  anas: ['أنس بن مالك رضي الله عنه', 'Anas ibn Malik', 'Enes b. Mâlik', 'Anas ibn Mâlik', 'انس بن مالک رضی اللہ عنہ', 'Anas bin Malik'],
  dharr: ['أبي ذرّ ومعاذ بن جبل رضي الله عنهما', 'Abu Dharr and Mu‘adh ibn Jabal', 'Ebû Zer ve Muâz b. Cebel', 'Abou Dharr et Mou‘âdh ibn Jabal', 'ابو ذر اور معاذ بن جبل رضی اللہ عنہما', 'Abu Dzar dan Mu‘adz bin Jabal'],
  abbas: ['عبد الله بن عباس رضي الله عنهما', '‘Abdullah ibn ‘Abbas', 'Abdullah b. Abbâs', '‘Abdallah ibn ‘Abbâs', 'عبداللہ بن عباس رضی اللہ عنہما', 'Abdullah bin Abbas'],
  masud: ['أبي مسعود الأنصاري رضي الله عنه', 'Abu Mas‘ud al-Ansari', 'Ebû Mes‘ûd el-Ensârî', 'Abou Mas‘oud al-Ansâri', 'ابو مسعود انصاری رضی اللہ عنہ', 'Abu Mas‘ud al-Anshari'],
  sufyan: ['سفيان بن عبد الله رضي الله عنه', 'Sufyan ibn ‘Abdullah', 'Süfyân b. Abdullah', 'Soufyân ibn ‘Abdallah', 'سفیان بن عبداللہ رضی اللہ عنہ', 'Sufyan bin Abdullah'],
  malik: ['أبي مالك الأشعري رضي الله عنه', 'Abu Malik al-Ash‘ari', 'Ebû Mâlik el-Eş‘arî', 'Abou Mâlik al-Ach‘ari', 'ابو مالک اشعری رضی اللہ عنہ', 'Abu Malik al-Asy‘ari'],
  nawwas: ['النوّاس بن سمعان رضي الله عنه', 'An-Nawwas ibn Sam‘an', 'Nevvâs b. Sem‘ân', 'An-Nawwâs ibn Sam‘ân', 'نواس بن سمعان رضی اللہ عنہ', 'An-Nawwas bin Sam‘an'],
  said: ['أبي سعيد الخدري رضي الله عنه', 'Abu Sa‘id al-Khudri', 'Ebû Saîd el-Hudrî', 'Abou Sa‘îd al-Khoudri', 'ابو سعید خدری رضی اللہ عنہ', 'Abu Sa‘id al-Khudri'],
  ibnumar: ['عبد الله بن عمر رضي الله عنهما', '‘Abdullah ibn ‘Umar', 'Abdullah b. Ömer', '‘Abdallah ibn ‘Omar', 'عبداللہ بن عمر رضی اللہ عنہما', 'Abdullah bin Umar'],
};
const HADITH = [
  [1, '', 'إنَّمَا الْأَعْمَالُ', 'مَا نَوَى', 'umar', 'bm', 'Actions are only by intentions, and every person will have only what he intended.', 'Ameller ancak niyetlere göredir; herkes için ancak niyet ettiği vardır.', 'Les actes ne valent que par les intentions, et chacun n’a que ce qu’il a eu l’intention de faire.', 'اعمال کا دارومدار نیتوں پر ہے، اور ہر شخص کے لیے وہی ہے جس کی اس نے نیت کی۔', 'Sesungguhnya amal itu bergantung pada niatnya, dan setiap orang hanya mendapatkan apa yang ia niatkan.'],
  [6, '', 'أَلَا وَإِنَّ فِي الْجَسَدِ', 'وَهِيَ الْقَلْبُ', 'numan', 'bm', 'There is in the body a piece of flesh: if it is sound, the whole body is sound; if it is corrupt, the whole body is corrupt. It is the heart.', 'Bedende bir et parçası vardır: o iyi olursa bütün beden iyi olur, o bozulursa bütün beden bozulur. Dikkat edin, o kalptir.', 'Il y a dans le corps un morceau de chair : s’il est sain, tout le corps est sain ; s’il est corrompu, tout le corps est corrompu. C’est le cœur.', 'جسم میں گوشت کا ایک ٹکڑا ہے: وہ درست ہو تو سارا جسم درست رہتا ہے اور وہ بگڑ جائے تو سارا جسم بگڑ جاتا ہے۔ سن لو، وہ دل ہے۔', 'Di dalam tubuh ada segumpal daging: jika ia baik, baiklah seluruh tubuh; jika ia rusak, rusaklah seluruh tubuh. Ketahuilah, ia adalah hati.'],
  [7, '', 'الدِّينُ النَّصِيحَةُ', 'الدِّينُ النَّصِيحَةُ', 'tamim', 'm', 'The religion is sincere counsel.', 'Din samimiyettir, nasihattir.', 'La religion, c’est le bon conseil sincère.', 'دین خیرخواہی کا نام ہے۔', 'Agama adalah nasihat yang tulus.'],
  [10, '', 'إنَّ اللَّهَ طَيِّبٌ', 'إلَّا طَيِّبًا', 'hurayra', 'm', 'Allah is pure and accepts only what is pure.', 'Allah temizdir, ancak temiz olanı kabul eder.', 'Allah est pur et n’accepte que ce qui est pur.', 'اللہ پاک ہے اور صرف پاک چیز ہی قبول فرماتا ہے۔', 'Sesungguhnya Allah itu baik dan tidak menerima kecuali yang baik.'],
  [11, '', 'دَعْ مَا يُرِيبُك', 'لَا يُرِيبُك', 'hasan', 'tn', 'Leave what makes you doubt for what does not make you doubt.', 'Sana şüphe vereni bırak, şüphe vermeyene bak.', 'Délaisse ce qui te fait douter pour ce qui ne te fait pas douter.', 'جو چیز تمہیں شک میں ڈالے اسے چھوڑ کر وہ اختیار کرو جو شک میں نہ ڈالے۔', 'Tinggalkan apa yang meragukanmu menuju apa yang tidak meragukanmu.'],
  [12, '', 'مِنْ حُسْنِ إسْلَامِ', 'مَا لَا يَعْنِيهِ', 'hurayra', 't', 'Part of the excellence of a person’s Islam is leaving what does not concern him.', 'Kişinin kendisini ilgilendirmeyen şeyi terk etmesi, Müslümanlığının güzelliğindendir.', 'Délaisser ce qui ne le regarde pas fait partie de l’excellence de l’islam d’une personne.', 'آدمی کے اسلام کی خوبی یہ ہے کہ وہ بے مقصد باتیں چھوڑ دے۔', 'Di antara tanda baiknya Islam seseorang adalah meninggalkan apa yang tidak berguna baginya.'],
  [13, '', 'لَا يُؤْمِنُ أَحَدُكُمْ', 'لِنَفْسِهِ', 'anas', 'bm', 'None of you truly believes until he loves for his brother what he loves for himself.', 'Sizden biriniz, kendisi için istediğini kardeşi için de istemedikçe gerçekten iman etmiş olmaz.', 'Aucun de vous ne croit vraiment tant qu’il n’aime pas pour son frère ce qu’il aime pour lui-même.', 'تم میں سے کوئی مومن نہیں ہو سکتا جب تک اپنے بھائی کے لیے وہی پسند نہ کرے جو اپنے لیے پسند کرتا ہے۔', 'Tidaklah sempurna iman salah seorang dari kalian hingga ia mencintai untuk saudaranya apa yang ia cintai untuk dirinya.'],
  [15, 'a', 'مَنْ كَانَ يُؤْمِنُ', 'لِيَصْمُتْ', 'hurayra', 'bm', 'Whoever believes in Allah and the Last Day, let him speak good or keep silent.', 'Allah’a ve ahiret gününe iman eden ya hayır söylesin ya da sussun.', 'Que celui qui croit en Allah et au Jour Dernier dise du bien ou se taise.', 'جو اللہ اور یومِ آخرت پر ایمان رکھتا ہو وہ اچھی بات کہے یا خاموش رہے۔', 'Siapa yang beriman kepada Allah dan hari akhir, hendaklah ia berkata baik atau diam.'],
  [15, 'b', 'وَمَنْ كَانَ يُؤْمِنُ', 'جَارَهُ', 'hurayra', 'bm', 'Whoever believes in Allah and the Last Day, let him honour his neighbour.', 'Allah’a ve ahiret gününe iman eden komşusuna ikram etsin.', 'Que celui qui croit en Allah et au Jour Dernier honore son voisin.', 'جو اللہ اور یومِ آخرت پر ایمان رکھتا ہو وہ اپنے پڑوسی کی عزت کرے۔', 'Siapa yang beriman kepada Allah dan hari akhir, hendaklah ia memuliakan tetangganya.'],
  [16, '', 'لَا تَغْضَبْ', 'لَا تَغْضَبْ', 'hurayra', 'b', 'Do not become angry.', 'Öfkelenme.', 'Ne te mets pas en colère.', 'غصہ نہ کرو۔', 'Jangan marah.'],
  [18, '', 'اتَّقِ اللَّهَ', 'حَسَنٍ', 'dharr', 't', 'Be mindful of Allah wherever you are, follow a bad deed with a good one and it will wipe it out, and treat people with good character.', 'Nerede olursan ol Allah’tan sakın. Kötülüğün peşinden onu silecek bir iyilik yap ve insanlara güzel ahlakla davran.', 'Crains Allah où que tu sois, fais suivre une mauvaise action d’une bonne qui l’effacera, et comporte-toi bien avec les gens.', 'جہاں کہیں بھی ہو اللہ سے ڈرو، برائی کے بعد نیکی کرو جو اسے مٹا دے، اور لوگوں سے اچھے اخلاق سے پیش آؤ۔', 'Bertakwalah kepada Allah di mana pun engkau berada, iringilah keburukan dengan kebaikan niscaya ia menghapusnya, dan pergaulilah manusia dengan akhlak yang baik.'],
  [19, '', 'احْفَظْ اللَّهَ يَحْفَظْك', 'تَجِدْهُ تُجَاهَك', 'abbas', 't', 'Be mindful of Allah and He will protect you; be mindful of Allah and you will find Him before you.', 'Allah’ı gözet ki Allah da seni gözetsin. Allah’ı gözet ki O’nu karşında bulasın.', 'Préserve les droits d’Allah, Il te préservera ; préserve-les, tu Le trouveras devant toi.', 'اللہ کے احکام کی حفاظت کرو، وہ تمہاری حفاظت کرے گا؛ اللہ کا خیال رکھو، اسے اپنے سامنے پاؤ گے۔', 'Jagalah (perintah) Allah, niscaya Dia menjagamu. Jagalah Allah, niscaya engkau dapati Dia di hadapanmu.'],
  [20, '', 'إذَا لَمْ تَسْتَحِ', 'مَا شِئْت', 'masud', 'b', 'If you feel no shame, then do as you wish.', 'Utanmıyorsan dilediğini yap.', 'Si tu n’as pas de pudeur, fais ce que tu veux.', 'جب تم میں حیا نہ رہے تو جو چاہو کرو۔', 'Jika engkau tidak malu, berbuatlah sesukamu.'],
  [21, '', 'آمَنْت بِاَللَّهِ', 'اسْتَقِمْ', 'sufyan', 'm', 'Say: I believe in Allah, then be steadfast.', '“Allah’a iman ettim” de, sonra dosdoğru ol.', 'Dis : « Je crois en Allah », puis sois droit.', 'کہو: میں اللہ پر ایمان لایا، پھر اس پر ثابت قدم رہو۔', 'Katakanlah: aku beriman kepada Allah, kemudian istikamahlah.'],
  [23, '', 'الطَّهُورُ شَطْرُ', 'الْإِيمَانِ', 'malik', 'm', 'Purification is half of faith.', 'Temizlik imanın yarısıdır.', 'La purification est la moitié de la foi.', 'پاکیزگی نصف ایمان ہے۔', 'Bersuci adalah separuh dari iman.'],
  [26, '', 'وَالْكَلِمَةُ الطَّيِّبَةُ', 'صَدَقَةٌ', 'hurayra', 'bm', 'A good word is charity.', 'Güzel söz sadakadır.', 'La bonne parole est une aumône.', 'اچھی بات کہنا صدقہ ہے۔', 'Perkataan yang baik adalah sedekah.'],
  [27, '', 'الْبِرُّ حُسْنُ', 'الْخُلُقِ', 'nawwas', 'm', 'Righteousness is good character.', 'İyilik güzel ahlaktır.', 'La piété, c’est le bon caractère.', 'نیکی اچھے اخلاق کا نام ہے۔', 'Kebajikan adalah akhlak yang baik.'],
  [32, '', 'لَا ضَرَرَ', 'وَلَا ضِرَارَ', 'said', 'ij', 'There should be neither harming nor returning harm.', 'Zarar vermek de zarara zararla karşılık vermek de yoktur.', 'Ni nuisance, ni nuisance en retour.', 'نہ نقصان پہنچانا جائز ہے اور نہ بدلے میں نقصان پہنچانا۔', 'Tidak boleh membahayakan dan tidak boleh saling membahayakan.'],
  [35, '', 'الْمُسْلِمُ أَخُو', 'وَلَا يَحْقِرُهُ', 'hurayra', 'm', 'The Muslim is the brother of the Muslim: he does not wrong him, fail him, lie to him or look down on him.', 'Müslüman Müslümanın kardeşidir: ona zulmetmez, onu yardımsız bırakmaz, ona yalan söylemez ve onu hor görmez.', 'Le musulman est le frère du musulman : il ne l’opprime pas, ne l’abandonne pas, ne lui ment pas et ne le méprise pas.', 'مسلمان مسلمان کا بھائی ہے: نہ اس پر ظلم کرتا ہے، نہ اسے بے سہارا چھوڑتا ہے، نہ اس سے جھوٹ بولتا ہے اور نہ اسے حقیر جانتا ہے۔', 'Muslim adalah saudara muslim lainnya: ia tidak menzaliminya, tidak menelantarkannya, tidak mendustainya, dan tidak merendahkannya.'],
  [36, 'a', 'وَاَللَّهُ فِي عَوْنِ', 'عَوْنِ أَخِيهِ', 'hurayra', 'm', 'Allah helps His servant as long as the servant helps his brother.', 'Kul kardeşinin yardımında olduğu sürece Allah da kulunun yardımındadır.', 'Allah aide Son serviteur tant que celui-ci aide son frère.', 'اللہ بندے کی مدد میں رہتا ہے جب تک بندہ اپنے بھائی کی مدد میں رہے۔', 'Allah menolong hamba-Nya selama hamba itu menolong saudaranya.'],
  [36, 'b', 'وَمَنْ سَلَكَ طَرِيقًا', 'إلَى الْجَنَّةِ', 'hurayra', 'm', 'Whoever takes a path in search of knowledge, Allah makes easy for him a path to Paradise.', 'Kim ilim aramak için bir yola girerse Allah ona cennete giden yolu kolaylaştırır.', 'Celui qui emprunte un chemin à la recherche d’un savoir, Allah lui facilite un chemin vers le Paradis.', 'جو علم کی تلاش میں کسی راستے پر چلے، اللہ اس کے لیے جنت کا راستہ آسان کر دیتا ہے۔', 'Siapa menempuh jalan untuk mencari ilmu, Allah mudahkan baginya jalan menuju surga.'],
  [39, '', 'إنَّ اللَّهَ تَجَاوَزَ', 'اسْتُكْرِهُوا عَلَيْهِ', 'abbas', 'ij', 'Allah has pardoned for me my people’s mistakes, their forgetfulness and what they are forced to do.', 'Allah, benim için ümmetimin hatasını, unutmasını ve zorlandığı şeyleri bağışlamıştır.', 'Allah a pardonné, en ma faveur, à ma communauté l’erreur, l’oubli et ce qu’elle fait sous la contrainte.', 'اللہ نے میری خاطر میری امت سے غلطی، بھول اور وہ کام جس پر انہیں مجبور کیا جائے معاف کر دیا ہے۔', 'Allah memaafkan bagiku kesalahan umatku, kelupaan mereka, dan apa yang dipaksakan kepada mereka.'],
  [40, '', 'كُنْ فِي الدُّنْيَا', 'عَابِرُ سَبِيلٍ', 'ibnumar', 'b', 'Be in this world as though you were a stranger or a traveller passing through.', 'Dünyada bir garip yahut bir yolcu gibi ol.', 'Sois dans ce monde comme un étranger ou un voyageur de passage.', 'دنیا میں اس طرح رہو گویا تم اجنبی ہو یا راہ چلتے مسافر۔', 'Jadilah di dunia seakan-akan engkau orang asing atau pengembara yang sekadar lewat.'],
];
const hadith = HADITH.map(([n, x, from, to, who, src, ...gloss]) => {
  const t = HAD.find(h => h.number === n).text, i = t.indexOf(from), j = t.indexOf(to, i);
  need(i >= 0 && j >= 0, `hadith ${n}: «${from} … ${to}» is not in the source`);
  need(gloss.length === 5, `hadith ${n}: translations`);
  const W = WHO[who];
  return {
    id: `h-${n}${x}`, kind: 'hadith', hadith: n, text: [t.slice(i, j + to.length).replace(/^وَاَ/, 'ا').replace(/^وَ/, '')], gloss: ['', ...gloss], src: SRC[src],
    more: [`عن ${W[0]}، عن النبي ﷺ. وهو في الحديث رقم ${arN(n)} من الأربعين النووية.`, `Narrated by ${W[1]} (may Allah be pleased with them) from the Prophet ﷺ. It is in hadith ${n} of an-Nawawi’s Forty.`,
      `${W[2]} (Allah onlardan razı olsun), Peygamber’den ﷺ rivayet etmiştir. Nevevî’nin Kırk Hadis’inde ${n}. hadistedir.`, `Rapporté par ${W[3]} (qu’Allah les agrée) d’après le Prophète ﷺ. Il figure dans le hadith ${n} des Quarante d’an-Nawawi.`,
      `${W[4]} نے نبی ﷺ سے روایت کیا۔ یہ اربعینِ نووی کی حدیث نمبر ${urN(n)} میں ہے۔`, `Diriwayatkan oleh ${W[5]} (semoga Allah meridai mereka) dari Nabi ﷺ. Terdapat dalam hadis ke-${n} Arba‘in an-Nawawi.`],
  };
});

// ── Lessons of the prophets' stories (everything except lines that only speak about the story itself) ──
const SKIP = { idris: [2], salih: [1], ishaq: [1], dhulkifl: [1], alyasa: [0, 1, 2], harun: [1], yahya: [2], isa: [3], ilyas: [0], yunus: [0], muhammad: [3] };
const lessons = STORIES.flatMap(s => s.lessons.ar.map((_, i) => {
  if ((SKIP[s.id] || []).includes(i)) return null;
  const ms = s.id === 'muhammad', p = l => s.name[l];
  return {
    id: `l-${s.id}-${i + 1}`, kind: 'lesson', story: s.id, text: LANGS.map(l => s.lessons[l][i]),
    src: [`من قصة ${p('ar')} ${ms ? 'ﷺ' : 'عليه السلام'}`, `From the story of ${p('en')}`, `${p('tr')} kıssasından`, `Du récit de ${p('fr')}`, `قصۂ ${p('ur')} سے`, `Dari kisah ${p('id')}`],
    more: LANGS.map(l => s.summary[l]),
  };
}).filter(Boolean));

// ── Facts: numbers first (big = the number, shown large), the ayah on the back ──
const ayatCount = Q.reduce((n, s) => n + s.length, 0), mk = FACTS.filter(f => f.place === 'makkah').length;
need(Q.length === 114 && ayatCount === 6236 && mk === 86 && Q[1].length === 286 && Q[107].length === 3, 'Mushaf counts');
const NUM = [
  ['surahs', 114, null, ['سورة في القرآن الكريم', 'surahs in the Quran', 'Kur’an-ı Kerim’deki sure sayısı', 'sourates dans le Coran', 'سورتیں قرآنِ کریم میں', 'surah dalam Al-Qur’an'],
    ['منها ٨٦ سورة مكية و٢٨ سورة مدنية، بحسب تصنيف مصحف المدينة.', '86 are Makki and 28 Madani, as classified in the Madinah Mushaf.', 'Medine Mushafı’nın tasnifine göre 86’sı Mekkî, 28’i Medenîdir.', '86 sont mecquoises et 28 médinoises, selon le classement du Mushaf de Médine.', 'مصحفِ مدینہ کی تقسیم کے مطابق ۸۶ مکی اور ۲۸ مدنی ہیں۔', '86 di antaranya Makkiyah dan 28 Madaniyah, menurut Mushaf Madinah.']],
  ['ayat', 6236, null, ['آية في القرآن الكريم، في العدّ الكوفي', 'ayahs in the Quran, in the Kufan count', 'Kûfe sayımına göre Kur’an’daki ayet sayısı', 'versets dans le Coran, selon le décompte de Koufa', 'آیات قرآنِ کریم میں، کوفی شمار کے مطابق', 'ayat dalam Al-Qur’an menurut hitungan Kufah'],
    ['وهو عدّ المصحف برواية حفص عن عاصم. والقرآن نفسه واحد، وإنما يختلف العدد باختلاف تحديد رؤوس الآيات.', 'This is the count of the Mushaf in the narration of Hafs from ‘Asim. The Quran itself is the same; counts differ only in where each ayah ends.', 'Bu, Âsım’ın Hafs rivayetindeki mushafın sayımıdır. Kur’an aynıdır; sayı, ayet sonlarının belirlenmesine göre değişir.', 'C’est le décompte du Mushaf selon Hafs d’après ‘Âsim. Le Coran est le même ; seule change la place des fins de versets.', 'یہ روایتِ حفص عن عاصم کے مصحف کا شمار ہے۔ قرآن ایک ہی ہے، فرق صرف آیات کے اختتام کی تعیین میں ہے۔', 'Ini hitungan mushaf riwayat Hafs dari ‘Ashim. Al-Qur’annya sama; yang berbeda hanya penentuan akhir ayat.']],
  ['baqarah', 286, null, ['آية في سورة البقرة، أطول سور القرآن', 'ayahs in Al-Baqarah, the longest surah', 'ayetiyle Bakara, Kur’an’ın en uzun suresidir', 'versets dans Al-Baqara, la plus longue sourate', 'آیات سورۃ البقرۃ میں، جو سب سے طویل سورت ہے', 'ayat dalam Al-Baqarah, surah terpanjang'],
    ['وأقصر السور سورة الكوثر، وهي ثلاث آيات.', 'The shortest surah is Al-Kawthar, with three ayahs.', 'En kısa sure, üç ayetlik Kevser suresidir.', 'La plus courte est Al-Kawthar, avec trois versets.', 'سب سے مختصر سورت الکوثر ہے، جس کی تین آیات ہیں۔', 'Surah terpendek adalah Al-Kautsar, tiga ayat.']],
  ['juz', 30, null, ['جزءًا في المصحف، لمن أراد ختمه في شهر', 'parts (juz’) in the Mushaf, one a day for a month', 'cüz: ayda bir hatim için her güne bir cüz', 'parties (juz’) dans le Mushaf, une par jour pour un mois', 'پارے مصحف میں، مہینے میں ختم کے لیے روزانہ ایک', 'juz dalam Mushaf, satu juz sehari selama sebulan'],
    ['وكل جزء حزبان، فالمصحف ستون حزبًا.', 'Each juz’ is two hizbs, so the Mushaf has sixty hizbs.', 'Her cüz iki hiziptir; mushafta altmış hizip vardır.', 'Chaque juz’ compte deux hizb : le Mushaf en a soixante.', 'ہر پارے میں دو حزب ہیں، یوں مصحف میں ساٹھ حزب ہیں۔', 'Setiap juz terdiri dari dua hizb, jadi Mushaf memiliki enam puluh hizb.']],
  ['basmala', 114, '27:30', ['مرة كُتبت البسملة في المصحف', 'times the basmalah is written in the Mushaf', 'kez mushafta besmele yazılıdır', 'fois la basmala est écrite dans le Mushaf', 'بار مصحف میں بسم اللہ لکھی گئی ہے', 'kali basmalah tertulis dalam Mushaf'],
    null, ['في أول كل سورة عدا التوبة، ومرة داخل سورة النمل', 'Opening every surah but At-Tawbah, and once inside An-Naml', 'Tevbe dışında her surenin başında ve Neml suresinin içinde', 'En tête de chaque sourate sauf At-Tawba, et une fois dans An-Naml', 'التوبہ کے سوا ہر سورت کے شروع میں اور ایک بار النمل میں', 'Di awal setiap surah kecuali At-Taubah, dan sekali di dalam An-Naml']],
  ['rakaat', 17, '2:238', ['ركعة في الصلوات الخمس المفروضة كل يوم', 'rak‘ahs in the five daily obligatory prayers', 'rekât: günde beş vakit farz namaz', 'rak‘as dans les cinq prières obligatoires du jour', 'رکعتیں روزانہ کی پانچ فرض نمازوں میں', 'rakaat dalam salat fardu lima waktu setiap hari'],
    null, ['الفجر ٢، الظهر ٤، العصر ٤، المغرب ٣، العشاء ٤', 'Fajr 2, Dhuhr 4, Asr 4, Maghrib 3, Isha 4', 'Sabah 2, öğle 4, ikindi 4, akşam 3, yatsı 4', 'Fajr 2, Dhouhr 4, Asr 4, Maghrib 3, Icha 4', 'فجر ۲، ظہر ۴، عصر ۴، مغرب ۳، عشاء ۴', 'Subuh 2, Zuhur 4, Asar 4, Magrib 3, Isya 4']],
  ['prophets', 25, '40:78', ['نبيًّا ورسولًا ذُكرت أسماؤهم في القرآن', 'prophets and messengers are named in the Quran', 'peygamberin adı Kur’an’da geçer', 'prophètes et messagers sont nommés dans le Coran', 'انبیاء و رسل کے نام قرآن میں آئے ہیں', 'nabi dan rasul disebut namanya dalam Al-Qur’an']],
  ['names', 99, '7:180', ['اسمًا لله تعالى، من أحصاها دخل الجنة', 'names of Allah: whoever keeps them enters Paradise', 'ismi vardır Allah’ın; onları sayıp belleyen cennete girer', 'noms d’Allah : qui les retient entrera au Paradis', 'نام اللہ تعالیٰ کے، جو انہیں یاد رکھے جنت میں داخل ہوگا', 'nama Allah; siapa menjaganya masuk surga'],
    null, ['كما في الصحيحين عن أبي هريرة رضي الله عنه', 'As in al-Bukhari and Muslim, from Abu Hurayrah', 'Buhârî ve Müslim’de, Ebû Hüreyre’den', 'Selon al-Boukhari et Mouslim, d’après Abou Hourayra', 'جیسا کہ صحیحین میں ابو ہریرہ رضی اللہ عنہ سے ہے', 'Dalam Shahihain, dari Abu Hurairah']],
  ['muhammad', 4, '47:2', ['مرات ذُكر اسم «محمد» ﷺ صريحًا في القرآن', 'times the name “Muhammad” ﷺ appears in the Quran', 'kez “Muhammed” ﷺ ismi Kur’an’da açıkça geçer', 'fois le nom « Muhammad » ﷺ figure dans le Coran', 'بار نام «محمد» ﷺ قرآن میں صراحت سے آیا ہے', 'kali nama “Muhammad” ﷺ disebut dalam Al-Qur’an'],
    null, ['آل عمران ١٤٤، الأحزاب ٤٠، محمد ٢، الفتح ٢٩', 'Al ‘Imran 144, Al-Ahzab 40, Muhammad 2, Al-Fath 29', 'Âl-i İmrân 144, Ahzâb 40, Muhammed 2, Fetih 29', 'Âl ‘Imrân 144, Al-Ahzâb 40, Muhammad 2, Al-Fath 29', 'آل عمران ۱۴۴، الاحزاب ۴۰، محمد ۲، الفتح ۲۹', 'Ali ‘Imran 144, Al-Ahzab 40, Muhammad 2, Al-Fath 29']],
  ['nuh', 950, '29:14', ['عامًا لبث نوح عليه السلام يدعو قومه', 'years Nuh, peace be upon him, stayed among his people', 'yıl Nuh aleyhisselam kavminin arasında kaldı', 'ans : le temps que Nouh, paix sur lui, resta parmi son peuple', 'سال نوح علیہ السلام اپنی قوم میں رہے', 'tahun Nuh ‘alaihissalam tinggal di tengah kaumnya']],
  ['qadr', 1000, '97:3', ['شهر، وليلة القدر خير منها', 'months: the Night of Decree is better than them', 'ay: Kadir gecesi onlardan hayırlıdır', 'mois : la Nuit du Destin vaut mieux qu’eux', 'مہینے، اور شبِ قدر ان سے بہتر ہے', 'bulan: Lailatulqadar lebih baik darinya']],
  ['spend', 700, '2:261', ['ضعف، مثل النفقة في سبيل الله', 'times over: the likeness of spending in the way of Allah', 'kat: Allah yolunda harcamanın misali', 'fois plus : l’image de la dépense dans le sentier d’Allah', 'گنا، اللہ کی راہ میں خرچ کی مثال', 'kali lipat: perumpamaan infak di jalan Allah']],
  ['cave', 309, '18:25', ['سنين لبثها أصحاب الكهف نائمين', 'years the People of the Cave remained asleep', 'yıl Ashâb-ı Kehf uykuda kaldı', 'ans : le sommeil des Gens de la Caverne', 'سال اصحابِ کہف سوتے رہے', 'tahun Ashabul Kahfi tertidur']],
  ['creation', 6, '50:38', ['أيام خلق الله فيها السماوات والأرض', 'days in which Allah created the heavens and the earth', 'günde Allah gökleri ve yeri yarattı', 'jours durant lesquels Allah créa les cieux et la terre', 'دنوں میں اللہ نے آسمان اور زمین بنائے', 'hari Allah menciptakan langit dan bumi']],
  ['heavens', 7, '67:3', ['سماوات طباقًا، لا ترى في خلقها خللًا', 'heavens in layers, with no flaw in their creation', 'kat gök; yaratılışında kusur göremezsin', 'cieux superposés, sans défaut dans leur création', 'آسمان تہ بہ تہ، جن کی تخلیق میں کوئی خلل نہیں', 'langit berlapis, tanpa cacat dalam penciptaannya']],
  ['springs', 12, '2:60', ['عينًا انفجرت من الحجر لموسى عليه السلام', 'springs gushed from the rock for Musa, peace be upon him', 'pınar, Mûsâ aleyhisselam için taştan fışkırdı', 'sources jaillirent du rocher pour Moussa, paix sur lui', 'چشمے موسیٰ علیہ السلام کے لیے پتھر سے پھوٹے', 'mata air memancar dari batu untuk Musa ‘alaihissalam']],
  ['stars', 11, '12:4', ['كوكبًا رآها يوسف عليه السلام في رؤياه', 'stars seen by Yusuf, peace be upon him, in his dream', 'yıldız gördü Yûsuf aleyhisselam rüyasında', 'astres vus par Youssouf, paix sur lui, dans son rêve', 'ستارے یوسف علیہ السلام نے خواب میں دیکھے', 'bintang dilihat Yusuf ‘alaihissalam dalam mimpinya']],
  ['zakat', 8, '9:60', ['أصناف تُصرف لهم الزكاة', 'groups of people who may receive zakah', 'sınıf insana zekât verilir', 'catégories de bénéficiaires de la zakat', 'مصارف ہیں جن میں زکوٰۃ دی جاتی ہے', 'golongan yang berhak menerima zakat']],
  ['yunus', 100000, '37:147', ['أو يزيدون، قوم يونس عليه السلام الذين آمنوا', 'or more: the people of Yunus, who believed', 'veya daha çok: iman eden Yûnus kavmi', 'ou davantage : le peuple de Younous, qui a cru', 'یا اس سے زیادہ، یونس علیہ السلام کی قوم جو ایمان لائی', 'atau lebih: kaum Yunus yang beriman']],
  ['fatiha', 7, '15:87', ['آيات هي السبع المثاني، سورة الفاتحة', 'oft-repeated ayahs: Surah Al-Fatihah', 'ayet: tekrarlanan yedi, Fâtiha suresi', 'versets répétés : la sourate Al-Fâtiha', 'آیات، سبعِ مثانی یعنی سورۃ الفاتحہ', 'ayat yang diulang-ulang: surah Al-Fatihah']],
  ['badr', 3000, '3:124', ['من الملائكة بُشّر بهم المؤمنون يوم بدر', 'angels promised to the believers at Badr', 'melek, Bedir’de müminlere müjdelendi', 'anges annoncés aux croyants à Badr', 'فرشتوں کی خوشخبری بدر میں مومنوں کو دی گئی', 'malaikat dijanjikan kepada kaum mukmin di Badar']],
  ['nights', 40, '2:51', ['ليلة واعد الله فيها موسى عليه السلام', 'nights Allah appointed for Musa, peace be upon him', 'gece Allah Mûsâ aleyhisselam ile sözleşti', 'nuits fixées par Allah à Moussa, paix sur lui', 'راتوں کا اللہ نے موسیٰ علیہ السلام سے وعدہ فرمایا', 'malam yang Allah janjikan kepada Musa ‘alaihissalam']],
];
const LIM = 260;
const short = m => (m.some(t => t.length > 380) ? undefined : m); // the back has room for the ayah and a meaning of this length
const withAyah = (x, ref) => (ref ? { ...x, ref, ayah: quran(ref), more: x.more || short(meanings(ref, false)) } : x);
const facts = NUM.map(([id, big, ref, text, more, src]) => withAyah({ id: `f-${id}`, kind: 'fact', big, text, ...(src ? { src } : {}), ...(more ? { more } : {}) }, ref));

const QUIZ = `a-aqd-04 a-fiq-10 a-pro-04 a-pro-11 a-pro-12 a-pro-17 a-pro-19 a-pro-26 a-qur-03 a-qur-05 a-qur-06 a-qur-12 a-sir-15
  a2-aqd-01 a2-aqd-07 a2-fiq-18 a2-qur-11 a2-sir-02 a2-sah-02`.split(/\s+/);
const banks = (await Promise.all(['aqeedah', 'fiqh', 'prophets', 'quran', 'seerah', 'x-aqeedah-fiqh', 'x-prophets-history', 'x-quran-hadith', 'x-seerah-sahaba']
  .map(b => import(`../src/data/quiz/adults-${b}.js`)))).flatMap(m => m.default);
for (const id of QUIZ) {
  const q = banks.find(x => x.id === id);
  need(q && q.src.k === 'q' && q.x.length === 6, `quiz fact ${id}`);
  const ref = `${q.src.s}:${q.src.a}${q.src.b ? `-${q.src.b}` : ''}`;
  const fact = { id: `f-${id}`, kind: 'fact', text: q.x };
  facts.push(bare(quran(ref)).length <= LIM ? withAyah(fact, ref) : { ...fact, ref });
}

// ── out ──
const items = [...ayat, ...hadith, ...lessons, ...facts].map(x => JSON.parse(JSON.stringify(x)));
const seen = new Set();
for (const x of items) {
  need(!seen.has(x.id), `twice: ${x.id}`); seen.add(x.id);
  for (const f of ['text', 'gloss', 'src', 'more']) if (x[f]) need(x[f].length === 1 || x[f].length === 6, `${x.id}.${f}`);
  if (x.kind === 'lesson' || x.kind === 'fact') need(x.text.every(t => t && t.trim()), `${x.id}: a missing language`);
  if (x.ayah) need(bare(x.ayah).length <= LIM + 20, `${x.id}: the ayah is too long for a card (${bare(x.ayah).length})`);
}
const body = `[\n${items.map(x => JSON.stringify(x)).join(',\n')}\n]\n`;
if (process.argv.includes('--check')) {
  need(readFileSync(OUT, 'utf8') === body, 'src/data/wisdom.json is old: run node scripts/wisdom-data.mjs');
  console.log(`wisdom.json is up to date (${items.length})`);
} else {
  writeFileSync(OUT, body);
  const by = k => items.filter(x => x.kind === k).length;
  console.log(`${items.length} items: ${by('ayah')} ayat, ${by('hadith')} hadith, ${by('lesson')} lessons, ${by('fact')} facts; ${(body.length / 1024).toFixed(0)}K chars`);
}
