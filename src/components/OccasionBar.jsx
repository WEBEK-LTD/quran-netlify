// The greeting of an Islamic occasion (Eid, Ramadan, Arafah…) at the top of every page on its
// days, on the website and in the app; closed with × until the next occasion. And the small
// «رمضان بعد ٤٢ يومًا» line of the home screens. Texts: src/data/occasions.js + the dashboard.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon, Badge8 } from './ornaments/Ornaments';
import { greetingFor, upcomingOccasions, occText } from '../calendar';
import { useOccasions } from '../content/occasions';
import { hijriAdjustment } from '../hijri';
import { useTr, num } from '../l10n';
import styles from './OccasionBar.module.css';

const KEY = 'nq_greet_closed';
const ERA_H = { ar: 'هـ', en: 'AH', tr: 'H', fr: 'AH', ur: 'ھ', id: 'H' };
const today = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };

export function OccasionGreeting() {
  const tr = useTr();
  const list = useOccasions();
  const g = useMemo(() => (list ? greetingFor(today(), list, hijriAdjustment()) : null), [list]);
  const tag = g ? `${g.o.id}-${g.h.y}` : '';
  const [closed, setClosed] = useState(() => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } });
  if (!g || closed === tag) return null;
  const year = `${num(g.h.y, tr.lang)} ${ERA_H[tr.lang] || ''}`.trim();
  const eid = g.o.kind === 'eid';
  return (
    <aside className={`${styles.bar} ${eid ? styles.eid : ''}`} role="status" aria-label={occText(g.o.name, tr.lang)}>
      <Badge8 icon={eid ? 'star' : 'moon'} size={44} />
      <div className={styles.text}>
        <b>{occText(g.o.title, tr.lang, { year })}</b>
        <span>{occText(g.o.body, tr.lang, { year })}</span>
      </div>
      <button type="button" className={styles.share} onClick={() => window.dispatchEvent(new CustomEvent('shareGreeting', { detail: { o: g.o, year } }))}>
        <Icon name="share" /><span>{tr('شارك التهنئة')}</span>
      </button>
      <Link to="/calendar" className={styles.more}>{tr('التقويم')}</Link>
      <button type="button" className={styles.close} aria-label={tr('إغلاق')} onClick={() => {
        setClosed(tag);
        try { localStorage.setItem(KEY, tag); } catch {}
      }}><Icon name="x" /></button>
    </aside>
  );
}

/** «رمضان بعد ٤٢ يومًا» → the calendar. kinds: which occasions count. */
export function NextOccasion({ className = '' }) {
  const tr = useTr();
  const list = useOccasions();
  const next = useMemo(() => (list ? upcomingOccasions(today(), list, { count: 1, adjust: hijriAdjustment(), kinds: ['eid', 'season', 'fast'] })[0] : null), [list]);
  if (!next) return null;
  const n = next.inDays;
  const when = n <= 0 ? tr('اليوم') : n === 1 ? tr('غدًا') : tr('بعد {n} يومًا', { n: num(n, tr.lang) });
  return (
    <Link to="/calendar" className={`${styles.next} ${className}`}>
      <Icon name="calendar" /><span>{occText(next.o.name, tr.lang)}: {when}</span>
    </Link>
  );
}
