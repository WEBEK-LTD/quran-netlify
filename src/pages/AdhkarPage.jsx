// ─── Adhkar ──────────────────────────────────────────────────────────────────
// Categories as gilded tabs; each dhikr a framed card (Quran in the Quran
// face, everything else in Amiri) with a ring counter that is kept for today.
import { useState, useMemo, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import styles from './AdhkarPage.module.css';
import { HISN_GROUPS, useHisn, hisnCards, hisnTitle, hisnSearchIndex } from '../adhkar/hisn';
import { normalizeArabic } from '../arabic';
import { PageHero, Icon, Badge8, toAr } from '../components/ornaments/Ornaments';
import { useTr, num, surahName } from '../l10n';

const CATEGORIES = [
  { id: 'morning', icon: 'sun',    name: 'أذكار الصباح' },
  { id: 'evening', icon: 'moon',   name: 'أذكار المساء' },
  { id: 'sleep',   icon: 'star',   name: 'أذكار النوم' },
  { id: 'prayer',  icon: 'mosque', name: 'أذكار الصلاة' },
  { id: 'quran',   icon: 'book',   name: 'أدعية قرآنية' },
  { id: 'daily',   icon: 'home',   name: 'أذكار يومية' },
  { id: 'special', icon: 'heart',  name: 'أدعية مأثورة' },
  { id: 'all',     icon: 'list',   name: 'الكل' },
  { id: 'hisn',    icon: 'book',   name: 'حصن المسلم كاملاً' },
];

const ADHKAR = [
  // ─── الصباح ─────────────────────────────────────────────────────────────
  { id:1,  cat:'morning', name:'دعاء الاستيقاظ', count:1,
    ar:'الحمدُ لله الذي أحيانا بعدَ ما أماتنا وإليه النشور',
    source:'البخاري' },
  { id:2,  cat:'morning', name:'تسبيح الصباح', count:100,
    ar:'سبحانَ الله وبحمده سبحانَ الله العظيم',
    source:'البخاري ومسلم' },
  { id:3,  cat:'morning', name:'دعاء الصباح', count:3,
    ar:'أصبحنا وأصبحَ الملكُ لله، والحمدُ لله، لا إلهَ إلا الله وحدَه لا شريكَ له، له الملكُ وله الحمدُ وهو على كل شيءٍ قدير، ربِّ أسألُك خيرَ ما في هذا اليوم وخيرَ ما بعده، وأعوذُ بكَ من شرِّ ما في هذا اليوم وشرِّ ما بعده، ربِّ أعوذُ بكَ من الكسلِ والهرمِ وسوء الكِبر، وأعوذُ بكَ من عذابٍ في النار وعذابٍ في القبر',
    source:'مسلم' },
  { id:4,  cat:'morning', name:'سيد الاستغفار', count:1,
    ar:'اللهم أنتَ ربي لا إلهَ إلا أنت، خلقتَني وأنا عبدُك، وأنا على عهدِك ووعدِك ما استطعت، أعوذُ بكَ من شرِّ ما صنعت، أبوءُ لكَ بنعمتِك عليّ، وأبوءُ بذنبي، فاغفرْ لي فإنه لا يغفرُ الذنوبَ إلا أنت',
    source:'البخاري' },
  { id:5,  cat:'morning', name:'التعوذ صباحاً', count:3,
    ar:'أعوذُ بكلماتِ الله التامَّات من شرِّ ما خلق',
    source:'مسلم' },
  { id:6,  cat:'morning', name:'الصلاة على النبي', count:10,
    ar:'اللهم صلِّ وسلِّم وبارك على سيدنا محمد وعلى آل سيدنا محمد',
    source:'متواتر' },

  // ─── المساء ─────────────────────────────────────────────────────────────
  { id:7,  cat:'evening', name:'دعاء المساء', count:3,
    ar:'أمسينا وأمسى الملكُ لله، والحمدُ لله، لا إلهَ إلا الله وحدَه لا شريكَ له، له الملكُ وله الحمدُ وهو على كلِّ شيءٍ قدير، ربِّ أسألُك خيرَ ما في هذه الليلةِ وخيرَ ما بعدها، وأعوذُ بكَ من شرِّ ما في هذه الليلةِ وشرِّ ما بعدها',
    source:'مسلم' },
  { id:8,  ref:[2, 255], cat:'evening', q:true, name:'آية الكرسي', count:1,
    ar:'اللهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ ۚ لَا تَأْخُذُهُ سِنَةٌ وَلَا نَوْمٌ ۚ لَهُ مَا فِي السَّمَاوَاتِ وَمَا فِي الْأَرْضِ ۗ مَن ذَا الَّذِي يَشْفَعُ عِندَهُ إِلَّا بِإِذْنِهِ ۚ يَعْلَمُ مَا بَيْنَ أَيْدِيهِمْ وَمَا خَلْفَهُمْ ۖ وَلَا يُحِيطُونَ بِشَيْءٍ مِّنْ عِلْمِهِ إِلَّا بِمَا شَاءَ ۚ وَسِعَ كُرْسِيُّهُ السَّمَاوَاتِ وَالْأَرْضَ ۖ وَلَا يَئُودُهُ حِفْظُهُمَا ۚ وَهُوَ الْعَلِيُّ الْعَظِيمُ',
    source:'البقرة ٢٥٥' },
  { id:9,  cat:'evening', name:'التعوذ مساءً', count:3,
    ar:'بسمِ الله الذي لا يضرُّ مع اسمِه شيءٌ في الأرضِ ولا في السماءِ وهو السميعُ العليم',
    source:'أبو داود والترمذي' },
  { id:10, cat:'evening', name:'الاستغفار مساءً', count:100,
    ar:'أستغفرُ الله وأتوبُ إليه',
    source:'البخاري ومسلم' },

  // ─── النوم ──────────────────────────────────────────────────────────────
  { id:11, cat:'sleep', name:'دعاء قبل النوم', count:1,
    ar:'باسمِك اللهم أموتُ وأحيا',
    source:'البخاري' },
  { id:12, cat:'sleep', q:true, name:'آية الكرسي قبل النوم', count:1,
    ar:'اللهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ ۚ لَا تَأْخُذُهُ سِنَةٌ وَلَا نَوْمٌ ۚ لَهُ مَا فِي السَّمَاوَاتِ وَمَا فِي الْأَرْضِ ۗ مَن ذَا الَّذِي يَشْفَعُ عِندَهُ إِلَّا بِإِذْنِهِ ۚ يَعْلَمُ مَا بَيْنَ أَيْدِيهِمْ وَمَا خَلْفَهُمْ ۖ وَلَا يُحِيطُونَ بِشَيْءٍ مِّنْ عِلْمِهِ إِلَّا بِمَا شَاءَ ۚ وَسِعَ كُرْسِيُّهُ السَّمَاوَاتِ وَالْأَرْضَ ۖ وَلَا يَئُودُهُ حِفْظُهُمَا ۚ وَهُوَ الْعَلِيُّ الْعَظِيمُ',
    source:'البخاري — من قرأها حُفِظ حتى الصباح' },
  { id:13, cat:'sleep', q:true, name:'المعوذتان', count:3,
    ar:'قُلْ أَعُوذُ بِرَبِّ الْفَلَقِ • مِن شَرِّ مَا خَلَقَ • وَمِن شَرِّ غَاسِقٍ إِذَا وَقَبَ • وَمِن شَرِّ النَّفَّاثَاتِ فِي الْعُقَدِ • وَمِن شَرِّ حَاسِدٍ إِذَا حَسَدَ\nقُلْ أَعُوذُ بِرَبِّ النَّاسِ • مَلِكِ النَّاسِ • إِلَٰهِ النَّاسِ • مِن شَرِّ الْوَسْوَاسِ الْخَنَّاسِ • الَّذِي يُوَسْوِسُ فِي صُدُورِ النَّاسِ • مِنَ الْجِنَّةِ وَالنَّاسِ',
    source:'البخاري — ينفثُ في راحتيه ثم يمسح بهما جسده' },
  { id:14, cat:'sleep', name:'التسبيح قبل النوم', count:'33-33-34', target:100,
    ar:'سبحانَ الله (٣٣) • الحمدُ لله (٣٣) • الله أكبر (٣٤)',
    source:'البخاري ومسلم' },
  { id:15, cat:'sleep', name:'دعاء الكرب', count:1,
    ar:'لا إلهَ إلا الله العظيمُ الحليم، لا إلهَ إلا الله ربُّ العرشِ العظيم، لا إلهَ إلا الله ربُّ السمواتِ وربُّ الأرضِ وربُّ العرشِ الكريم',
    source:'البخاري ومسلم' },

  // ─── الصلاة ─────────────────────────────────────────────────────────────
  { id:16, cat:'prayer', name:'دعاء الاستفتاح', count:1,
    ar:'اللهم باعِدْ بيني وبين خطاياي كما باعدتَ بين المشرقِ والمغرب، اللهم نقِّني من خطاياي كما يُنقَّى الثوبُ الأبيضُ من الدنس، اللهم اغسلْ خطاياي بالماءِ والثلجِ والبرَد',
    source:'البخاري ومسلم' },
  { id:17, cat:'prayer', name:'دعاء الركوع', count:3,
    ar:'سبحانَ ربيَ العظيم',
    source:'مسلم' },
  { id:18, cat:'prayer', name:'دعاء السجود', count:3,
    ar:'سبحانَ ربيَ الأعلى',
    source:'مسلم' },
  { id:19, cat:'prayer', name:'التشهد', count:1,
    ar:'التحياتُ لله والصلواتُ والطيبات، السلامُ عليكَ أيها النبيُّ ورحمةُ اللهِ وبركاته، السلامُ علينا وعلى عبادِ الله الصالحين، أشهدُ أن لا إلهَ إلا الله وأشهدُ أن محمداً عبدُهُ ورسوله',
    source:'البخاري ومسلم' },
  { id:20, cat:'prayer', name:'الصلاة الإبراهيمية', count:1,
    ar:'اللهم صلِّ على محمد وعلى آل محمد، كما صليتَ على إبراهيمَ وعلى آل إبراهيم، إنكَ حميدٌ مجيد، وبارِكْ على محمد وعلى آل محمد، كما باركتَ على إبراهيمَ وعلى آل إبراهيم، إنكَ حميدٌ مجيد',
    source:'البخاري' },
  { id:21, cat:'prayer', name:'دعاء بعد التشهد', count:1,
    ar:'اللهم إني أعوذُ بكَ من عذابِ القبر، ومن عذابِ جهنم، ومن فتنةِ المحيا والممات، ومن شرِّ فتنةِ المسيحِ الدجال',
    source:'البخاري ومسلم' },

  // ─── قرآنية ─────────────────────────────────────────────────────────────
  { id:22, ref:[28, 24], cat:'quran', q:true, name:'دعاء موسى', count:1,
    ar:'رَبِّ إِنِّي لِمَا أَنزَلْتَ إِلَيَّ مِنْ خَيْرٍ فَقِيرٌ',
    source:'القصص ٢٤' },
  { id:23, ref:[21, 83], cat:'quran', q:true, name:'دعاء أيوب', count:1,
    ar:'أَنِّي مَسَّنِيَ الضُّرُّ وَأَنتَ أَرْحَمُ الرَّاحِمِينَ',
    source:'الأنبياء ٨٣' },
  { id:24, ref:[21, 87], cat:'quran', q:true, name:'دعاء يونس', count:1,
    ar:'لَّا إِلَٰهَ إِلَّا أَنتَ سُبْحَانَكَ إِنِّي كُنتُ مِنَ الظَّالِمِينَ',
    source:'الأنبياء ٨٧' },
  { id:25, ref:[2, 201], cat:'quran', q:true, name:'ربنا آتنا', count:1,
    ar:'رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ',
    source:'البقرة ٢٠١' },
  { id:26, ref:[3, 8], cat:'quran', q:true, name:'ربنا لا تزغ قلوبنا', count:1,
    ar:'رَبَّنَا لَا تُزِغْ قُلُوبَنَا بَعْدَ إِذْ هَدَيْتَنَا وَهَبْ لَنَا مِن لَّدُنكَ رَحْمَةً ۚ إِنَّكَ أَنتَ الْوَهَّابُ',
    source:'آل عمران ٨' },
  { id:27, ref:[14, 40], cat:'quran', q:true, name:'دعاء إبراهيم', count:1,
    ar:'رَبِّ اجْعَلْنِي مُقِيمَ الصَّلَاةِ وَمِن ذُرِّيَّتِي ۚ رَبَّنَا وَتَقَبَّلْ دُعَاءِ',
    source:'إبراهيم ٤٠' },

  // ─── يومية ──────────────────────────────────────────────────────────────
  { id:28, cat:'daily', name:'عند دخول البيت', count:1,
    ar:'اللهم إني أسألُكَ خيرَ المَوْلَج وخيرَ المَخرَج، بسمِ الله وَلَجنا وبسمِ الله خَرَجنا وعلى اللهِ ربِّنا توكَّلنا',
    source:'أبو داود' },
  { id:29, cat:'daily', name:'عند الأكل', count:1,
    ar:'بسمِ الله وعلى بركةِ الله',
    source:'أبو داود' },
  { id:30, cat:'daily', name:'عند الخروج', count:1,
    ar:'بسمِ الله، توكلتُ على الله، ولا حولَ ولا قوةَ إلا بالله',
    source:'أبو داود والترمذي' },
  { id:31, cat:'daily', name:'دعاء السفر', count:1,
    ar:'اللهُ أكبر، اللهُ أكبر، اللهُ أكبر، سبحانَ الذي سخَّرَ لنا هذا وما كنَّا له مقرنين وإنا إلى ربِّنا لمنقلبون، اللهم إنا نسألُكَ في سفرِنا هذا البِرَّ والتقوى، ومن العملِ ما ترضى، اللهم هوِّنْ علينا سفرَنا هذا واطوِ عنَّا بُعدَه',
    source:'مسلم' },
  { id:32, cat:'daily', name:'دعاء الاستخارة', count:1,
    ar:'اللهم إني أستخيرُكَ بعلمِكَ وأستقدِرُكَ بقدرتِكَ وأسألُكَ من فضلِكَ العظيم، فإنكَ تقدِرُ ولا أقدِر وتعلمُ ولا أعلمُ وأنتَ علَّامُ الغيوب، اللهم إن كنتَ تعلمُ أن هذا الأمرَ خيرٌ لي في ديني ومعاشي وعاقبةِ أمري فاقدُرْهُ لي ويسِّرهُ لي ثم بارِكْ لي فيه، وإن كنتَ تعلمُ أن هذا الأمرَ شرٌّ لي في ديني ومعاشي وعاقبةِ أمري فاصرِفهُ عني واصرِفني عنه واقدُرْ ليَ الخيرَ حيثُ كان ثم أرضِني به',
    source:'البخاري' },

  // ─── مأثورة ─────────────────────────────────────────────────────────────
  { id:33, cat:'special', name:'دعاء الهمّ والحزن', count:1,
    ar:'اللهم إني عبدُكَ وابنُ عبدِكَ وابنُ أَمَتِكَ، ناصيتي بيدِكَ، ماضٍ فيَّ حكمُكَ، عدلٌ فيَّ قضاؤُكَ، أسألُكَ بكلِّ اسمٍ هو لكَ سمَّيتَ به نفسَكَ أو أنزلتَه في كتابِكَ أو علَّمتَهُ أحداً من خلقِكَ أو استأثرتَ به في علمِ الغيبِ عندَكَ أن تجعلَ القرآنَ ربيعَ قلبي ونورَ صدري وجلاءَ حزني وذهابَ همِّي',
    source:'أحمد — صحيح' },
  { id:34, cat:'special', name:'حسبي الله', count:7,
    ar:'حسبيَ اللهُ لا إلهَ إلا هو عليهِ توكَّلتُ وهو ربُّ العرشِ العظيم',
    source:'أبو داود — من قالها ٧ مرات صباحاً ومساءً كفاه الله ما أهمَّه' },
  { id:35, cat:'special', name:'لا إله إلا الله', count:100,
    ar:'لا إلهَ إلا الله وحدَه لا شريكَ له، له الملكُ وله الحمدُ وهو على كلِّ شيءٍ قدير',
    source:'البخاري ومسلم — أفضل الذكر' },
  { id:36, cat:'special', name:'دعاء رفع البلاء', count:1,
    ar:'اللهم لا سهلَ إلا ما جعلتَه سهلاً وأنتَ تجعلُ الحزنَ إن شئتَ سهلاً',
    source:'ابن حبان — صحيح' },
];

// عدّادات الأذكار تُحفظ لليوم الحالي (بالتوقيت المحلي) وتُصفَّر بعد منتصف الليل
const COUNTERS_KEY = 'nq_adhkar_counters';
function localDay(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function loadCounters() {
  try {
    const saved = JSON.parse(localStorage.getItem(COUNTERS_KEY) || 'null');
    if (saved && saved.date === localDay() && saved.counts && typeof saved.counts === 'object') return saved.counts;
  } catch {}
  return {};
}
function saveCounters(counts) {
  try { localStorage.setItem(COUNTERS_KEY, JSON.stringify({ date: localDay(), counts })); } catch {}
}

// النص المطبَّع مسبقاً للبحث
const ADHKAR_INDEX = ADHKAR.map(d => ({
  id: d.id,
  text: normalizeArabic(`${d.name} ${d.ar} ${d.source || ''}`),
}));


// Fill a translated template with React nodes: rich('أتممت {a} من {b}', { a: <b>…</b> })
function rich(str, nodes) {
  return str.split(/\{(\w+)\}/).map((part, i) => (i % 2 ? <span key={i}>{nodes[part]}</span> : part));
}

const LONG = 240; // نصوص أطول من هذا تُطوى حتى يطلب القارئ قراءتها كاملة
const RING = 2 * Math.PI * 27;

function DhikrCard({ dhikr, cnt, expanded, onToggle, onInc, onReset, onCopy, copied, showCat }) {
  const tr = useTr();
  const name = tr(dhikr.name);
  const maxCount = typeof dhikr.count === 'number' ? dhikr.count : (dhikr.target || null);
  const done = !!(maxCount && cnt >= maxCount);
  const long = dhikr.ar.length > LONG;
  const clamp = long && !expanded;
  const frac = maxCount ? Math.min(1, cnt / maxCount) : 0;
  const reps = typeof dhikr.count === 'number' ? (dhikr.count > 1 ? tr('{n} مرات', { n: toAr(dhikr.count) }) : tr('مرة واحدة')) : toAr(dhikr.count);
  // Source: Arabic as written; elsewhere the hadith collection is translated and Quran refs read "Surah Al-Baqarah 2:255"
  const source = dhikr.hisn ? [tr('حصن المسلم'), dhikr.source].filter(Boolean).join(' · ')
    : tr.lang === 'ar' || !dhikr.ref
    ? (tr.lang === 'ar' ? `${dhikr.cat === 'quran' || dhikr.id === 8 ? 'سورة ' : ''}${dhikr.source}` : tr(dhikr.source))
    : `${tr('سورة')} ${surahName(dhikr.ref[0], tr.lang)} ${num(dhikr.ref[0], tr.lang)}:${num(dhikr.ref[1], tr.lang)}`;
  const cat = CATEGORIES.find(c => c.id === dhikr.cat);
  return (
    <article className={`nq-card ${styles.card} ${done ? styles.done : ''}`} aria-labelledby={`dh-${dhikr.id}`}>
      <header className={styles.cardHead}>
        <h3 id={`dh-${dhikr.id}`} className={styles.name}>{name}</h3>
        <div className={styles.meta}>
          {showCat && cat && <span className="nq-pill"><Icon name={cat.icon} />{tr(cat.name)}</span>}
          <span className={`nq-pill ${styles.reps}`}>{dhikr.q ? tr('من القرآن الكريم') : tr('التكرار')} · {reps}</span>
        </div>
      </header>

      <p id={`dt-${dhikr.id}`} className={`${dhikr.q ? styles.quran : styles.text} ${clamp ? styles.clamp : ''}`} lang="ar" dir="rtl">{dhikr.ar}</p>
      {long && (
        <button type="button" className={styles.more} onClick={onToggle} aria-expanded={expanded} aria-controls={`dt-${dhikr.id}`}>
          {expanded ? tr('إخفاء') : tr('اقرأ النص كاملاً')}<Icon name="chev" className={expanded ? styles.up : ''} />
        </button>
      )}

      <footer className={styles.foot}>
        <button type="button" className={styles.counter} onClick={() => !done && onInc()} aria-disabled={done}
          aria-label={done ? tr('{name}: اكتمل العدد', { name }) : tr('عدّ {name}: {cnt} من {max}', { name, cnt: toAr(cnt), max: toAr(maxCount) })}>
          <svg className={styles.ringSvg} viewBox="0 0 64 64" aria-hidden="true">
            <circle cx="32" cy="32" r="27" className={styles.ringBg} />
            <circle cx="32" cy="32" r="27" className={styles.ringFill}
              style={{ strokeDasharray: RING, strokeDashoffset: RING * (1 - frac) }} />
          </svg>
          {done ? <Icon name="check" className={styles.cIco} /> : <b className="nq-num">{toAr(cnt)}</b>}
        </button>
        <div className={styles.cInfo}>
          <b>{done ? tr('اكتمل، تقبّل الله') : cnt > 0 ? tr('{cnt} من {max}', { cnt: toAr(cnt), max: toAr(maxCount) }) : tr('اضغط الدائرة للعدّ')}</b>
          {(dhikr.source || dhikr.hisn) && <span className={styles.src}>{source}</span>}
        </div>
        <div className={styles.acts}>
          {cnt > 0 && (
            <button type="button" className="nq-ibtn" onClick={onReset} aria-label={tr('إعادة عدّ {name}', { name })} title={tr('إعادة العدّ')}>
              <Icon name="repeat" />
            </button>
          )}
          <button type="button" className={`nq-ibtn ${copied ? styles.copied : ''}`} onClick={onCopy}
            aria-label={copied ? tr('تم النسخ') : tr('نسخ {name}', { name })} title={copied ? tr('تم النسخ') : tr('نسخ النص')}>
            <Icon name={copied ? 'check' : 'copy'} />
          </button>
        </div>
      </footer>
    </article>
  );
}

export default function AdhkarPage() {
  const tr = useTr();
  // ?cat=morning|evening|sleep… (the app's adhkar widget)
  const [params, setParams] = useSearchParams();
  const openId = params.get('hisn') || '';           // a chapter of «حصن المسلم» (?hisn=27)
  const [activeCategory, setActiveCategory] = useState(() => {
    if (openId) return 'hisn';
    try { const c = new URLSearchParams(window.location.search).get('cat'); if (c && CATEGORIES.some(x => x.id === c)) return c; } catch {}
    return 'morning';
  });
  const [search, setSearch] = useState('');
  const searching = !!search.trim();
  const hisn = useHisn(activeCategory === 'hisn' || searching || !!openId);
  const hisnIdx = useMemo(() => hisnSearchIndex(hisn), [hisn]);
  const openCh = hisn && openId ? hisn.byId.get(openId) || null : null;
  const openChapter = (id) => {
    const next = new URLSearchParams(params);
    if (id) next.set('hisn', String(id)); else next.delete('hisn');
    setParams(next);
    setSearch('');
    try { window.scrollTo({ top: 0 }); } catch {}
  };
  const [expanded, setExpanded] = useState(null);
  const [counters, setCounters] = useState(loadCounters);
  const [counterDay, setCounterDay] = useState(localDay);

  // تصفير العدّادات عند تغيّر اليوم (الصفحة مفتوحة بعد منتصف الليل)
  useEffect(() => {
    const iv = setInterval(() => {
      const today = localDay();
      if (today !== counterDay) { setCounterDay(today); setCounters({}); }
    }, 60000);
    return () => clearInterval(iv);
  }, [counterDay]);

  useEffect(() => { saveCounters(counters); }, [counters]);
  const [copied, setCopied] = useState(null);

  const filtered = useMemo(() => {
    const q = normalizeArabic(search).replace(/\s+/g, ' ').trim();
    if (q) {
      // البحث يشمل كل الأقسام ولا يتأثر بالتشكيل — وبلغة الواجهة يشمل أيضاً الاسم المترجم للذكر وقسمه
      const ids = new Set(ADHKAR_INDEX.filter(x => x.text.replace(/\s+/g, ' ').includes(q)).map(x => x.id));
      if (tr.lang !== 'ar') {
        const lq = search.trim().toLocaleLowerCase();
        for (const d of ADHKAR) {
          const cat = CATEGORIES.find(c => c.id === d.cat);
          if (`${tr(d.name)} ${cat ? tr(cat.name) : ''}`.toLocaleLowerCase().includes(lq)) ids.add(d.id);
        }
      }
      const out = ADHKAR.filter(d => ids.has(d.id));
      // and the whole of «حصن المسلم»: a chapter whose title matches brings all its adhkar
      const lq = search.trim().toLocaleLowerCase();
      for (const x of hisnIdx) {
        const titleHit = x.titleAr.includes(q) || (tr.lang !== 'ar' && x.titles.includes(lq));
        const cards = hisnCards(x.ch, tr.lang);
        cards.forEach((c, i) => { if (titleHit || x.items[i].includes(q)) out.push(c); });
      }
      return out;
    }
    if (activeCategory === 'hisn') return openCh ? hisnCards(openCh, tr.lang) : [];
    return activeCategory === 'all' ? ADHKAR : ADHKAR.filter(d => d.cat === activeCategory);
  }, [activeCategory, search, tr.lang, hisnIdx, openCh]); // eslint-disable-line

  function increment(id) {
    setCounters(prev => ({ ...prev, [id]: (prev[id] || 0) + 1 }));
  }

  function reset(id) {
    setCounters(prev => { const n = {...prev}; delete n[id]; return n; });
  }

  function copyDhikr(id, text) {
    try {
      navigator.clipboard.writeText(text).then(() => {
        setCopied(id);
        setTimeout(() => setCopied(null), 2000);
      }).catch(() => {});
    } catch {}
  }

  const activeCat = CATEGORIES.find(c => c.id === activeCategory);
  const isDone = d => {
    const max = typeof d.count === 'number' ? d.count : (d.target || null);
    return !!(max && (counters[d.id] || 0) >= max);
  };
  const doneCount = filtered.filter(isDone).length;
  const hisnIndex = activeCategory === 'hisn' && !searching && !openCh;

  return (
    <div className={styles.page}>
      <PageHero
        eyebrow={tr('حصن المسلم')}
        title={tr('الأذكار والأدعية')}
        ayah="أَلَا بِذِكْرِ ٱللَّهِ تَطْمَئِنُّ ٱلْقُلُوبُ"
        ayahRef={tr.lang === 'ar' || tr.lang === 'ur' ? 'سورة الرعد · ٢٨'
          : <><bdi lang="ar">سورة الرعد · ٢٨</bdi> · <bdi>{surahName(13, tr.lang)} 13:28</bdi></>}
        sub={tr('أذكار الصباح والمساء والنوم والصلاة، وأدعية من القرآن والسنّة، وكتاب «حصن المسلم» كاملاً، مع عدّاد يحفظ تقدّمك لليوم.')}
      />

      <div className={`nq-wrap ${styles.wrap}`}>
        <div className={styles.tools}>
          <label className={`nq-input ${styles.search}`}>
            <Icon name="search" />
            <span className="nq-sr">{tr('ابحث في الأذكار')}</span>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder={tr('ابحث في الأذكار والأدعية…')} dir={tr.dir} type="search" />
            {search && (
              <button type="button" className={styles.clear} onClick={() => setSearch('')} aria-label={tr('مسح البحث')}><Icon name="x" /></button>
            )}
          </label>
          <div className={styles.tabs} role="group" aria-label={tr('أقسام الأذكار')}>
            {CATEGORIES.map(cat => {
              const n = cat.id === 'all' ? ADHKAR.length : cat.id === 'hisn' ? (hisn ? hisn.chapters.reduce((a, c) => a + c.items.length, 0) : 267)
                : ADHKAR.filter(d => d.cat === cat.id).length;
              const on = activeCategory === cat.id && !searching;
              return (
                <button key={cat.id} type="button" className={`${styles.tab} ${on ? styles.tabOn : ''}`}
                  aria-pressed={on} onClick={() => { setActiveCategory(cat.id); setSearch(''); if (openId) openChapter(null); }}>
                  <Icon name={cat.icon} />
                  <span>{tr(cat.name)}</span>
                  <small className="nq-num">{toAr(n)}</small>
                </button>
              );
            })}
          </div>
        </div>

        {hisnIndex ? (
          <HisnIndex hisn={hisn} tr={tr} onOpen={openChapter} />
        ) : (<>
        {activeCategory === 'hisn' && openCh && !searching && (
          <button type="button" className={`nq-btn ghost sm ${styles.hisnBack}`} onClick={() => openChapter(null)}>
            <Icon name="back" style={tr.dir === 'ltr' ? { transform: 'scaleX(-1)' } : undefined} />{tr('أبواب حصن المسلم')}
          </button>
        )}
        <div className={styles.catHead} aria-live="polite">
          <Badge8 icon={searching ? 'search' : activeCat?.icon} size={58} />
          <div className={styles.catText}>
            <h2 className={styles.catName}>{searching ? tr('نتائج البحث') : openCh ? hisnTitle(openCh, tr.lang) : tr(activeCat?.name || '')}</h2>
            <span className={styles.catCount}>{filtered.length === 1 ? tr('{n} ذكر', { n: toAr(1) }) : tr('{n} من الأذكار والأدعية', { n: toAr(filtered.length) })}</span>
          </div>
          {filtered.length > 0 && (
            <div className={styles.catProg}>
              <span>{rich(tr('أتممت {done} من {total} اليوم'), {
                done: <b className="nq-num">{toAr(doneCount)}</b>,
                total: <b className="nq-num">{toAr(filtered.length)}</b>,
              })}</span>
              <span className={styles.bar} aria-hidden="true"><i style={{ width: `${(doneCount / filtered.length) * 100}%` }} /></span>
            </div>
          )}
        </div>

        {filtered.length === 0 && activeCategory === 'hisn' && !searching ? (
          <p className={styles.tip} role="status">{tr('لحظة…')}</p>
        ) : filtered.length === 0 ? (
          <div className={`nq-card ${styles.empty}`}>
            <Badge8 icon="search" size={64} />
            <p>{tr('لا توجد نتائج مطابقة. جرّب كلمة أخرى.')}</p>
            <button type="button" className="nq-btn ghost sm" onClick={() => setSearch('')}>{tr('مسح البحث')}</button>
          </div>
        ) : (
          <div className={styles.list}>
            {filtered.map(dhikr => (
              <DhikrCard key={dhikr.id} dhikr={dhikr} cnt={counters[dhikr.id] || 0}
                expanded={expanded === dhikr.id}
                onToggle={() => setExpanded(expanded === dhikr.id ? null : dhikr.id)}
                onInc={() => increment(dhikr.id)} onReset={() => reset(dhikr.id)}
                onCopy={() => copyDhikr(dhikr.id, dhikr.ar)} copied={copied === dhikr.id}
                showCat={searching || activeCategory === 'all'} />
            ))}
          </div>
        )}
        {openCh && !searching && <HisnNext hisn={hisn} ch={openCh} tr={tr} onOpen={openChapter} />}
        </>)}

        <p className={styles.tip}><Icon name="timer" />{tr('تُحفظ العدّادات على جهازك لليوم الحالي وتبدأ من جديد بعد منتصف الليل.')}</p>
      </div>
    </div>
  );
}

// The index of «حصن المسلم»: its chapters by occasion, each a button that opens it.
function HisnIndex({ hisn, tr, onOpen }) {
  if (!hisn) return <p className={styles.tip} role="status">{tr('لحظة…')}</p>;
  const total = hisn.chapters.reduce((a, c) => a + c.items.length, 0);
  return (
    <div className={styles.hisn}>
      <div className={styles.catHead}>
        <Badge8 icon="book" size={58} />
        <div className={styles.catText}>
          <h2 className={styles.catName}>{tr('حصن المسلم كاملاً')}</h2>
          <span className={styles.catCount}>{tr('{c} باباً و{n} ذكراً من الكتاب والسنّة', { c: toAr(hisn.chapters.length), n: toAr(total) })}</span>
        </div>
      </div>
      {hisn.groups.map(g => {
        const meta = HISN_GROUPS[g.id] || HISN_GROUPS.added;
        return (
          <section key={g.id} className={styles.hisnSec} aria-labelledby={`hg-${g.id}`}>
            <h3 id={`hg-${g.id}`} className={styles.hisnHead}><Icon name={meta.icon} />{tr(meta.name)}</h3>
            <ul className={styles.hisnList}>
              {g.chapters.map(ch => (
                <li key={ch.id}>
                  <button type="button" className={styles.hisnItem} onClick={() => onOpen(ch.id)}>
                    <span className={`nq-num ${styles.hisnNum}`}>{toAr(ch.n || '')}</span>
                    <span className={styles.hisnTitle}>{hisnTitle(ch, tr.lang)}</span>
                    <small className="nq-num">{toAr(ch.items.length)}</small>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <p className={styles.tip}><Icon name="book" />{tr('من كتاب «حصن المسلم» للشيخ سعيد بن علي بن وهف القحطاني رحمه الله.')}</p>
    </div>
  );
}

// Previous / next chapter at the end of an open one.
function HisnNext({ hisn, ch, tr, onOpen }) {
  const order = hisn.groups.flatMap(g => g.chapters);
  const i = order.findIndex(c => c.id === ch.id);
  const prev = i > 0 ? order[i - 1] : null, next = i >= 0 && i < order.length - 1 ? order[i + 1] : null;
  return (
    <nav className={styles.hisnNav} aria-label={tr('أبواب حصن المسلم')}>
      {prev ? <button type="button" className="nq-btn ghost sm" onClick={() => onOpen(prev.id)}>{tr('السابق')}: {hisnTitle(prev, tr.lang)}</button> : <span />}
      {next && <button type="button" className="nq-btn ghost sm" onClick={() => onOpen(next.id)}>{tr('التالي')}: {hisnTitle(next, tr.lang)}</button>}
    </nav>
  );
}
