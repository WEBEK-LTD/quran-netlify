// ─── «حمّل التطبيق» (/app): the phone app on the stores ──────────────────────
// Website only (inside the app it sends you home). /app?go=1 is what the QR code opens:
// on an iPhone / iPad it goes straight to the App Store, on Android to Google Play.
// Keep the feature list true to the app (docs/APP.md §2–§5, §10).
import { useEffect } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { PageHero, Icon, Badge8, Pattern } from '../components/ornaments/Ornaments';
import StoreBadges from '../components/StoreBadges';
import { APP_STORE_URL, PLAY_STORE_URL } from '../appStores';
import { isNative } from '../native/platform';
import { rich } from './legal/LegalDoc';
import { useTr } from '../l10n';
import styles from './AppPage.module.css';

const SHOTS = [
  ['01-home', 'الصفحة الرئيسية'],
  ['02-mushaf', 'المصحف'],
  ['03-listen', 'التلاوات'],
  ['04-tafsir', 'التفسير'],
  ['05-prayer', 'مواقيت الصلاة والأذان'],
  ['06-qibla', 'القبلة'],
  ['07-tadhkira', 'تذكرة اليوم'],
  ['08-room', 'الغرف الصوتية'],
];

const FEATURES = [
  ['bell', 'الأذان في وقته', 'يُرفع الأذان كاملاً في وقت كل صلاة حتى والتطبيق مغلق، مع أذان خاص للفجر، وتختار المؤذّن وتذكيراً قبل الأذان.'],
  ['grid', 'ودجات للشاشة الرئيسية', 'مواقيت الصلاة وآية اليوم والمسبحة والأذكار والتقويم الهجري والختمة على شاشة جوالك، دون أن تفتح التطبيق.'],
  ['play', 'التلاوة والشاشة مقفلة', 'استمع إلى التلاوات والإذاعات والجوال في جيبك، وتحكّم فيها من شاشة القفل.'],
  ['book', 'القرآن بدون إنترنت', 'نص المصحف كاملاً والتفسير الميسّر محفوظان داخل التطبيق، فتقرأ في أي مكان ولو بلا اتصال.'],
  ['compass', 'بوصلة القبلة', 'تتجه البوصلة نحو الكعبة المشرفة بحسّاسات جوالك، أينما كنت.'],
  ['sun', 'آية اليوم', 'تصلك آية كل صباح إشعاراً في الوقت الذي تختاره.'],
  ['mic', 'الغرف الصوتية والمجتمع', 'دروس وحلقات مباشرة تستمع إليها وتشارك فيها، ومجتمع للتواصل، لمن أتمّ ١٣ سنة.'],
  ['users', 'حساب واحد في كل مكان', 'سجّل الدخول بالحساب نفسه في الموقع والتطبيق، فيبقى تقدّمك وحفظك ومفضلتك معك.'],
];

function storeForDevice() {
  try {
    const ua = navigator.userAgent || '';
    if (/Android/i.test(ua)) return PLAY_STORE_URL;
    if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return APP_STORE_URL;
  } catch { /* no navigator */ }
  return null;
}

