// ─── «صلواتي اليوم» + «السنن الرواتب» — tick what you prayed ──────────────────
// Website and app (src/tracker.js, on the device only). In the app the widgets tick
// the same boxes; src/native/widgets.js merges both sides when the app opens.
import { useEffect, useState } from 'react';
import { useTr, num } from '../l10n';
import { getLang } from '../i18n';
import { SALAH, SUNNAH, getDay, toggle, onTracker, salahStreak, rawatibDone, dayKey } from '../tracker';
import { isNative } from '../native/platform';
import styles from './WorshipTracker.module.css';

const PRAYER_AR = { fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };
const RAKAT = { 1: 'ركعة أو أكثر', 2: 'ركعتان', 4: 'أربع ركعات' };

function daysLabel(n, tr) {
  const lang = getLang();
  if (lang === 'ar') {
    if (n === 1) return tr('يوم|days1');
    if (n === 2) return tr('يومين|days2');
    if (n >= 3 && n <= 10) return tr('{n} أيام', { n: num(n) });
  } else if (n === 1) return tr('يوم|days1');
  return tr('{n} يومًا', { n: num(n) });
}

export default function WorshipTracker() {
  const tr = useTr();
  const [key, setKey] = useState(dayKey);
  const [day, setDay] = useState(() => getDay(key));
  const [streak, setStreak] = useState(() => salahStreak());

  useEffect(() => {
    const refresh = () => { const k = dayKey(); setKey(k); setDay(getDay(k)); setStreak(salahStreak()); };
    const off = onTracker(refresh);
    const iv = setInterval(() => { if (dayKey() !== key) refresh(); }, 60000);
    const onVis = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { off(); clearInterval(iv); document.removeEventListener('visibilitychange', onVis); };
  }, [key]);

  const done = SALAH.filter(p => day.salah[p]).length;
  const rakat = rawatibDone(day);

  return (
    <section id="tracker" className={styles.wrap} aria-labelledby="wt-h">
      <div className={styles.head}>
        <span className="nq-eyebrow">{tr('متابعة الصلوات والسنن')}</span>
        <h2 id="wt-h" className="nq-h-sec">{tr('صلواتي اليوم')}</h2>
        <p className={styles.note}>{isNative() ? tr('تُحفظ على جهازك فقط، والويدجت يعلّم على نفس الخانات.') : tr('تُحفظ على جهازك فقط.|tracker')}</p>
      </div>

      <div className={`nq-card ${styles.card}`}>
        <div className={styles.row}>
          <span className={styles.sub}>{tr('اضغط على الصلاة بعد ما تصلّيها')}</span>
          <span className={styles.meta}>
            {tr('{n} من ٥', { n: num(done) })}
            {streak > 0 && <> · {tr('السلسلة: {d}', { d: daysLabel(streak, tr) })}</>}
          </span>
        </div>
        <div className={styles.five} role="group" aria-label={tr('صلواتي اليوم')}>
          {SALAH.map(p => {
            const on = !!day.salah[p];
            return (
              <button key={p} type="button" className={`${styles.tick} ${on ? styles.on : ''}`} aria-pressed={on}
                onClick={() => toggle('salah', p, key)}>
                <span className={styles.dot} aria-hidden="true">{on ? '✓' : ''}</span>
                <span>{tr(PRAYER_AR[p])}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className={`nq-card ${styles.card}`}>
        <div className={styles.row}>
          <b className={styles.title}>{tr('السنن الرواتب اليوم')}</b>
          <span className={styles.meta}>{tr('{n} من ١٢ ركعة', { n: num(rakat) })}</span>
        </div>
        <div className={styles.sunan} role="group" aria-label={tr('السنن الرواتب اليوم')}>
          {SUNNAH.map(s => {
            const on = !!day.sunnah[s.key];
            return (
              <button key={s.key} type="button" className={`${styles.sunnah} ${on ? styles.on : ''}`} aria-pressed={on}
                onClick={() => toggle('sunnah', s.key, key)}>
                <span className={styles.dot} aria-hidden="true">{on ? '✓' : ''}</span>
                <span className={styles.sName}>{tr(s.name)}</span>
                <span className={styles.sRak}>{tr(RAKAT[s.rakat])}</span>
              </button>
            );
          })}
        </div>
        <p className={styles.hadith}>{tr('«من صلّى اثنتي عشرة ركعة في يوم وليلة بُني له بهن بيت في الجنة» · مسلم')}</p>
      </div>
    </section>
  );
}
