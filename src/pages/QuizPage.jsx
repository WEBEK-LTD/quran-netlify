// ─── مسابقات إسلامية (Islamic quizzes and games) ─────────────────────────────
// Hub → a round (Play) → its summary; for kids also «رتّب القصة» and «وصّل».
// Questions are bundled with the site (src/data/quiz, loaded on demand) and the
// admin dashboard's edits are merged over them (src/content/remoteContent.js).
// Points, stars, streaks and badges stay on this device (src/quiz/engine.js).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styles from './QuizPage.module.css';
import { PageHero, Icon, Badge8 } from '../components/ornaments/Ornaments';
import { useTr, num } from '../l10n';
import { loadBundled, loadKidsGames } from '../data/quiz';
import { CATEGORIES, LEVELS, validateQuestion } from '../data/quiz/validate';
import { useRemoteContent } from '../content/remoteContent';
import {
  BADGES, MODES, dailySet, loadProgress, loadSeen, localDay, markSeen, masteryOf, pickRound, recordRound,
  resetProgress, saveProgress, starsFor, unlockedLevel,
} from '../quiz/engine';
import { CAT_ICON, CAT_LABEL, LEVEL_LABEL, Lantern, Medal } from './quiz/shared';
import Play from './quiz/Play';
import Summary from './quiz/Summary';
import StoryGame from './quiz/StoryGame';
import MatchGame from './quiz/MatchGame';

const AUD_KEY = 'nq_quiz_aud';
const SOUND_KEY = 'nq_quiz_sound';
const readLS = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const writeLS = (k, v) => { try { localStorage.setItem(k, v); } catch {} };

const MODE_TITLE = { time: 'تحدّي الوقت', survival: 'البقاء', category: 'مسابقة الفئات', daily: 'التحدي اليومي', story: 'رتّب القصة', match: 'وصّل' };
// Survival has no fixed length: stars by how long you held on.
const survivalStars = right => (right >= 15 ? 3 : right >= 8 ? 2 : right >= 1 ? 1 : 0);

const pct = (n, lang) => (lang === 'ar' || lang === 'ur' ? `${num(n, lang)}٪` : `${n}%`);

function yesterday(today) {
  const [y, m, d] = today.split('-').map(Number);
  return localDay(new Date(y, m - 1, d - 1));
}

function initialAud() {
  try {
    const q = new URLSearchParams(window.location.search).get('aud');
    if (q === 'kids' || q === 'adults') return q;
  } catch {}
  const v = readLS(AUD_KEY, 'kids');
  return v === 'adults' ? 'adults' : 'kids';
}

