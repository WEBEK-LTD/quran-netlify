// ─── إمساكية رمضان (/imsakiya) ───────────────────────────────────────────────
// Every day of the coming (or current) Ramadan for the visitor's city: imsak, Fajr, sunrise,
// Dhuhr, Asr, Maghrib (iftar), Isha and the fasting hours. Times come from the same source as
// the prayer page (api.aladhan.com, same method), or are calculated locally when offline.
// Ramadan's days follow Umm al-Qura with the member's adjustment. Printable.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHero, Icon } from '../components/ornaments/Ornaments';
import { hijriParts, hijriToDate, hijriMonthLength, hijriAdjustment } from '../hijri';
import { savedCity } from '../prayerToday';
import { onPrayChange } from '../prayerPrefs';
import { fetchMonthTimes, localTimes } from '../native/adhan/times';
import { fmtPrayerTime } from '../native/adhan/format';
import { useTr, num, intlLocale } from '../l10n';
import styles from './ImsakiyaPage.module.css';

const IMSAK_MIN = 10;   // the customary imsak: 10 minutes before the Fajr adhan
const ERA_H = { ar: 'هـ', en: 'AH', tr: 'H', fr: 'AH', ur: 'ھ', id: 'H' };
const toMin = hm => { const m = /^(\d{1,2}):(\d{2})/.exec(hm || ''); return m ? +m[1] * 60 + +m[2] : NaN; };
const fromMin = n => `${String(Math.floor(((n % 1440) + 1440) % 1440 / 60)).padStart(2, '0')}:${String(((n % 60) + 60) % 60).padStart(2, '0')}`;
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** The Ramadan to show: this year's while it lasts, otherwise the next one. */
function ramadanYear(adjust) {
  const h = hijriParts(new Date(), adjust);
  return h.m > 9 ? h.y + 1 : h.y;
}

