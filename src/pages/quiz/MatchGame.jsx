// ─── Kids: «وصّل» ────────────────────────────────────────────────────────────
// Match each item on one side with its partner on the other: tap one tile, then
// its pair. A right pair locks (pulse), a wrong one shakes. Four pairs a round,
// picked at random from the set; the sources are listed at the end.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../../components/ornaments/Ornaments';
import { num } from '../../l10n';
import { shuffle } from '../../quiz/engine';
import { confetti, haptic, sound } from '../../quiz/fx';
import { Fwd, SourceLine, Stars, optionText, pickText } from './shared';
import styles from '../QuizPage.module.css';

const PAIRS = 4;
export const matchStars = mistakes => (mistakes === 0 ? 3 : mistakes <= 2 ? 2 : 1);

export default function MatchGame({ tr, sets, soundOn, onFinish, onQuit }) {
  const lang = tr.lang;
  const [setId, setSetId] = useState(() => sets[Math.floor(Math.random() * sets.length)]?.id);
  const set = sets.find(s => s.id === setId) || sets[0];
  const [round, setRound] = useState(0);
  const pairs = useMemo(() => shuffle(set.pairs).slice(0, PAIRS), [set, round]); // eslint-disable-line react-hooks/exhaustive-deps
  const left = useMemo(() => shuffle(pairs.map((_, i) => i)), [pairs]);
  const right = useMemo(() => {
    let r = shuffle(pairs.map((_, i) => i));
    for (let k = 0; k < 5 && r.some((v, i) => v === left[i]); k++) r = shuffle(r);
    return r;
  }, [pairs, left]);
  const [sel, setSel] = useState(null); // { side, i }
  const [done, setDone] = useState([]);
  const [bad, setBad] = useState(null); // { l, r, n }
  const [mistakes, setMistakes] = useState(0);
  const [announce, setAnnounce] = useState('');
  const head = useRef(null);
  const sent = useRef(false);

  useEffect(() => { setSel(null); setDone([]); setBad(null); setMistakes(0); sent.current = false; head.current?.focus(); }, [pairs]);

  const finished = done.length === pairs.length && pairs.length > 0;
  const stars = finished ? matchStars(mistakes) : 0;
  const score = Math.max(0, pairs.length * 100 - mistakes * 25);

  const side = (p, s) => {
    const v = s === 'l' ? p.l : p.r;
    return optionText(v, tr);
  };

  const tap = (s, i) => {
    if (!sel || sel.side === s) { setSel(sel && sel.side === s && sel.i === i ? null : { side: s, i }); return; }
    const l = s === 'l' ? i : sel.i;
    const r = s === 'r' ? i : sel.i;
    setSel(null);
    if (l === r) {
      const nd = [...done, l];
      setDone(nd);
      setBad(null);
      sound('right', soundOn); haptic('success');
      setAnnounce(tr('صحيح: {a} — {b}', { a: side(pairs[l], 'l'), b: side(pairs[l], 'r') }));
      if (nd.length === pairs.length) {
        sound('win', soundOn);
        confetti({ count: 100 });
      }
    } else {
      setMistakes(m => m + 1);
      setBad({ l, r, n: Date.now() });
      sound('wrong', soundOn); haptic('error');
      setAnnounce(tr('ليست هذه، حاول مرة أخرى'));
    }
  };

  useEffect(() => {
    if (!finished || sent.current) return;
    sent.current = true;
    onFinish({ score, stars: matchStars(mistakes) });
  }, [finished]); // eslint-disable-line react-hooks/exhaustive-deps

  const tile = (s, i) => {
    const p = pairs[i];
    const isDone = done.includes(i);
    const isSel = sel && sel.side === s && sel.i === i;
    const isBad = !isDone && bad && (s === 'l' ? bad.l === i : bad.r === i);
    const v = s === 'l' ? p.l : p.r;
    const isNum = v && typeof v === 'object' && !Array.isArray(v) && 'n' in v;
    return (
      <li key={`${s}${i}`}>
        <button
          type="button"
          key={isBad ? bad.n : 0}
          className={`${styles.tile} ${isDone ? styles.tileDone : ''} ${isSel ? styles.tileSel : ''} ${isBad ? styles.tileBad : ''}`}
          onClick={() => tap(s, i)}
          disabled={isDone || finished}
          aria-pressed={isSel ? true : undefined}
        >
          <span className={isNum ? styles.tileNum : undefined}>{side(p, s)}</span>
          {isDone && <span className="nq-sr">{tr('تم التوصيل')}</span>}
        </button>
      </li>
    );
  };

  const next = () => {
    const others = sets.filter(s => s.id !== set.id);
    setSetId(others.length ? others[Math.floor(Math.random() * others.length)].id : set.id);
    setRound(r => r + 1);
  };

  return (
    <section className={styles.game} aria-labelledby="qz-match">
      <div className={styles.gameHead}>
        <button type="button" className="nq-ibtn" onClick={onQuit} aria-label={tr('رجوع')} title={tr('رجوع')}><Icon name="x" /></button>
        <h2 id="qz-match" ref={head} tabIndex={-1}>{pickText(set.title, lang)}</h2>
      </div>
      <div className={styles.pickRow} role="group" aria-label={tr('اختر لعبة')}>
        {sets.map(s => (
          <button key={s.id} type="button" className={`nq-pill ${s.id === set.id ? 'on' : ''}`} aria-pressed={s.id === set.id}
            onClick={() => { setSetId(s.id); setRound(r => r + 1); }}>
            {pickText(s.title, lang)}
          </button>
        ))}
      </div>
      <div className={styles.matchMeta}>
        <span>{tr('اضغط على بطاقة ثم على ما يناسبها.')}</span>
        <span>{tr('{d} من {n}', { d: num(done.length), n: num(pairs.length) })}</span>
      </div>
      <div className={styles.matchCols}>
        <ul className={styles.col} aria-label={tr('العمود الأول')}>{left.map(i => tile('l', i))}</ul>
        <ul className={styles.col} aria-label={tr('العمود الثاني')}>{right.map(i => tile('r', i))}</ul>
      </div>

      {finished && (
        <div className={`nq-card ${styles.result}`}>
          <Stars n={stars} size={44} />
          <h3>{mistakes === 0 ? tr('ما شاء الله! بدون أي خطأ') : tr('أحسنت! عدد الأخطاء: {n}', { n: num(mistakes) })}</h3>
          <ul className={styles.srcList}>
            {pairs.map((p, i) => (
              <li key={i}><b>{side(p, 'l')} — {side(p, 'r')}</b><SourceLine src={p.src || { k: 'q', s: p.l.s, a: 1, gen: true }} tr={tr} /></li>
            ))}
          </ul>
          <div className={styles.gameActs}>
            <button type="button" className="nq-btn gold" onClick={next}>{tr('لعبة أخرى')} <Fwd tr={tr} /></button>
            <button type="button" className="nq-btn ghost" onClick={() => setRound(r => r + 1)}><Icon name="repeat" /> {tr('العب مرة أخرى')}</button>
            <button type="button" className="nq-btn ghost" onClick={onQuit}><Icon name="grid" /> {tr('كل المسابقات')}</button>
          </div>
        </div>
      )}
      <p className="nq-sr" aria-live="polite" role="status">{announce}</p>
    </section>
  );
}