export default function QuizPage() {
  const tr = useTr();
  const [aud, setAudState] = useState(initialAud);
  const setAud = a => { setAudState(a); writeLS(AUD_KEY, a); };
  const [soundOn, setSoundOn] = useState(() => readLS(SOUND_KEY, 'off') === 'on');
  const [progress, setProgress] = useState(loadProgress);
  const [view, setView] = useState({ name: 'hub' });
  const [toast, setToast] = useState('');
  const catsRef = useRef(null);

  // ── banks ──
  const [bundled, setBundled] = useState({});
  const [loadErr, setLoadErr] = useState(false);
  useEffect(() => {
    if (bundled[aud]) return;
    let alive = true;
    setLoadErr(false);
    loadBundled(aud).then(list => { if (alive) setBundled(b => ({ ...b, [aud]: list })); }).catch(() => { if (alive) setLoadErr(true); });
    return () => { alive = false; };
  }, [aud, bundled]);
  const merged = useRemoteContent(`quiz_${aud}`, bundled[aud] || null);
  const bank = useMemo(() => (merged ? merged.filter(q => validateQuestion(q, aud).length === 0) : null), [merged, aud]);

  const [games, setGames] = useState(null);
  useEffect(() => {
    if (aud !== 'kids' || games) return;
    loadKidsGames().then(m => setGames({ stories: m.STORIES, sets: m.PAIR_SETS })).catch(() => {});
  }, [aud, games]);

  useEffect(() => { try { window.scrollTo({ top: 0 }); } catch {} }, [view.name]);
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(''), 4500); return () => clearTimeout(t); }, [toast]);

  const today = localDay();
  const dailyKey = `${aud}:${today}`;
  const dailyScore = (progress.daily?.played || {})[dailyKey];
  const dailyDone = dailyScore !== undefined;
  const streak = progress.daily && (progress.daily.last === today || progress.daily.last === yesterday(today)) ? progress.daily.n || 0 : 0;
  const maxLevel = Math.max(...LEVELS[aud]);

  // ── rounds ──
  const start = useCallback((mode, { cat = null, level = null } = {}) => {
    if (!bank || !bank.length) return;
    let questions;
    const seen = loadSeen(aud);
    if (mode === 'daily') questions = dailySet(bank, today, MODES.daily.n);
    else if (mode === 'category') questions = pickRound(bank, { n: MODES.category.n, cat, level, seen });
    else if (mode === 'time') questions = pickRound(bank, { n: MODES.time.n, seen });
    else questions = bank;
    if (!questions.length) return;
    // remember them: the next rounds bring questions not asked yet, until the whole pool has been asked
    if (mode === 'category' || mode === 'time') {
      const pool = bank.filter(q => mode !== 'category' || (q.cat === cat && (level == null || q.level === level))).map(q => q.id);
      markSeen(aud, questions.map(q => q.id), pool);
    }
    const title = mode === 'category' ? `${tr(CAT_LABEL[cat])} · ${tr(LEVEL_LABEL[level])}` : tr(MODE_TITLE[mode]);
    setView({ name: 'play', mode, cat, level, questions, title, key: Date.now() });
  }, [bank, today, tr, aud]);

  const record = useCallback(round => {
    const { progress: p, newBadges, unlocked } = recordRound(loadProgress(), { aud, maxLevel, today, ...round });
    saveProgress(p);
    setProgress(p);
    return { p, newBadges, unlocked };
  }, [aud, maxLevel, today]);

  const finishRound = useCallback(({ answers, score, bestCombo }) => {
    const { mode, cat, level, title } = view;
    const right = answers.filter(a => a.ok).length;
    const stars = mode === 'survival' ? survivalStars(right) : starsFor(right, answers.length);
    const { p, newBadges, unlocked } = record({ mode, cat, level, answers, score, stars, bestCombo });
    const best = p.best[`${aud}:${mode}${cat ? ':' + cat : ''}${level ? ':' + level : ''}`] || 0;
    setView({
      name: 'summary', title,
      result: { answers, score, stars, newBadges, unlocked, best, streak: mode === 'daily' ? p.daily.n : null },
      again: mode === 'daily' ? null : () => start(mode, { cat, level }),
    });
  }, [view, record, aud, start]);

  const finishGame = useCallback(mode => ({ score, stars, story }) => {
    const { newBadges } = record({ mode, score, stars, story: !!story });
    if (newBadges.length) setToast(tr('وسام جديد: {t}', { t: newBadges.map(b => tr(b.title)).join('، ') }));
  }, [record, tr]);

  const toHub = () => setView({ name: 'hub' });

  // ── views ──
  let body;
  if (view.name === 'play') {
    body = (
      <Play key={view.key} tr={tr} aud={aud} mode={view.mode} questions={view.questions} soundOn={soundOn}
        title={view.title} onDone={finishRound} onQuit={toHub} />
    );
  } else if (view.name === 'summary') {
    body = <Summary tr={tr} result={view.result} title={view.title} onAgain={view.again} onHub={toHub} />;
  } else if (view.name === 'story' && games) {
    body = <StoryGame tr={tr} stories={games.stories} soundOn={soundOn} onFinish={finishGame('story')} onQuit={toHub} />;
  } else if (view.name === 'match' && games) {
    body = <MatchGame tr={tr} sets={games.sets} soundOn={soundOn} onFinish={finishGame('match')} onQuit={toHub} />;
  } else {
    body = (
      <Hub
        tr={tr} aud={aud} setAud={setAud} bank={bank} loadErr={loadErr} progress={progress} games={games}
        streak={streak} dailyDone={dailyDone} dailyScore={dailyScore} catsRef={catsRef}
        onStart={start} onGame={name => setView({ name })}
        onReset={() => { if (window.confirm(tr('مسح كل النقاط والأوسمة والمستويات المفتوحة على هذا الجهاز؟'))) setProgress(resetProgress()); }}
      />
    );
  }

  const toggleSound = () => { const v = !soundOn; setSoundOn(v); writeLS(SOUND_KEY, v ? 'on' : 'off'); };
  const soundBtn = (
    <button type="button" className="nq-btn ghost sm" onClick={toggleSound} aria-pressed={soundOn}>
      <Icon name={soundOn ? 'bell' : 'x'} />{soundOn ? tr('الأصوات مفعّلة') : tr('الأصوات متوقفة')}
    </button>
  );

  return (
    <div className={styles.page}>
      {view.name === 'hub' && (
        <PageHero eyebrow={tr('مسابقات')} title={tr('مسابقات إسلامية')}
          sub={tr('أسئلة وألعاب من القرآن والسيرة وقصص الأنبياء للصغار والكبار، ولكل سؤال شرح ومصدر.')}>
          {soundBtn}
        </PageHero>
      )}
      <div className={`nq-wrap ${styles.wrap}`}>
        {body}
        {view.name !== 'hub' && <div className={styles.gameActs}>{soundBtn}</div>}
      </div>
      <p className="nq-sr" aria-live="polite" role="status">{toast}</p>
      {toast && <div className={styles.toast} aria-hidden="true"><Icon name="trophy" /> {toast}</div>}
    </div>
  );
}