export default function AppPage() {
  const tr = useTr();
  const { search } = useLocation();
  const native = isNative();
  const shotLang = tr.lang === 'ar' || tr.lang === 'ur' ? 'ar' : 'en';

  useEffect(() => {
    if (native || !new URLSearchParams(search).has('go')) return;
    const url = storeForDevice();
    if (url) window.location.replace(url);
  }, [native, search]);

  useEffect(() => {
    const old = document.title;
    document.title = `${tr('حمّل تطبيق نور القرآن')} | ${tr('نور القرآن')}`;
    return () => { document.title = old; };
  }, [tr]);

  if (native) return <Navigate to="/" replace />;

  const faq = [
    [tr('هل التطبيق مجاني؟'), tr('نعم، مجاني بالكامل لوجه الله، بلا إعلانات ولا اشتراكات ولا مشتريات داخل التطبيق.')],
    [tr('هل أحتاج إلى حساب؟'), tr('لا، تستطيع استخدام التطبيق دون حساب. وإنشاء الحساب اختياري، ويفيدك في حفظ تقدّمك ومزامنته بين الموقع وأجهزتك.')],
    [tr('هل يعمل الأذان والتطبيق مغلق؟'), tr('نعم، تُجدول تنبيهات الأذان على جهازك نفسه، فتعمل والتطبيق مغلق ودون إنترنت. وعلى Android اسمح للتطبيق بالمنبّهات الدقيقة ليُرفع الأذان في الدقيقة نفسها.')],
    [tr('ماذا عن خصوصيتي؟'), rich(tr('لا نبيع بياناتك ولا نعرض إعلانات، وتُحسب مواقيت الصلاة على جهازك. التفاصيل في {privacy}.'), {
      privacy: <Link to="/privacy" className={styles.link}>{tr('سياسة الخصوصية')}</Link>,
    })],
  ];

  return (
    <div className={styles.page}>
      <PageHero eyebrow={tr('تطبيق نور القرآن')} title={tr('حمّل تطبيق نور القرآن')}
        sub={tr('المصحف والتلاوات ومواقيت الصلاة مع الأذان والقبلة والأذكار في جوالك. مجاني بالكامل لوجه الله، بلا إعلانات ولا اشتراكات.')}>
        <StoreBadges className={styles.heroBadges} />
      </PageHero>

      <div className={`nq-wrap ${styles.wrap}`}>
        <section className={`nq-card ${styles.qr}`} aria-labelledby="app-qr">
          <Pattern />
          <img className={styles.qrImg} src="/brand/app-qr.svg" width="148" height="148" alt={tr('رمز QR لتحميل التطبيق')} />
          <div className={styles.qrText}>
            <h2 id="app-qr">{tr('امسح الرمز بكاميرا جوالك')}</h2>
            <p>{tr('يفتح لك متجر التطبيقات المناسب لجهازك مباشرة: App Store على iPhone وiPad، وGoogle Play على Android.')}</p>
          </div>
        </section>

        <section className={styles.sec} aria-labelledby="app-shots">
          <h2 id="app-shots" className={styles.title}>{tr('من داخل التطبيق')}</h2>
          <ul className={styles.shots}>
            {SHOTS.map(([file, cap]) => (
              <li key={file}>
                <figure>
                  <img src={`/app-shots/${shotLang}/${file}.webp`} width="480" height="1044" loading="lazy" decoding="async" alt={tr(cap)} />
                  <figcaption>{tr(cap)}</figcaption>
                </figure>
              </li>
            ))}
          </ul>
        </section>

        <section className={styles.sec} aria-labelledby="app-more">
          <h2 id="app-more" className={styles.title}>{tr('ما يضيفه التطبيق')}</h2>
          <p className={styles.lead}>{tr('كل ما في الموقع موجود في التطبيق، ويزيد عليه ما يحتاج إلى جوالك:')}</p>
          <div className={styles.grid}>
            {FEATURES.map(([icon, title, desc]) => (
              <div key={title} className={`nq-card ${styles.card}`}>
                <Badge8 icon={icon} size={52} />
                <div className={styles.cText}><b>{tr(title)}</b><small>{tr(desc)}</small></div>
              </div>
            ))}
          </div>
        </section>

        <section className={styles.sec} aria-labelledby="app-req">
          <h2 id="app-req" className={styles.title}>{tr('الأجهزة المدعومة')}</h2>
          <div className={styles.req}>
            <div className="nq-card"><Icon name="phone" /><span><b>iPhone · iPad</b><small>{tr('نظام iOS 17 أو أحدث')}</small></span></div>
            <div className="nq-card"><Icon name="phone" /><span><b>Android</b><small>{tr('الإصدار 7.0 أو أحدث')}</small></span></div>
          </div>
        </section>

        <section className={styles.sec} aria-labelledby="app-faq">
          <h2 id="app-faq" className={styles.title}>{tr('أسئلة شائعة')}</h2>
          <div className={styles.faq}>
            {faq.map(([q, a]) => (
              <details key={q} className="nq-card">
                <summary>{q}<Icon name="plus" /></summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className={`nq-card ${styles.end}`}>
          <Pattern />
          <Badge8 icon="download" size={60} />
          <h2>{tr('ابدأ الآن، مجاناً')}</h2>
          <StoreBadges />
        </section>
      </div>
    </div>
  );
}
