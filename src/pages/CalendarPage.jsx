// ─── التقويم الهجري والميلادي (/calendar) ────────────────────────────────────
// A whole year, Hijri or Gregorian, with both dates in every day, the Islamic occasions, the
// recommended fasting days (white days, Arafah, Ashura…) and the days not to fast. A day opens
// its details. Dates follow Umm al-Qura with the member's adjustment (Settings); the occasions
// and their texts come from src/data/occasions.js with the dashboard's corrections.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHero, Icon } from '../components/ornaments/Ornaments';
import { hijriParts, hijriToDate, hijriMonthLength, hijriMonthName, hijriAdjustment } from '../hijri';
import { dayInfo, yearOccasions, upcomingOccasions, occText } from '../calendar';
import { useOccasions } from '../content/occasions';
import { useTr, num, intlLocale } from '../l10n';
import styles from './CalendarPage.module.css';

const ERA_H = { ar: 'هـ', en: 'AH', tr: 'H', fr: 'AH', ur: 'ھ', id: 'H' };
const ERA_G = { ar: 'م', en: '', tr: '', fr: '', ur: 'ء', id: 'M' };
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
// first day of the week: Saturday in Arabic and Urdu, Sunday in English, Monday otherwise
const weekStart = lang => (lang === 'ar' || lang === 'ur' ? 6 : lang === 'en' ? 0 : 1);

function useAdjust() {
  const [adj, setAdj] = useState(hijriAdjustment);
  useEffect(() => {
    const on = () => setAdj(hijriAdjustment());
    window.addEventListener('nq-hijri-change', on);
    return () => window.removeEventListener('nq-hijri-change', on);
  }, []);
  return adj;
}