function Hub({ tr, aud, setAud, bank, loadErr, progress, games, streak, dailyDone, dailyScore, catsRef, onStart, onGame, onReset }) {
  const cats = CATEGORIES[aud];
  const counts = useMemo(() => {
    const c = {};
    for (const q of bank || []) { const k = `${q.cat}:${q.level}`; c[k] = (c[k] || 0) + 1; c[q.cat] = (c[q.cat] || 0) + 1; }
    return c;
  }, [bank]);
  const earned = BADGES.filter(b => progress.badges && progress.badges[b.id]).length;
  const ready = bank && bank.length > 0;
  const best = k => (progress.best || {})[`${aud}:${k}`] || 0;

  const modes = [
    { id: 'time', icon: 'timer', desc: tr('{n} أسئلة، ولكل سؤال {s} ثانية. كلما أسرعت زادت نقاطك.', { n: num(MODES.time.n), s: num(MODES.time.seconds[aud]) }) },
    { id: 'survival', icon: 'heart', desc: tr('أجب حتى تخطئ ثلاث مرات. كم سؤالًا تصمد؟') },
    { id: 'category', icon: 'chart', desc: tr('اختر فئة ومستوى. نجمتان تفتحان المستوى التالي.') },
  ];
  if (aud === 'kids') {
    modes.push({ id: 'story', icon: 'list', desc: tr('رتّب أحداث قصص الأنبياء من الأول إلى الأخير.'), kids: true });
    modes.push({ id: 'match', icon: 'grid', desc: tr('وصّل كل نبي بقومه وآيته وكتابه، وكل سورة برقمها.'), kids: true });
  }
  const openMode = m => {
    if (m.id === 'category') { catsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); catsRef.current?.querySelector('button:not(:disabled)')?.focus({ preventScroll: true }); return; }
    if (m.kids) onGame(m.id); else onStart(m.id);
  };

  return (
    <>
      <section className={`nq-card ${styles.top}`} aria-labelledby="qz-aud">
        <div className={styles.lanternBox}><Lantern /></div>
        <div className={styles.topMain}>
          <h2 id="qz-aud" className={styles.secT}>{tr('من يلعب؟')}</h2>
          <div className={styles.audPick} role="group" aria-labelledby="qz-aud">
            {[['kids', 'star', 'للأطفال', 'أسئلة سهلة وألعاب'], ['adults', 'book', 'للكبار', 'ثلاثة مستويات']].map(([id, icon, t, d]) => (
              <button key={id} type="button" className={styles.audBtn} aria-pressed={aud === id} onClick={() => setAud(id)}>
                <span className={styles.audIco}><Icon name={icon} /></span>
                <span><b>{tr(t)}</b><small>{tr(d)}</small></span>
              </button>
            ))}
          </div>
          <div className={styles.stats}>
            <div className={styles.stat}><b>{num(progress.points || 0)}</b><span>{tr('مجموع النقاط')}</span></div>
            <div className={styles.stat}><b>{num(streak)}</b><span>{tr('أيام متتالية')}</span></div>
            <div className={styles.stat}><b>{num(earned)}/{num(BADGES.length)}</b><span>{tr('الأوسمة')}</span></div>
          </div>
          <p className={styles.note}><Icon name="lock" /> {tr('نقاطك وتقدّمك محفوظة على هذا الجهاز فقط.')}</p>
        </div>
      </section>

      {loadErr && <p className={`nq-card ${styles.loading}`} role="alert">{tr('تعذّر تحميل الأسئلة. تحقّق من الاتصال ثم أعد فتح الصفحة.')}</p>}
      {!bank && !loadErr && <p className={styles.loading} role="status">{tr('جارٍ تحميل الأسئلة…')}</p>}

      <section className={`nq-card ${styles.daily}`} aria-labelledby="qz-daily">
        <div className={styles.dailyMain}>
          <Badge8 icon="calendar" />
          <div>
            <h2 id="qz-daily">{tr('التحدي اليومي')}</h2>
            <p>{tr('{n} أسئلة جديدة كل يوم، محاولة واحدة فقط.', { n: num(MODES.daily.n) })}
              {streak > 0 && <> · <span className={styles.streak}>{tr('الأيام المتتالية: {n}', { n: num(streak) })}</span></>}
            </p>
          </div>
        </div>
        {dailyDone ? (
          <span className={styles.dailyDone}><Icon name="check" /> {tr('أنهيت تحدي اليوم — النتيجة: {s}. عُد غدًا!', { s: num(dailyScore) })}</span>
        ) : (
          <button type="button" className="nq-btn gold" disabled={!ready} onClick={() => onStart('daily')}><Icon name="play" /> {tr('ابدأ التحدي')}</button>
        )}
      </section>

      <section aria-labelledby="qz-modes" style={{ display: 'grid', gap: 14 }}>
        <h2 id="qz-modes" className={styles.secT}><Icon name="quiz" /> {tr('اختر طريقة اللعب')}</h2>
        <div className={styles.modes}>
          {modes.map(m => (
            <button key={m.id} type="button" className={`nq-card ${styles.mode}`} onClick={() => openMode(m)}
              disabled={m.kids ? !games : !ready}>
              <Badge8 icon={m.icon} />
              <span className={styles.modeT}>{tr(MODE_TITLE[m.id])}</span>
              <span className={styles.modeD}>{m.desc}</span>
              {m.id !== 'category' && best(m.id) > 0 && <span className={styles.modeBest}>{tr('أفضل نتيجة: {s}', { s: num(best(m.id)) })}</span>}
            </button>
          ))}
        </div>
      </section>

      <section ref={catsRef} aria-labelledby="qz-cats" style={{ display: 'grid', gap: 14, scrollMarginTop: 90 }}>
        <h2 id="qz-cats" className={styles.secT}><Icon name="chart" /> {tr('مسابقة الفئات')}</h2>
        <p className={styles.secSub}>{tr('ابدأ بالمستوى السهل. نجمتان أو أكثر تفتح المستوى التالي.')}</p>
        <div className={styles.cats}>
          {cats.map(cat => {
            const open = unlockedLevel(progress, aud, cat);
            const m = masteryOf(progress, aud, cat);
            return (
              <div key={cat} className={`nq-card ${styles.cat}`}>
                <div className={styles.catHead}>
                  <span className={styles.catIco}><Icon name={CAT_ICON[cat]} /></span>
                  <span>
                    <span className={styles.catName}>{tr(CAT_LABEL[cat])}</span>
                    <span className={styles.catCount}>{tr('{n} سؤال', { n: num(counts[cat] || 0) })}</span>
                  </span>
                </div>
                <div className={styles.mastery} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={m ?? 0}
                  aria-label={tr('الإتقان في {c}', { c: tr(CAT_LABEL[cat]) })}>
                  <span style={{ transform: `scaleX(${(m ?? 0) / 100})` }} />
                </div>
                <div className={styles.masteryTxt}>
                  <span>{tr('الإتقان')}</span><span>{m == null ? '—' : pct(m, tr.lang)}</span>
                </div>
                <div className={styles.levels} role="group" aria-label={tr('المستويات')}>
                  {LEVELS[aud].map(l => {
                    const locked = l > open;
                    const none = !counts[`${cat}:${l}`];
                    return (
                      <button key={l} type="button" className={styles.lvl} disabled={!ready || locked || none}
                        onClick={() => onStart('category', { cat, level: l })}
                        aria-label={`${tr(CAT_LABEL[cat])} — ${tr(LEVEL_LABEL[l])}${locked ? ' — ' + tr('مقفل') : ''}`}>
                        {locked && <Icon name="lock" />}{tr(LEVEL_LABEL[l])}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="qz-badges" style={{ display: 'grid', gap: 14 }}>
        <h2 id="qz-badges" className={styles.secT}><Icon name="trophy" /> {tr('الأوسمة')}</h2>
        <ul className={styles.badges}>
          {BADGES.map(b => {
            const on = !!(progress.badges && progress.badges[b.id]);
            return (
              <li key={b.id} className={`nq-card ${styles.badge} ${on ? '' : styles.badgeOff}`}>
                <Medal icon={b.icon} on={on} size={60} />
                <b>{tr(b.title)}</b>
                <span>{tr(b.desc)}</span>
                <span className="nq-sr">{on ? tr('حصلت عليه') : tr('لم تحصل عليه بعد')}</span>
              </li>
            );
          })}
        </ul>
      </section>

      <div className={styles.hubFoot}>
        <span>{tr('الجولات: {r} · الإجابات الصحيحة: {c} من {a}', { r: num(progress.rounds || 0), c: num(progress.correct || 0), a: num(progress.answered || 0) })}</span>
        <button type="button" className="nq-btn ghost sm" onClick={onReset}><Icon name="repeat" /> {tr('مسح التقدم')}</button>
      </div>
    </>
  );
}