export default function ImsakiyaPage() {
  const tr = useTr();
  const lang = tr.lang;
  const [city, setCity] = useState(savedCity);
  const [adjust, setAdjust] = useState(hijriAdjustment);
  const [hy, setHy] = useState(() => ramadanYear(hijriAdjustment()));
  const [remote, setRemote] = useState({});   // 'y-mo' → { day: times }

  useEffect(() => {
    const offPray = onPrayChange(() => setCity(savedCity()));
    const onAdj = () => setAdjust(hijriAdjustment());
    window.addEventListener('nq-hijri-change', onAdj);
    return () => { offPray(); window.removeEventListener('nq-hijri-change', onAdj); };
  }, []);

  const days = useMemo(() => {
    const len = hijriMonthLength(hy, 9);
    return Array.from({ length: len }, (_, i) => ({ hd: i + 1, date: hijriToDate(hy, 9, i + 1, adjust) }));
  }, [hy, adjust]);

  // the Gregorian months Ramadan spans, from api.aladhan.com (falls back to the local calculation)
  useEffect(() => {
    if (!city) return;
    let live = true;
    const months = [...new Set(days.map(d => `${d.date.getFullYear()}-${d.date.getMonth() + 1}`))];
    months.forEach(k => {
      const [y, mo] = k.split('-').map(Number);
      fetchMonthTimes(city, y, mo).then(t => { if (live && t) setRemote(r => ({ ...r, [`${k}@${city.lat},${city.lon},${city.method}`]: t })); });
    });
    return () => { live = false; };
  }, [city, days]);

  const rows = useMemo(() => {
    if (!city) return [];
    return days.map(({ hd, date }) => {
      const parts = { y: date.getFullYear(), mo: date.getMonth() + 1, d: date.getDate() };
      const r = remote[`${parts.y}-${parts.mo}@${city.lat},${city.lon},${city.method}`];
      const t = (r && r[parts.d]) || localTimes(city, parts);
      if (!t) return { hd, date, t: null };
      const fajr = toMin(t.Fajr), maghrib = toMin(t.Maghrib);
      return { hd, date, t, imsak: fromMin(fajr - IMSAK_MIN), hours: maghrib - fajr };
    });
  }, [city, days, remote]);

  const today = new Date();
  const todayRow = rows.find(r => sameDay(r.date, today));
  const fmtG = (d, o) => new Intl.DateTimeFormat(intlLocale(lang), o).format(d);
  const T = hm => fmtPrayerTime(hm, lang);
  const dur = m => (isFinite(m) ? tr('{h} س {m} د', { h: num(Math.floor(m / 60), lang), m: num(m % 60, lang) }) : '');
  const year = `${num(hy, lang)} ${ERA_H[lang] || ''}`.trim();
  const first = days[0] && days[0].date, last = days.length && days[days.length - 1].date;

  return (
    <div className={styles.page}>
      <PageHero eyebrow={tr('رمضان')} title={tr('إمساكية رمضان {year}', { year })}
        sub={first ? `${fmtG(first, { day: 'numeric', month: 'long' })} – ${fmtG(last, { day: 'numeric', month: 'long', year: 'numeric' })}${city ? ` · ${city.name || ''}` : ''}` : ''} />

      <div className={`nq-wrap ${styles.wrap}`}>
        <div className={styles.bar}>
          <div className={styles.year}>
            <button type="button" className="nq-ibtn" onClick={() => setHy(y => y - 1)} aria-label={tr('السنة السابقة')}><Icon name="chev" className={styles.prev} /></button>
            <b>{year}</b>
            <button type="button" className="nq-ibtn" onClick={() => setHy(y => y + 1)} aria-label={tr('السنة التالية')}><Icon name="chev" className={styles.next} /></button>
          </div>
          <div className={styles.actions}>
            <Link to="/prayer-times" className="nq-btn ghost sm"><Icon name="pin" />{city ? tr('تغيير المدينة') : tr('حدّد مدينتك')}</Link>
            {city && <button type="button" className="nq-btn ghost sm" onClick={() => window.print()}><Icon name="doc" />{tr('طباعة')}</button>}
          </div>
        </div>

        {!city && (
          <div className={`nq-card ${styles.empty}`}>
            <Icon name="pin" />
            <p>{tr('حدّد مدينتك من صفحة مواقيت الصلاة مرة واحدة، وتظهر إمساكية رمضان لمدينتك هنا.')}</p>
            <Link to="/prayer-times" className="nq-btn gold sm">{tr('حدّد مدينتك')}</Link>
          </div>
        )}

        {todayRow && todayRow.t && (
          <div className={styles.todayCards}>
            <div className={`nq-card ${styles.tcard}`}><small>{tr('اليوم {d} من رمضان', { d: num(todayRow.hd, lang) })}</small><b>{tr('الإمساك')}: {T(todayRow.imsak)}</b></div>
            <div className={`nq-card ${styles.tcard} ${styles.iftar}`}><small>{tr('الإفطار (المغرب)')}</small><b>{T(todayRow.t.Maghrib)}</b></div>
            <div className={`nq-card ${styles.tcard}`}><small>{tr('ساعات الصيام')}</small><b>{dur(todayRow.hours)}</b></div>
          </div>
        )}

        {city && (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{tr('رمضان')}</th><th>{tr('التاريخ')}</th>
                  <th className={styles.hl}>{tr('الإمساك')}</th><th>{tr('الفجر')}</th><th className={styles.opt}>{tr('الشروق')}</th>
                  <th className={styles.opt}>{tr('الظهر')}</th><th className={styles.opt}>{tr('العصر')}</th>
                  <th className={styles.hl}>{tr('المغرب')}</th><th className={styles.opt}>{tr('العشاء')}</th><th>{tr('ساعات الصيام')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.hd} className={`${sameDay(r.date, today) ? styles.now : ''} ${r.hd >= 21 && r.hd % 2 ? styles.odd : ''}`}>
                    <td><b>{num(r.hd, lang)}</b></td>
                    <td>{fmtG(r.date, { weekday: 'short', day: 'numeric', month: 'short' })}</td>
                    {r.t ? <>
                      <td className={styles.hl}>{T(r.imsak)}</td><td>{T(r.t.Fajr)}</td><td className={styles.opt}>{T(r.t.Sunrise)}</td>
                      <td className={styles.opt}>{T(r.t.Dhuhr)}</td><td className={styles.opt}>{T(r.t.Asr)}</td>
                      <td className={styles.hl}>{T(r.t.Maghrib)}</td><td className={styles.opt}>{T(r.t.Isha)}</td><td>{dur(r.hours)}</td>
                    </> : <td colSpan={8}>—</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <p className={styles.note}><Icon name="moon" />
          <span>{tr('الإمساك قبل أذان الفجر بعشر دقائق احتياطًا، ويبدأ الصيام من أذان الفجر. بداية الشهر بحسب تقويم أم القرى، وقد تختلف يومًا حسب رؤية الهلال في بلدك.')}{' '}
          <Link to="/calendar" className={styles.link}>{tr('التقويم الهجري')}</Link></span>
        </p>
      </div>
    </div>
  );
}