export default function CalendarPage() {
  const tr = useTr();
  const lang = tr.lang;
  const list = useOccasions() || [];
  const adjust = useAdjust();
  const today = useMemo(() => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); }, []);
  const todayH = hijriParts(today, adjust);
  const [mode, setMode] = useState('hijri');
  const [hy, setHy] = useState(todayH.y);
  const [gy, setGy] = useState(today.getFullYear());
  const [open, setOpen] = useState(null);       // Date of the day whose details are shown

  useEffect(() => {
    const old = document.title;
    document.title = `${tr('التقويم الهجري والميلادي')} | ${tr('نور القرآن')}`;
    return () => { document.title = old; };
  }, [tr]);

  const fmtG = (d, o = { day: 'numeric', month: 'long', year: 'numeric' }) => d.toLocaleDateString(intlLocale(lang), o);
  const fmtH = (h, year = true) => `${num(h.d, lang)} ${hijriMonthName(h.m, lang)}${year ? ` ${num(h.y, lang)} ${ERA_H[lang] || ''}` : ''}`;
  const yearLabel = mode === 'hijri' ? `${num(hy, lang)} ${ERA_H[lang] || ''}` : `${num(gy, lang)} ${ERA_G[lang] || ''}`.trim();

  // the months of the year shown: [{ key, title, sub, days: [Date] }]
  const months = useMemo(() => {
    const out = [];
    for (let m = 1; m <= 12; m++) {
      if (mode === 'hijri') {
        const first = hijriToDate(hy, m, 1, adjust);
        const len = hijriMonthLength(hy, m);
        const last = addDays(first, len - 1);
        const g1 = fmtG(first, { month: 'long' }), g2 = fmtG(last, { month: 'long', year: 'numeric' });
        out.push({ key: `h${m}`, title: hijriMonthName(m, lang), sub: g1 === fmtG(last, { month: 'long' }) ? g2 : `${g1} – ${g2}`, days: Array.from({ length: len }, (_, i) => addDays(first, i)) });
      } else {
        const first = new Date(gy, m - 1, 1);
        const len = new Date(gy, m, 0).getDate();
        const h1 = hijriParts(first, adjust), h2 = hijriParts(new Date(gy, m - 1, len), adjust);
        const sub = h1.m === h2.m ? `${hijriMonthName(h1.m, lang)} ${num(h1.y, lang)}` : `${hijriMonthName(h1.m, lang)} – ${hijriMonthName(h2.m, lang)} ${num(h2.y, lang)}`;
        out.push({ key: `g${m}`, title: fmtG(first, { month: 'long' }), sub, days: Array.from({ length: len }, (_, i) => new Date(gy, m - 1, i + 1)) });
      }
    }
    return out;
  }, [mode, hy, gy, adjust, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  // the occasions of the year shown
  const occ = useMemo(() => {
    if (mode === 'hijri') return yearOccasions(hy, list, adjust);
    return [...yearOccasions(hijriParts(new Date(gy, 0, 1), adjust).y, list, adjust), ...yearOccasions(hijriParts(new Date(gy, 11, 31), adjust).y, list, adjust)]
      .filter((x, i, a) => x.date.getFullYear() === gy && a.findIndex(y => y.o.id === x.o.id && +y.date === +x.date) === i);
  }, [mode, hy, gy, list, adjust]);

  const next = useMemo(() => upcomingOccasions(today, list, { count: 1, adjust, kinds: ['eid', 'season', 'fast'] })[0], [today, list, adjust]);
  const weekdays = useMemo(() => {
    const ws = weekStart(lang);
    return Array.from({ length: 7 }, (_, i) => fmtG(new Date(2024, 0, 7 + ((ws + i) % 7)), { weekday: 'short' }));   // 7 Jan 2024 = Sunday
  }, [lang]); // eslint-disable-line react-hooks/exhaustive-deps

  const goToday = () => { setHy(todayH.y); setGy(today.getFullYear()); setTimeout(() => document.getElementById('cal-today')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50); };
  const step = n => (mode === 'hijri' ? setHy(y => y + n) : setGy(y => y + n));
  const inDaysText = n => (n === 0 ? tr('اليوم') : n === 1 ? tr('غدًا') : tr('بعد {n} يومًا', { n: num(n, lang) }));

  return (
    <div className={styles.page}>
      <PageHero eyebrow={tr('التقويم')} title={tr('التقويم الهجري والميلادي')}
        sub={`${fmtH(todayH)} · ${fmtG(today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`}>
        {next && <span className="nq-pill on"><Icon name="calendar" />{occText(next.o.name, lang)}: {inDaysText(next.inDays)}</span>}
      </PageHero>

      <div className={`nq-wrap ${styles.wrap}`}>
        <div className={styles.bar}>
          <div className="nq-seg" role="group" aria-label={tr('نوع التقويم')}>
            <button type="button" aria-pressed={mode === 'hijri'} onClick={() => setMode('hijri')}>{tr('السنة الهجرية')}</button>
            <button type="button" aria-pressed={mode === 'greg'} onClick={() => setMode('greg')}>{tr('السنة الميلادية')}</button>
          </div>
          <div className={styles.year}>
            <button type="button" className="nq-ibtn" onClick={() => step(-1)} aria-label={tr('السنة السابقة')}><Icon name="chev" className={styles.prev} /></button>
            <b aria-live="polite">{yearLabel}</b>
            <button type="button" className="nq-ibtn" onClick={() => step(1)} aria-label={tr('السنة التالية')}><Icon name="chev" className={styles.next} /></button>
          </div>
          <div className={styles.barEnd}>
            <Link to="/imsakiya" className="nq-btn ghost sm"><Icon name="moon" />{tr('إمساكية رمضان')}</Link>
            <button type="button" className="nq-btn ghost sm" onClick={goToday}><Icon name="pin" />{tr('اليوم')}</button>
          </div>
        </div>

        <section className={styles.sec} aria-labelledby="cal-occ">
          <h2 id="cal-occ" className={styles.title}>{tr('المناسبات في {y}', { y: yearLabel })}</h2>
          <ul className={styles.occList}>
            {occ.map(({ o, date, h, days }) => {
              const end = addDays(date, days - 1);
              const n = Math.round((date - today) / 86400000);
              const now = n <= 0 && end >= today;
              return (
                <li key={`${o.id}-${+date}`}>
                  <button type="button" className={`nq-card ${styles.occ} ${styles['k_' + o.kind] || ''} ${now ? styles.occNow : ''} ${end < today ? styles.occPast : ''}`} onClick={() => setOpen(date)}>
                    <span className={styles.occDate}><b>{num(h.d, lang)}</b><small>{hijriMonthName(h.m, lang)}</small></span>
                    <span className={styles.occText}>
                      <b>{occText(o.name, lang)}</b>
                      <small>{fmtG(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}{days > 1 ? ` – ${fmtG(end, { day: 'numeric', month: 'long' })}` : ''}</small>
                    </span>
                    <span className={styles.occWhen}>
                      {now ? tr('الآن') : n > 0 ? inDaysText(n) : tr('مضت')}
                      {o.fast === 'sunnah' && <i className={styles.tagFast}>{tr('صيام مستحب')}</i>}
                      {o.fast === 'forbidden' && <i className={styles.tagNo}>{tr('لا يُصام')}</i>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <Converter lang={lang} tr={tr} adjust={adjust} fmtH={fmtH} fmtG={fmtG} onOpen={setOpen} />

        <div className={styles.legend} aria-hidden="true">
          <span><i className={styles.lgOcc} />{tr('مناسبة')}</span>
          <span><i className={styles.lgFast} />{tr('صيام مستحب')}</span>
          <span><i className={styles.lgNo} />{tr('لا يُصام')}</span>
          <span><i className={styles.lgRam} />{tr('رمضان')}</span>
          <span><i className={styles.lgToday} />{tr('اليوم')}</span>
        </div>

        <div className={styles.months}>
          {months.map(mo => {
            const ws = weekStart(lang);
            const lead = (mo.days[0].getDay() - ws + 7) % 7;
            return (
              <section key={mo.key} className={`nq-card ${styles.month}`} aria-label={`${mo.title} — ${mo.sub}`}>
                <header><h3>{mo.title}</h3><small>{mo.sub}</small></header>
                <div className={styles.grid} role="grid">
                  {weekdays.map(w => <span key={w} className={styles.wd} role="columnheader">{w}</span>)}
                  {Array.from({ length: lead }, (_, i) => <span key={`e${i}`} />)}
                  {mo.days.map(d => {
                    const info = dayInfo(d, list, adjust);
                    const isToday = sameDay(d, today);
                    const special = info.fast === 'sunnah' && info.reasons.some(r => r !== 'fast-monday' && r !== 'fast-thursday' && r !== 'shaban' && r !== 'shawwal-six' && r !== 'dhulhijja-ten');
                    const main = mode === 'hijri' ? num(info.h.d, lang) : num(d.getDate(), lang);
                    const other = mode === 'hijri'
                      ? (d.getDate() === 1 || info.h.d === 1 ? fmtG(d, { day: 'numeric', month: 'short' }) : num(d.getDate(), lang))
                      : (info.h.d === 1 ? `${num(1, lang)} ${hijriMonthName(info.h.m, lang)}` : num(info.h.d, lang));
                    const cls = [styles.day,
                      info.occasions.some(x => x.o.kind !== 'memory' || x.i === 0) && styles.dOcc,
                      info.fast === 'forbidden' && styles.dNo,
                      info.fast === 'ramadan' && styles.dRam,
                      special && styles.dFast,
                      isToday && styles.dToday].filter(Boolean).join(' ');
                    return (
                      <button key={+d} type="button" role="gridcell" id={isToday ? 'cal-today' : undefined} className={cls}
                        aria-label={`${fmtH(info.h)} · ${fmtG(d)}${info.occasions.length ? ' · ' + info.occasions.map(x => occText(x.o.name, lang)).join('، ') : ''}`}
                        aria-current={isToday ? 'date' : undefined} onClick={() => setOpen(d)}>
                        <b>{main}</b><small>{other}</small>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>

        <p className={styles.note}>
          <Icon name="moon" />
          <span>{tr('التاريخ الهجري بحسب تقويم أم القرى، وقد يختلف يومًا أو يومين حسب رؤية الهلال في بلدك.')} <Link to="/settings" className={styles.link}>{tr('اضبط التاريخ الهجري من الإعدادات')}</Link></span>
        </p>
      </div>

      {open && <DayDetails date={open} list={list} adjust={adjust} lang={lang} tr={tr} fmtG={fmtG} fmtH={fmtH} onClose={() => setOpen(null)} />}
    </div>
  );
}

const REASON = {
  'fast-monday': 'صيام يوم الإثنين', 'fast-thursday': 'صيام يوم الخميس', 'fast-white': 'من الأيام البيض',
  'shawwal-six': 'من أيام الستّ من شوال', 'dhulhijja-ten': 'من العشر الأوائل من ذي الحجة', shaban: 'الإكثار من الصيام في شعبان',
};

function DayDetails({ date, list, adjust, lang, tr, fmtG, fmtH, onClose }) {
  const info = dayInfo(date, list, adjust);
  useEffect(() => {
    const k = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const special = info.occasions.map(x => x.o);
  const reasons = info.reasons.filter(r => !special.some(o => o.id === r)).map(r => REASON[r]).filter(Boolean);
  return (
    <div className={styles.scrim} onClick={onClose}>
      <div className={`nq-card ${styles.sheet}`} role="dialog" aria-modal="true" aria-labelledby="cal-day-t" onClick={e => e.stopPropagation()}>
        <button type="button" className={`nq-ibtn ${styles.close}`} onClick={onClose} aria-label={tr('إغلاق')}><Icon name="x" /></button>
        <h2 id="cal-day-t">{fmtH(info.h)}</h2>
        <p className={styles.sheetSub}>{fmtG(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
        {special.map(o => (
          <div key={o.id} className={styles.sheetOcc}>
            <b>{occText(o.name, lang)}</b>
            {o.note && <p>{occText(o.note, lang)}</p>}
            {o.greet && Array.isArray(o.title) && (
              <button type="button" className={`nq-btn ghost sm ${styles.sheetShare}`}
                onClick={() => window.dispatchEvent(new CustomEvent('shareGreeting', { detail: { o, year: `${num(info.h.y, lang)} ${ERA_H[lang] || ''}`.trim() } }))}>
                <Icon name="share" />{tr('شارك التهنئة')}
              </button>
            )}
          </div>
        ))}
        {info.fast === 'forbidden' && <p className={styles.tagNo}>{tr('لا يجوز صيام هذا اليوم.')}</p>}
        {info.fast === 'ramadan' && <p className={styles.tagRam}>{tr('من أيام شهر رمضان.')}</p>}
        {info.fast === 'sunnah' && reasons.length > 0 && (
          <div className={styles.sheetFast}><b>{tr('يُستحب صيامه')}</b><ul>{reasons.map(r => <li key={r}>{tr(r)}</li>)}</ul></div>
        )}
        {!special.length && !info.fast && <p className={styles.sheetSub}>{tr('لا توجد مناسبة في هذا اليوم.')}</p>}
      </div>
    </div>
  );
}

// ── date converter: Gregorian → Hijri and Hijri → Gregorian, for any date ──────
const pad = n => String(n).padStart(2, '0');
const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function Converter({ lang, tr, adjust, fmtH, fmtG, onOpen }) {
  const [mode, setMode] = useState('g2h');
  const [g, setG] = useState(() => isoOf(new Date()));
  const [h, setH] = useState(() => hijriParts(new Date(), adjust));
  let result = null, date = null;
  if (mode === 'g2h') {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(g);
    if (m && +m[1] >= 600 && +m[1] <= 2500) {
      date = new Date(+m[1], +m[2] - 1, +m[3]);
      result = fmtH(hijriParts(date, adjust));
    }
  } else if (h.y >= 1 && h.y <= 1900) {
    const len = hijriMonthLength(h.y, h.m);
    date = hijriToDate(h.y, h.m, Math.min(h.d, len), adjust);
    result = fmtG(date, { day: 'numeric', month: 'long', year: 'numeric' });
  }
  return (
    <section className={`nq-card ${styles.conv}`} aria-labelledby="cal-conv">
      <div className={styles.convHead}>
        <h2 id="cal-conv" className={styles.title}>{tr('تحويل التاريخ')}</h2>
        <div className="nq-seg" role="tablist">
          <button type="button" role="tab" aria-selected={mode === 'g2h'} className={mode === 'g2h' ? 'on' : ''} onClick={() => setMode('g2h')}>{tr('من ميلادي إلى هجري')}</button>
          <button type="button" role="tab" aria-selected={mode === 'h2g'} className={mode === 'h2g' ? 'on' : ''} onClick={() => setMode('h2g')}>{tr('من هجري إلى ميلادي')}</button>
        </div>
      </div>
      <div className={styles.convRow}>
        {mode === 'g2h' ? (
          <input type="date" value={g} onChange={e => setG(e.target.value)} aria-label={tr('التاريخ الميلادي')} />
        ) : (
          <span className={styles.convH}>
            <select value={h.d} onChange={e => setH({ ...h, d: +e.target.value })} aria-label={tr('اليوم')}>
              {Array.from({ length: 30 }, (_, i) => <option key={i} value={i + 1}>{num(i + 1, lang)}</option>)}
            </select>
            <select value={h.m} onChange={e => setH({ ...h, m: +e.target.value })} aria-label={tr('الشهر')}>
              {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{hijriMonthName(i + 1, lang)}</option>)}
            </select>
            <input type="number" min="1" max="1900" value={h.y} onChange={e => setH({ ...h, y: +e.target.value || 0 })} aria-label={tr('السنة')} />
          </span>
        )}
        <span className={styles.convEq} aria-hidden="true">=</span>
        {result ? (
          <button type="button" className={styles.convOut} onClick={() => date && onOpen(date)}>
            <b>{result}</b>
            <small>{fmtG(date, { weekday: 'long' })}{mode === 'g2h' ? '' : ` · ${fmtH(hijriParts(date, adjust))}`}</small>
          </button>
        ) : <span className={styles.convOut}>—</span>}
      </div>
    </section>
  );
}
