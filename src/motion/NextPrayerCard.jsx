// ─── «الصلاة القادمة»: the card with the moving sun and moon ─────────────────
// One moving thing: the orb on its rail (src/motion/prayerScene.js). Everything around it is quiet.
// Touching a prayer, or dragging the orb, shows that moment; «العودة إلى الآن» follows the clock again.
// If the 3D scene cannot run, onFail() lets the page show the drawn arc instead.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTr, isRtl } from '../l10n';
import { reduced } from './support';
import { createPrayerScene } from './prayerScene';
import styles from './NextPrayerCard.module.css';

// the countdown: a changed digit rolls up into place
function Roll({ text, still, label }) {
  const host = useRef(null), shown = useRef('');
  useLayoutEffect(() => {
    const el = host.current, was = shown.current;
    if (el.children.length !== text.length) {
      el.replaceChildren(...[...text].map(c => { const i = document.createElement(c === ':' ? 'u' : 'i'), b = document.createElement('b'); b.textContent = c; if (c === ':') i.textContent = c; else i.append(b); return i; }));
    } else {
      [...text].forEach((c, k) => {
        if (c === was[k] || c === ':') return;
        const slot = el.children[k], old = slot.lastElementChild, b = document.createElement('b');
        b.textContent = c; [...slot.children].slice(0, -1).forEach(x => x.remove()); slot.append(b);
        if (!was || still || reduced() || !b.animate) { old?.remove(); return; }
        const e = { duration: 380, easing: 'cubic-bezier(.2,.9,.25,1)' };
        old.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(-70%)', opacity: 0 }], e).onfinish = () => old.remove();
        b.animate([{ transform: 'translateY(70%)', opacity: 0 }, { transform: 'none', opacity: 1 }], e);
      });
    }
    shown.current = text;
  }, [text, still]);
  return <div className={styles.roll} role="timer" aria-live="off" aria-label={label}><div ref={host} aria-hidden="true" /></div>;
}

/**
 * prayers: [{ key, name, m (minutes), time (formatted), five }] in the day's order · next: getNextPrayer()
 * nowMins: the city's clock · fmtTime(minutes), fmtClock(seconds), fmtLeft(seconds) from the page
 */
export default function NextPrayerCard({ prayers, next, nowMins, nextAt, hijri, hijriDay, fmtTime, fmtClock, fmtLeft, onFail }) {
  const tr = useTr();
  const rtl = isRtl(tr.lang);
  const host = useRef(null), orb = useRef(null), labels = useRef([]), scene = useRef(null), clock = useRef(nowMins), fail = useRef(onFail);
  clock.current = nowMins; fail.current = onFail;
  const [view, setView] = useState({ free: false });
  const [ready, setReady] = useState(false);
  const dayKey = prayers.map(p => p.m).join() + `|${rtl}|${hijriDay}`;

  useEffect(() => {
    const by = k => prayers.find(p => p.key === k).m;
    setView({ free: false });
    try {
      scene.current = createPrayerScene(host.current, orb.current, labels.current, {
        rtl, hijriDay, prayers, sunrise: by('Sunrise'), maghrib: by('Maghrib'),
        now: () => clock.current, onView: setView, onReady: () => setReady(true), onLost: () => fail.current(),
      });
    } catch { fail.current(); return undefined; }
    return () => { scene.current?.dispose(); scene.current = null; };
  }, [dayKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { scene.current?.tick(); }, [nowMins]);
  useEffect(() => { scene.current?.relabel(); document.fonts?.ready.then(() => scene.current?.relabel()); }, [tr.lang]);

  const { free, m, ahead } = view;
  const near = free ? prayers.find(p => Math.abs(p.m - m) < 2.5) : null;
  const last = free ? [...prayers].reverse().find(p => p.m <= m) || prayers[prayers.length - 1] : null;
  const diff = free ? Math.round((ahead ?? m - nowMins) * 60) : next.secsLeft;
  const secs = Math.abs(diff), past = free && diff < 0;
  const word = past ? tr('منذ|prayer') : tr('بعد');
  const current = free ? near?.key : next.key;
  const five = prayers.filter(p => p.five);

  const pick = p => (p.key === next.key ? scene.current?.home() : scene.current?.pick(p.m));
  const onKey = e => {
    const fwd = rtl ? 'ArrowLeft' : 'ArrowRight', back = rtl ? 'ArrowRight' : 'ArrowLeft';
    const d = e.key === fwd || e.key === 'ArrowUp' ? 15 : e.key === back || e.key === 'ArrowDown' ? -15 : 0;
    if (d) { e.preventDefault(); scene.current?.nudge(d); } else if (e.key === 'Escape' || e.key === 'Home') { e.preventDefault(); scene.current?.home(); }
  };

  return (
    <div className={styles.card}>
      <div className={styles.top}>
        <div>
          <p className={styles.lab}>{free ? tr('الوقت المختار') : next.tomorrow ? tr('الصلاة القادمة · غداً') : tr('الصلاة القادمة')}</p>
          <div className={`${styles.name} ${free && !near ? styles.long : ''}`}>{!free ? tr(next.name) : near ? tr(near.name) : tr('بعد {p}|prayer', { p: tr(last.name) })}</div>
          <p className={styles.at}>{free ? fmtTime(near ? near.m : m) : tr('عند {t}', { t: nextAt })}</p>
        </div>
        <div className={styles.cd}>
          <p className={styles.lab}>{word}</p>
          <Roll text={fmtClock(secs)} still={free} label={`${word} ${fmtLeft(secs) || ''}`} />
        </div>
      </div>
      <div className={`${styles.view} ${ready ? styles.on : ''}`} ref={host}>
        <div className={styles.marks} aria-hidden="true">
          {prayers.map((p, i) => <span key={p.key} ref={e => { labels.current[i] = e; }}>{tr(p.name)}</span>)}
        </div>
        <div className={styles.orb} ref={orb} role="slider" tabIndex={0} aria-label={tr('اسحب لتتصفّح أوقات اليوم')} onKeyDown={onKey}
          aria-valuemin={0} aria-valuemax={1439} aria-valuenow={Math.round(free ? m : nowMins)} aria-valuetext={fmtTime(free ? m : Math.floor(nowMins))} />
        <button type="button" className={`${styles.now} ${free ? styles.show : ''}`} tabIndex={free ? 0 : -1} aria-hidden={!free} onClick={() => scene.current?.home()}>{tr('العودة إلى الآن')}</button>
      </div>
      <div className={styles.five}>
        {five.map(p => (
          <button key={p.key} type="button" aria-pressed={current === p.key} onClick={() => pick(p)}><b>{tr(p.name)}</b><span>{p.time}</span></button>
        ))}
      </div>
      <p className={styles.foot}>{[hijri, `${tr('الشروق')} ${prayers.find(p => p.key === 'Sunrise').time}`].filter(Boolean).join(' · ')}</p>
    </div>
  );
}
