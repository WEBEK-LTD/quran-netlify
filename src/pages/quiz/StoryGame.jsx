// ─── Kids: «رتّب القصة» ──────────────────────────────────────────────────────
// Put a prophet's story in order. Tap an event to add it to your order (tap the
// ✕ to send it back), move it with the arrow buttons, or drag it on a computer.
// «تحقّق» marks each place right or wrong and lists the ayah behind each event.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../../components/ornaments/Ornaments';
import { num } from '../../l10n';
import { shuffle, starsFor } from '../../quiz/engine';
import { confetti, haptic, sound } from '../../quiz/fx';
import { Fwd, SourceLine, Stars, pickText } from './shared';
import styles from '../QuizPage.module.css';

const POINTS_PER_EVENT = 100;

export default function StoryGame({ tr, stories, soundOn, onFinish, onQuit }) {
  const lang = tr.lang;
  const [sid, setSid] = useState(() => stories[Math.floor(Math.random() * stories.length)]?.id);
  const story = stories.find(s => s.id === sid) || stories[0];
  const [round, setRound] = useState(0);
  const pool0 = useMemo(() => {
    const idx = story.events.map((_, i) => i);
    let s = shuffle(idx);
    // never start already in order
    for (let k = 0; k < 5 && s.every((v, i) => v === i); k++) s = shuffle(idx);
    return s;
  }, [story, round]); // eslint-disable-line react-hooks/exhaustive-deps
  const [order, setOrder] = useState([]);
  const [checked, setChecked] = useState(false);
  const [drag, setDrag] = useState(null); // { from: 'pool' | 'order', i: event index }
  const [over, setOver] = useState(false);
  const [announce, setAnnounce] = useState('');
  const head = useRef(null);
  const sent = useRef(false);

  useEffect(() => { setOrder([]); setChecked(false); sent.current = false; head.current?.focus(); }, [story, round]);

  const pool = pool0.filter(i => !order.includes(i));
  const text = i => pickText(story.events[i].t, lang);
  const correct = order.filter((ev, pos) => ev === pos).length;
  const stars = checked ? starsFor(correct, story.events.length) : 0;

  const add = (i, at = order.length) => {
    if (checked) return;
    setOrder(o => { const n = o.filter(x => x !== i); n.splice(Math.min(at, n.length), 0, i); return n; });
    setAnnounce(tr('أضفت «{e}» في المكان {n}', { e: text(i), n: num(Math.min(at, order.length) + 1) }));
  };
  const remove = i => { if (!checked) { setOrder(o => o.filter(x => x !== i)); setAnnounce(tr('أعدت «{e}» إلى الأحداث', { e: text(i) })); } };
  const move = (pos, d) => {
    const to = pos + d;
    if (checked || to < 0 || to >= order.length) return;
    setOrder(o => { const n = [...o]; [n[pos], n[to]] = [n[to], n[pos]]; return n; });
    setAnnounce(tr('«{e}» الآن في المكان {n}', { e: text(order[pos]), n: num(to + 1) }));
  };

  const check = () => {
    setChecked(true);
    const ok = order.every((ev, pos) => ev === pos);
    if (ok) { sound('win', soundOn); haptic('success'); confetti({ count: 110 }); }
    else { sound('wrong', soundOn); haptic('error'); }
    setAnnounce(ok ? tr('أحسنت! القصة مرتبة صحيحًا') : tr('{r} من {n} في مكانها الصحيح', { r: num(order.filter((ev, pos) => ev === pos).length), n: num(order.length) }));
  };

  // report once per checked story
  useEffect(() => {
    if (!checked || sent.current) return;
    sent.current = true;
    onFinish({ score: correct * POINTS_PER_EVENT, stars: starsFor(correct, story.events.length), story: true });
  }, [checked]); // eslint-disable-line react-hooks/exhaustive-deps

  const onDropOrder = (e, at) => {
    e.preventDefault(); e.stopPropagation(); setOver(false);
    if (drag) add(drag.i, at);
    setDrag(null);
  };
  const dragProps = (from, i) => (checked ? {} : {
    draggable: true,
    onDragStart: e => { setDrag({ from, i }); try { e.dataTransfer.setData('text/plain', String(i)); e.dataTransfer.effectAllowed = 'move'; } catch {} },
    onDragEnd: () => { setDrag(null); setOver(false); },
  });

  const all = story.events.length;
  const next = () => {
    const others = stories.filter(s => s.id !== story.id);
    setSid(others.length ? others[Math.floor(Math.random() * others.length)].id : story.id);
    setRound(r => r + 1);
  };

  return (
    <section className={styles.game} aria-labelledby="qz-story">
      <div className={styles.gameHead}>
        <button type="button" className="nq-ibtn" onClick={onQuit} aria-label={tr('رجوع')} title={tr('رجوع')}><Icon name="x" /></button>
        <h2 id="qz-story" ref={head} tabIndex={-1}>{pickText(story.title, lang)}</h2>
      </div>
      <div className={styles.pickRow} role="group" aria-label={tr('اختر قصة')}>
        {stories.map(s => (
          <button key={s.id} type="button" className={`nq-pill ${s.id === story.id ? 'on' : ''}`} aria-pressed={s.id === story.id}
            onClick={() => { setSid(s.id); setRound(r => r + 1); }}>
            {pickText(s.title, lang)}
          </button>
        ))}
      </div>
      <p className={styles.gameHint}>{tr('اضغط على الأحداث بالترتيب من الأول إلى الأخير، أو اسحبها. تقدر تحرّكها بالأسهم.')}</p>

      <div className={styles.storyCols}>
        <div className={`nq-card ${styles.zone}`}
          onDragOver={e => { if (drag?.from === 'order') e.preventDefault(); }}
          onDrop={e => { e.preventDefault(); if (drag?.from === 'order') remove(drag.i); setDrag(null); }}>
          <h3 className={styles.zoneT}><Icon name="list" /> {tr('الأحداث')}</h3>
          {pool.length ? (
            <ul className={styles.chips}>
              {pool.map(i => (
                <li key={i}>
                  <button type="button" className={`${styles.ev} ${drag?.i === i ? styles.evDrag : ''}`} onClick={() => add(i)} {...dragProps('pool', i)}>
                    <span className={styles.evText}>{text(i)}</span>
                    <Icon name="plus" />
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className={styles.empty}>{checked ? tr('انتهيت') : tr('رتّبت كل الأحداث — اضغط «تحقّق»')}</p>}
        </div>

        <div className={`nq-card ${styles.zone} ${over ? styles.zoneOver : ''}`}
          onDragOver={e => { if (drag) { e.preventDefault(); setOver(true); } }}
          onDragLeave={() => setOver(false)}
          onDrop={e => onDropOrder(e, order.length)}>
          <h3 className={styles.zoneT}><Icon name="check" /> {tr('ترتيبك')}</h3>
          {order.length ? (
            <ol className={styles.chips}>
              {order.map((i, pos) => {
                const st = !checked ? '' : i === pos ? styles.evOk : styles.evNo;
                return (
                  <li key={i} className={`${styles.ev} ${st} ${drag?.i === i ? styles.evDrag : ''}`} {...dragProps('order', i)}
                    onDragOver={e => { if (drag) e.preventDefault(); }}
                    onDrop={e => onDropOrder(e, pos)}>
                    <span className={styles.evNum} aria-hidden="true">{num(pos + 1)}</span>
                    <span className={styles.evText}>{text(i)}</span>
                    {!checked && (
                      <span className={styles.evBtns}>
                        <button type="button" className="nq-ibtn" onClick={() => move(pos, -1)} disabled={pos === 0} aria-label={tr('قدّم «{e}»', { e: text(i) })}><Icon name="chev" style={{ transform: 'rotate(180deg)' }} /></button>
                        <button type="button" className="nq-ibtn" onClick={() => move(pos, 1)} disabled={pos === order.length - 1} aria-label={tr('أخّر «{e}»', { e: text(i) })}><Icon name="chev" /></button>
                        <button type="button" className="nq-ibtn" onClick={() => remove(i)} aria-label={tr('أعد «{e}»', { e: text(i) })}><Icon name="x" /></button>
                      </span>
                    )}
                    {checked && <span className="nq-sr">{i === pos ? tr('في مكانه') : tr('ليس في مكانه')}</span>}
                  </li>
                );
              })}
            </ol>
          ) : <p className={styles.empty}>{tr('ابدأ بأول حدث في القصة')}</p>}
        </div>
      </div>

      {!checked ? (
        <div className={styles.gameActs}>
          <button type="button" className="nq-btn gold" onClick={check} disabled={order.length !== all}><Icon name="check" /> {tr('تحقّق')}</button>
          {order.length > 0 && <button type="button" className="nq-btn ghost" onClick={() => setOrder([])}><Icon name="repeat" /> {tr('ابدأ من جديد')}</button>}
        </div>
      ) : (
        <div className={`nq-card ${styles.result}`}>
          <Stars n={stars} size={44} />
          <h3>{correct === all ? tr('أحسنت! القصة مرتبة صحيحًا') : tr('{r} من {n} في مكانها الصحيح', { r: num(correct), n: num(all) })}</h3>
          <p className={styles.gameHint}>{tr('الترتيب الصحيح ومصدر كل حدث:')}</p>
          <ol className={styles.srcList}>
            {story.events.map((ev, i) => (
              <li key={i}><b>{num(i + 1)}. {pickText(ev.t, lang)}</b><SourceLine src={ev.src} tr={tr} /></li>
            ))}
          </ol>
          <div className={styles.gameActs}>
            {correct !== all && <button type="button" className="nq-btn ghost" onClick={() => setRound(r => r + 1)}><Icon name="repeat" /> {tr('حاول مرة أخرى')}</button>}
            <button type="button" className="nq-btn gold" onClick={next}>{tr('قصة أخرى')} <Fwd tr={tr} /></button>
            <button type="button" className="nq-btn ghost" onClick={onQuit}><Icon name="grid" /> {tr('كل المسابقات')}</button>
          </div>
        </div>
      )}
      <p className="nq-sr" aria-live="polite" role="status">{announce}</p>
    </section>
  );
}
