// ─── Quiz: one round of questions ───────────────────────────────────────────
// Modes: time (10 questions, a countdown ring and a speed bonus), survival (until
// three mistakes), category and daily (a fixed set). Keys 1–4 pick an answer,
// Enter goes on. Each answer is announced in a live region.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../../components/ornaments/Ornaments';
import { num } from '../../l10n';
import { MODES, comboMultiplier, optionOrder, pointsFor, survivalQueue } from '../../quiz/engine';
import { confetti, haptic, sound } from '../../quiz/fx';
import { CAT_LABEL, CountUp, Hearts, Rich, Ring, SourceLine, optionText, pickText, promptText } from './shared';
import styles from '../QuizPage.module.css';

const KEYS = ['١', '٢', '٣', '٤'];

export default function Play({ tr, aud, mode, questions, soundOn, title, onDone, onQuit }) {
  const timed = mode === 'time';
  const seconds = timed ? MODES.time.seconds[aud] : 0;
  const queue = useMemo(() => (mode === 'survival' ? survivalQueue(questions) : questions), [mode, questions]);
  const total = mode === 'survival' ? null : queue.length;

  const [idx, setIdx] = useState(0);
  const [chosen, setChosen] = useState(null); // option index, or -1 when time ran out
  const [answers, setAnswers] = useState([]);
  const [score, setScore] = useState(0);
  const [gain, setGain] = useState(0);
  const [combo, setCombo] = useState(0);
  const [bestCombo, setBestCombo] = useState(0);
  const [lives, setLives] = useState(MODES.survival.lives);
  const [left, setLeft] = useState(seconds);
  const [announce, setAnnounce] = useState('');
  const t0 = useRef(0);
  const nextRef = useRef(null);
  const optRefs = useRef([]);

  const q = queue[idx];
  const order = useMemo(() => (q ? optionOrder(q) : []), [q]);
  const revealed = chosen !== null;

  // per-question timer
  useEffect(() => {
    if (!timed || !q || revealed) return undefined;
    t0.current = performance.now();
    setLeft(seconds);
    const id = setInterval(() => {
      const el = (performance.now() - t0.current) / 1000;
      const l = Math.max(0, seconds - el);
      setLeft(l);
      if (l <= 0) { clearInterval(id); answer(-1); }
    }, 200);
    return () => clearInterval(id);
  }, [idx, timed, revealed]); // eslint-disable-line react-hooks/exhaustive-deps

  // focus the first option for a new question, «next» after answering
  useEffect(() => {
    if (!q) return;
    if (revealed) nextRef.current?.focus({ preventScroll: true });
    else optRefs.current[0]?.focus({ preventScroll: true });
  }, [idx, revealed, q]);

  const answer = useCallback((oi, ev) => {
    if (chosen !== null || !q) return;
    const ok = oi === q.a;
    setChosen(oi);
    const timeFrac = timed ? Math.max(0, seconds - (performance.now() - t0.current) / 1000) / seconds : 0;
    const pts = pointsFor({ correct: ok, combo, timeFrac, timed, level: q.level });
    setAnswers(a => [...a, { q, ok, chosen: oi, pts }]);
    setGain(pts);
    if (ok) {
      setScore(s => s + pts);
      setCombo(c => { const n = c + 1; setBestCombo(b => Math.max(b, n)); return n; });
      sound('right', soundOn); haptic('success');
      const r = ev?.currentTarget?.getBoundingClientRect?.();
      confetti(r ? { x: r.left + r.width / 2, y: r.top + r.height / 2, count: 46 } : { count: 46 });
      setAnnounce(tr('إجابة صحيحة! +{n}', { n: num(pts) }));
    } else {
      setCombo(0);
      if (mode === 'survival') setLives(l => l - 1);
      sound('wrong', soundOn); haptic('error');
      const right = optionText(q.o[q.a], tr);
      setAnnounce(oi === -1 ? tr('انتهى الوقت. الإجابة الصحيحة: {a}', { a: right }) : tr('إجابة خاطئة. الإجابة الصحيحة: {a}', { a: right }));
    }
  }, [chosen, q, timed, seconds, combo, mode, soundOn, tr]);

  const finished = mode === 'survival' ? (lives <= 0 || idx >= queue.length - 1) : idx >= queue.length - 1;

  const next = useCallback(() => {
    if (chosen === null) return;
    if (finished) {
      const all = answers;
      if (all.length && all.every(a => a.ok)) sound('win', soundOn);
      onDone({ answers: all, score, bestCombo });
      return;
    }
    setIdx(i => i + 1);
    setChosen(null);
    setGain(0);
    setAnnounce('');
  }, [chosen, finished, answers, score, bestCombo, onDone, soundOn]);

  // keyboard: 1–4 (Latin or Arabic digits) answer, Enter / → next
  useEffect(() => {
    const onKey = e => {
      if (e.target && /input|textarea|select/i.test(e.target.tagName)) return;
      const d = '1234'.indexOf(e.key) >= 0 ? '1234'.indexOf(e.key) : '١٢٣٤'.indexOf(e.key);
      if (!revealed && d >= 0 && d < order.length) { e.preventDefault(); answer(order[d]); }
      else if (revealed && (e.key === 'Enter' || e.key === ' ') && document.activeElement !== nextRef.current) { e.preventDefault(); next(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [revealed, order, answer, next]);

  if (!q) return null;
  const lang = tr.lang;
  const mult = comboMultiplier(combo);
  const progress = total ? (idx + (revealed ? 1 : 0)) / total : null;
  const wasRight = revealed && chosen === q.a;

  return (
    <section className={styles.play} aria-labelledby="qz-q">
      <div className={styles.hud}>
        <button type="button" className="nq-ibtn" onClick={onQuit} aria-label={tr('إنهاء الجولة')} title={tr('إنهاء الجولة')}><Icon name="x" /></button>
        <div className={styles.hudMid}>
          <span className={styles.hudTitle}>{title}</span>
          <span className={styles.hudCount}>
            {total ? tr('السؤال {i} من {n}', { i: num(idx + 1), n: num(total) }) : tr('السؤال {i}', { i: num(idx + 1) })}
          </span>
        </div>
        <div className={styles.hudScore} aria-label={tr('النقاط')}>
          <CountUp value={score} className={styles.score} />
          {gain > 0 && revealed && <span key={idx} className={styles.gain} aria-hidden="true">+{num(gain)}</span>}
        </div>
      </div>
      {progress != null && (
        <div className={styles.bar} role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={idx + (revealed ? 1 : 0)} aria-label={tr('التقدم')}>
          <span style={{ transform: `scaleX(${progress})` }} />
        </div>
      )}
      <div className={styles.meta}>
        {timed && <Ring frac={left / seconds} label={num(Math.ceil(left))} warn={left <= 5 && !revealed} />}
        {mode === 'survival' && <Hearts left={lives} tr={tr} />}
        <span className={`nq-pill ${styles.catPill}`}>{tr(CAT_LABEL[q.cat] || q.cat)}</span>
        {combo >= 2 && (
          <span className={styles.combo} key={combo} aria-label={tr('مضاعف النقاط ×{m}', { m: num(mult) })}>
            <svg viewBox="0 0 24 24" aria-hidden="true" className={styles.flame}><path d="M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-1-6 1-9.5z" /></svg>
            ×{num(mult)}
          </span>
        )}
      </div>

      <article key={q.id + idx} className={`nq-card ${styles.qcard} ${revealed ? (wasRight ? styles.right : styles.wrong) : ''}`}>
        <h2 id="qz-q" className={styles.qtext}><Rich text={promptText(q, tr)} /></h2>
        {q.type === 'tf' && <p className={styles.tfHint}>{tr('صح أم خطأ؟')}</p>}
        <div className={`${styles.opts} ${q.type === 'tf' ? styles.optsTf : ''}`} role="group" aria-label={tr('الخيارات')}>
          {order.map((oi, k) => {
            const isRight = oi === q.a;
            const isChosen = oi === chosen;
            const cls = !revealed ? '' : isRight ? styles.optRight : isChosen ? styles.optWrong : styles.optDim;
            return (
              <button
                key={oi}
                ref={el => { optRefs.current[k] = el; }}
                type="button"
                className={`${styles.opt} ${cls}`}
                onClick={e => answer(oi, e)}
                disabled={revealed}
                aria-describedby={revealed && isRight ? 'qz-x' : undefined}
              >
                <span className={styles.key} aria-hidden="true">{lang === 'ar' || lang === 'ur' ? KEYS[k] : k + 1}</span>
                <span className={styles.optText}><Rich text={optionText(q.o[oi], tr)} /></span>
                {revealed && isRight && <Icon name="check" className={styles.optMark} />}
                {revealed && isChosen && !isRight && <Icon name="x" className={styles.optMark} />}
              </button>
            );
          })}
        </div>

        {revealed && (
          <div className={styles.reveal} id="qz-x">
            <p className={styles.verdict}>
              {wasRight ? tr('أحسنت!') : chosen === -1 ? tr('انتهى الوقت') : tr('ليست هذه')}
              {!wasRight && <> — {tr('الصحيح')}: <b><Rich text={optionText(q.o[q.a], tr)} /></b></>}
            </p>
            <p className={styles.xp}><Rich text={pickText(q.x, lang)} /></p>
            <SourceLine src={q.src} tr={tr} />
            <div className={styles.nextRow}>
              <button ref={nextRef} type="button" className="nq-btn gold" onClick={next}>
                {finished ? tr('عرض النتيجة') : tr('التالي')} <Icon name={tr.dir === 'rtl' ? 'prev' : 'next'} />
              </button>
            </div>
          </div>
        )}
      </article>
      <p className="nq-sr" aria-live="assertive" role="status">{announce}</p>
    </section>
  );
}
