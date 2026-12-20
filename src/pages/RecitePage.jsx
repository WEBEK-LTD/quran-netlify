// ─── /recite — «سمّع لنفسك»: recite from memory, followed word by word ───────────
// Choose a passage, recite it aloud; each word appears as it is read (or is shown dimmed, in
// reading mode). Words read differently, left out or skipped are marked; at the end: the score,
// the mistakes by ayah (with the reciter's recording of each), and your own recording.
// Listening: our server while there is internet; in the app, the phone itself once the
// listening pack was downloaded (src/recite/). The voice is never stored.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PageHero, Icon } from '../components/ornaments/Ornaments';
import { useTr, num, surahName, isRtl } from '../l10n';
import { SURAHS_META } from '../data';
import { SURAH_AYAH_COUNT } from '../hifzData';
import { useHifz } from '../hifzStore';
import { useAuth } from '../hooks/useAuth';
import { fetchSurahAyahs, getAudioUrl } from '../api';
import { useStoreKeys } from '../store';
import { buildExpected, createSession, feed, finish, summary } from '../recite/align';
import { startMic, micErrorKind } from '../recite/mic';
import { createRecognizer } from '../recite/recognizer';
import { isNativeApp, packState, packBytes, downloadPack, removePack } from '../recite/pack';
import { engine } from '../audio/engine';
import styles from './RecitePage.module.css';

const LS_LAST = 'nq_recite_last';     // { s, a, b, hide }
const LS_WHERE = 'nq_recite_where';   // 'auto' | 'device'
const MAX_AYAT = 60;

const mb = (bytes) => num(Math.round(bytes / 1e6));

function readLast() {
  try { const v = JSON.parse(localStorage.getItem(LS_LAST) || 'null'); if (v && v.s >= 1 && v.s <= 114) return v; } catch {}
  return null;
}

export default function RecitePage() {
  const tr = useTr();
  const { user } = useAuth();
  const { hifz, setSurahStatus } = useHifz(user?.id);
  const { reader } = useStoreKeys(['reader']);
  const native = isNativeApp();

  // ── passage (?s=&a=&b= from the daily portion, else the last one) ──
  const [params] = useSearchParams();
  const last = readLast();
  const [init] = useState(() => {
    const s = +params.get('s');
    if (s >= 1 && s <= 114) {
      const n = SURAH_AYAH_COUNT[s - 1];
      const a = Math.max(1, Math.min(n, +params.get('a') || 1));
      const b = Math.max(a, Math.min(n, +params.get('b') || n, a + MAX_AYAT - 1));
      return { s, a, b };
    }
    if (last) return last;
    return { s: 1, a: 1, b: 7 };
  });
  const [surah, setSurah] = useState(init.s);
  const [from, setFrom] = useState(init.a);
  const [to, setTo] = useState(init.b);
  const [toDraft, setToDraft] = useState(null);   // «إلى الآية» while it is being typed (settled on blur / start)
  const [hide, setHide] = useState(last ? last.hide !== false : true);
  const max = SURAH_AYAH_COUNT[surah - 1];
  const ward = hifz.dailyWard && (!hifz.dailyWard.endSurah || hifz.dailyWard.endSurah === hifz.dailyWard.surah) ? hifz.dailyWard : null;

  const pickSurah = (s) => { setToDraft(null); setSurah(s); setFrom(1); setTo(Math.min(SURAH_AYAH_COUNT[s - 1], MAX_AYAT)); };
  const clampTo = (v) => Math.max(from, Math.min(max, v, from + MAX_AYAT - 1));

  // ── where it listens ──
  const [where, setWhere] = useState(() => { try { return localStorage.getItem(LS_WHERE) || 'auto'; } catch { return 'auto'; } });
  const [pack, setPack] = useState(() => packState());
  const [dl, setDl] = useState(null);          // { bytes, total } while downloading
  const [dlError, setDlError] = useState('');
  const dlRef = useRef(null);
  const saveWhere = (w) => { setWhere(w); try { localStorage.setItem(LS_WHERE, w); } catch {} };

  async function getPack() {
    setDlError('');
    const job = downloadPack((p) => setDl(p));
    dlRef.current = job;
    setDl({ bytes: packBytes().have, total: packBytes().total });
    try {
      await job.promise;
    } catch {
      setDlError(tr('تعذّر التنزيل. تحقّق من الاتصال وحاول مرة أخرى؛ سيكمل من حيث توقف.'));
    }
    dlRef.current = null;
    setDl(null);
    setPack(packState());
  }
  useEffect(() => () => { if (dlRef.current) dlRef.current.cancel(); }, []);

  // ── session ──
  const [phase, setPhase] = useState('setup');   // setup | loading | live | done
  const [error, setError] = useState('');
  const [sess, setSess] = useState(null);
  const [, bump] = useState(0);
  const [level, setLevel] = useState(0);
  const [voice, setVoice] = useState(false);
  const [busy, setBusy] = useState(0);           // pieces being heard
  const [note, setNote] = useState('');
  const [mode, setMode] = useState('server');
  const [hints, setHints] = useState(0);
  const [recording, setRecording] = useState(null);   // { url, type }
  const micRef = useRef(null);
  const recRef = useRef(null);
  const sessRef = useRef(null);
  const liveRef = useRef(false);
  const textRef = useRef(null);
  const recUrlRef = useRef('');

  useEffect(() => () => {
    liveRef.current = false;
    if (micRef.current) micRef.current.stop().catch(() => {});
    if (recUrlRef.current) URL.revokeObjectURL(recUrlRef.current);
  }, []);

  async function start() {
    setError(''); setNote('');
    const a = Math.max(1, Math.min(from, max));
    const want = toDraft != null ? (+toDraft || a) : to;
    const b = Math.max(a, Math.min(want, max, a + MAX_AYAT - 1));
    setTo(b); setToDraft(null);
    try { localStorage.setItem(LS_LAST, JSON.stringify({ s: surah, a, b, hide })); } catch {}
    setPhase('loading');
    let ayat;
    try {
      const list = await fetchSurahAyahs(surah);
      ayat = list.filter((x) => x.number >= a && x.number <= b).map((x) => ({ s: surah, a: x.number, text: x.text }));
      if (!ayat.length) throw new Error('empty');
    } catch {
      setPhase('setup'); setError(tr('تعذّر تحميل نص الآيات. تحقّق من الاتصال.'));
      return;
    }
    let rec;
    try {
      rec = createRecognizer({ prefer: native && where === 'device' ? 'device' : 'auto', onMode: setMode });
    } catch (e) {
      setPhase('setup');
      setError(e.code === 'offline'
        ? (native ? tr('لا يوجد اتصال بالإنترنت. نزّل ملفات التسميع بدون إنترنت أولاً.') : tr('التسميع يحتاج اتصالاً بالإنترنت.'))
        : tr('نزّل ملفات التسميع بدون إنترنت أولاً.'));
      return;
    }
    setMode(rec.mode);
    recRef.current = rec;
    const s = createSession(buildExpected(ayat, { basmala: a === 1 }));
    sessRef.current = s; setSess(s); setHints(0);
    if (recUrlRef.current) { URL.revokeObjectURL(recUrlRef.current); recUrlRef.current = ''; setRecording(null); }
    try { if (engine.getSnapshot().playing) engine.pause(); } catch {}

    const onPiece = (samples) => {
      setBusy((n) => n + 1);
      rec.hear(samples).then((text) => {
        if (!liveRef.current && phaseRef.current !== 'finishing') return;
        const r = feed(sessRef.current, text);
        if (r.status === 'unclear') setNote(tr('لم يتضح ما قرأته هنا، أعد آخر جزء.'));
        else if (r.status === 'ok' || r.status === 'repeat') setNote('');
        bump((x) => x + 1);
      }).catch((e) => {
        setNote(e && e.code === 'limit' ? tr('وصلت إلى حد التسميع لهذه الساعة، حاول لاحقاً.')
          : e && e.code === 'busy' ? tr('التسميع مشغول الآن، حاول بعد لحظات.')
          : tr('تعذّر سماع هذا الجزء، أعده من فضلك.'));
      }).finally(() => setBusy((n) => n - 1));
    };
    try {
      micRef.current = await startMic({ onPiece, onLevel: setLevel, onVoice: setVoice });
    } catch (e) {
      const k = micErrorKind(e);
      setPhase('setup');
      setError(k === 'denied' ? tr('اسمح للتطبيق باستخدام الميكروفون من إعدادات الجهاز، ثم حاول مرة أخرى.')
        : k === 'none' ? tr('لا يوجد ميكروفون متاح على هذا الجهاز.')
        : k === 'busy' ? tr('الميكروفون مستخدم الآن في تطبيق آخر أو مكالمة.')
        : tr('تعذّر تشغيل الميكروفون.'));
      return;
    }
    liveRef.current = true;
    setPhase('live');
    requestAnimationFrame(() => textRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  // pieces still being heard when «finish» is pressed are waited for
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  async function stop() {
    if (!micRef.current) return;
    liveRef.current = false;
    setPhase('finishing'); phaseRef.current = 'finishing';
    const mic = micRef.current; micRef.current = null;
    const r = await mic.stop().catch(() => null);
    if (r && r.blob) { const url = URL.createObjectURL(r.blob); recUrlRef.current = url; setRecording({ url, type: r.type }); }
    // wait for the last pieces (at most ~20 s)
    const t0 = Date.now();
    await new Promise((res) => {
      const tick = () => (busyRef.current <= 0 || Date.now() - t0 > 20000 ? res() : setTimeout(tick, 200));
      tick();
    });
    finish(sessRef.current);
    bump((x) => x + 1);
    setPhase('done');
    setLevel(0); setVoice(false);
  }
  const busyRef = useRef(busy);
  busyRef.current = busy;

  function hint() {
    const s = sessRef.current;
    if (!s || s.pos >= s.words.length) return;
    // the next word is shown (it still has to be read)
    s.hint = Math.max(s.hint || 0, s.pos + 1);
    setHints((n) => n + 1);
  }

  function again() { setPhase('setup'); setSess(null); setNote(''); }

  const sum = useMemo(() => (sess && phase === 'done' ? summary(sess) : null), [sess, phase]);

  return (
    <div className={styles.page}>
      <PageHero
        eyebrow={tr('رحلة الحفظ')}
        title={tr('سمّع لنفسك')}
        ayah="وَرَتِّلِ الْقُرْآنَ تَرْتِيلًا"
        ayahRef={isRtl() ? 'سورة المزمل · ٤' : `${surahName(73)} 73:4`}
        sub={tr('اقرأ من حفظك بصوت مسموع، ونتابعك كلمة كلمة: نُظهر ما قرأته، ونعلّم على ما نسيته أو قرأته بخلاف المصحف.')}
      />

      <div className={`nq-wrap ${styles.wrap}`}>
        {phase === 'setup' && (
          <section className={`nq-card ${styles.setup}`} aria-labelledby="rc-setup">
            <h2 id="rc-setup" className={styles.h2}>{tr('ماذا ستُسمّع؟')}</h2>
            {(ward || last) && (
              <div className={styles.quick}>
                {ward && (
                  <button type="button" className="nq-btn ghost sm" onClick={() => { setToDraft(null); setSurah(ward.surah); setFrom(ward.startAyah); setTo(Math.min(ward.endAyah, ward.startAyah + MAX_AYAT - 1)); }}>
                    <Icon name="calendar" />{tr('ورد اليوم')}
                  </button>
                )}
                {last && (
                  <button type="button" className="nq-btn ghost sm" onClick={() => { setToDraft(null); setSurah(last.s); setFrom(last.a); setTo(last.b); }}>
                    <Icon name="repeat" />{tr('آخر تسميع: {s} {a}–{b}', { s: surahName(last.s), a: num(last.a), b: num(last.b) })}
                  </button>
                )}
              </div>
            )}
            <div className={styles.fields}>
              <label className={styles.field}>
                <span>{tr('السورة')}</span>
                <select value={surah} onChange={(e) => pickSurah(+e.target.value)}>
                  {SURAHS_META.map((m, i) => <option key={i + 1} value={i + 1}>{num(i + 1)}. {surahName(i + 1)}</option>)}
                </select>
              </label>
              <label className={styles.field}>
                <span>{tr('من الآية')}</span>
                <input type="number" inputMode="numeric" min={1} max={max} value={from}
                  onChange={(e) => { setToDraft(null); const v = Math.max(1, Math.min(max, +e.target.value || 1)); setFrom(v); if (to < v) setTo(v); if (to > v + MAX_AYAT - 1) setTo(v + MAX_AYAT - 1); }} />
              </label>
              <label className={styles.field}>
                <span>{tr('إلى الآية')}</span>
                <input type="number" inputMode="numeric" min={from} max={max} value={toDraft ?? to}
                  onChange={(e) => setToDraft(e.target.value)}
                  onBlur={() => { if (toDraft != null) { setTo(clampTo(+toDraft || from)); setToDraft(null); } }} />
              </label>
            </div>
            <p className={styles.small}>{tr('حتى {n} آية في المرة الواحدة.', { n: num(MAX_AYAT) })}</p>

            <div className="nq-seg" role="group" aria-label={tr('طريقة العرض')}>
              <button type="button" aria-pressed={hide} onClick={() => setHide(true)}>{tr('من الحفظ (الآيات مخفية)')}</button>
              <button type="button" aria-pressed={!hide} onClick={() => setHide(false)}>{tr('مع النظر في الآيات')}</button>
            </div>

            {native && (
              <div className={styles.offline}>
                <div className={styles.offTop}>
                  <Icon name="download" />
                  <div>
                    <b>{tr('التسميع بدون إنترنت')}</b>
                    <p>{pack === 'ready'
                      ? tr('ملفات التسميع على هذا الجهاز. بدون إنترنت يسمعك الجهاز نفسه، وقد يتأخر ظهور الكلمات قليلاً.')
                      : tr('نزّل ملفات التسميع مرة واحدة (نحو {m} ميغابايت) ليعمل التسميع بلا إنترنت.', { m: mb(packBytes().total) })}</p>
                  </div>
                </div>
                {dl ? (
                  <div className={styles.dl}>
                    <div className={styles.bar}><i style={{ width: `${Math.round((dl.bytes / Math.max(1, dl.total)) * 100)}%` }} /></div>
                    <span>{tr('{a} من {b} ميغابايت', { a: mb(dl.bytes), b: mb(dl.total) })}</span>
                    <button type="button" className="nq-btn ghost sm" onClick={() => dlRef.current && dlRef.current.cancel()}>{tr('إيقاف')}</button>
                  </div>
                ) : pack === 'ready' ? (
                  <div className={styles.offActs}>
                    <label className={styles.check}>
                      <input type="checkbox" checked={where === 'device'} onChange={(e) => saveWhere(e.target.checked ? 'device' : 'auto')} />
                      <span>{tr('استخدم الجهاز دائماً، حتى مع الإنترنت')}</span>
                    </label>
                    <button type="button" className="nq-btn ghost sm" onClick={async () => { await removePack(); setPack(packState()); saveWhere('auto'); }}>{tr('حذف الملفات')}</button>
                  </div>
                ) : (
                  <button type="button" className="nq-btn ghost sm" onClick={getPack}>
                    <Icon name="download" />{pack === 'partial' ? tr('إكمال التنزيل') : tr('تنزيل')}
                  </button>
                )}
                {dlError && <p className={styles.err} role="alert">{dlError}</p>}
              </div>
            )}

            {error && <p className={styles.err} role="alert">{error}</p>}
            <button type="button" className={`nq-btn gold ${styles.go}`} onClick={start}>
              <Icon name="mic" />{tr('ابدأ التسميع')}
            </button>
            <p className={styles.small}>{tr('لا يُحفظ صوتك على الخادم: يُسمع ثم يُحذف فوراً. تسجيلك يبقى على جهازك لتسمعه في النهاية.')}</p>
          </section>
        )}

        {phase === 'loading' && <p className={styles.wait} role="status">{tr('لحظة…')}</p>}

        {sess && phase !== 'setup' && phase !== 'loading' && (
          <section ref={textRef} className={styles.live} aria-label={tr('التسميع')}>
            {phase !== 'done' && (
              <div className={`nq-card ${styles.controls}`}>
                <button type="button" className={`${styles.micBtn} ${voice ? styles.on : ''}`} onClick={stop} disabled={phase === 'finishing'}
                  aria-label={tr('إنهاء التسميع')}>
                  <span className={styles.ring} style={{ transform: `scale(${1 + Math.min(0.22, level * 1.2)})` }} aria-hidden="true" />
                  <Icon name={phase === 'finishing' ? 'timer' : 'stop'} />
                </button>
                <div className={styles.status} role="status" aria-live="polite">
                  <b>{phase === 'finishing' ? tr('ننهي ما سمعناه…') : voice ? tr('نسمعك…') : tr('اقرأ، نحن نتابعك')}</b>
                  <small>
                    {mode === 'device' ? tr('يسمعك الجهاز (بدون إنترنت)') : tr('يسمعك خادم نور القرآن')}
                    {busy > 0 && ` · ${tr('نراجع ما قرأت…')}`}
                  </small>
                  {note && <small className={styles.noteMsg}>{note}</small>}
                </div>
                {hide && phase === 'live' && (
                  <button type="button" className="nq-btn ghost sm" onClick={hint}>{tr('أظهر الكلمة التالية')}</button>
                )}
              </div>
            )}

            {phase === 'done' && sum && (
              <div className={`nq-card ${styles.result}`}>
                <div className={styles.score}>
                  <b>{tr('{n}٪', { n: num(sum.accuracy) })}</b>
                  <span>{tr('{a} كلمة صحيحة من {b}', { a: num(sum.ok + sum.fixed), b: num(sum.reached) })}</span>
                </div>
                <ul className={styles.counts}>
                  <li className={styles.cWrong}><b>{num(sum.wrong)}</b>{tr('قرأتها بخلاف المصحف')}</li>
                  <li className={styles.cMissed}><b>{num(sum.missed)}</b>{tr('لم تقرأها')}</li>
                  <li className={styles.cFixed}><b>{num(sum.fixed)}</b>{tr('صحّحتها بالإعادة')}</li>
                  {hints > 0 && <li><b>{num(hints)}</b>{tr('استعنت بإظهار كلمة')}</li>}
                </ul>
                {sum.reached < sum.total && <p className={styles.small}>{tr('توقفت قبل نهاية المقطع: احتُسب ما قرأته فقط.')}</p>}
                {recording && (
                  <div className={styles.mine}>
                    <span>{tr('تسجيلك')}</span>
                    <audio controls src={recording.url} preload="metadata" />
                  </div>
                )}
                <div className={styles.acts}>
                  <button type="button" className="nq-btn gold" onClick={start}><Icon name="repeat" />{tr('سمّع مرة أخرى')}</button>
                  <button type="button" className="nq-btn ghost" onClick={again}>{tr('اختر مقطعاً آخر')}</button>
                  {sum.accuracy < 90 && hifz.surahStatus[surah] !== 'review' && (
                    <button type="button" className="nq-btn ghost" onClick={() => setSurahStatus(surah, 'review')}>
                      {tr('أضف السورة إلى المراجعة')}
                    </button>
                  )}
                </div>
                <p className={styles.small}>{tr('السماع الآلي قد يخطئ أحياناً، خاصة مع الضوضاء؛ إذا رأيت علامة على كلمة قرأتها صحيحة فأعد الجزء بوضوح.')}</p>
              </div>
            )}

            <Passage sess={sess} hide={hide && phase !== 'done'} tr={tr} />

            {phase === 'done' && sum && sum.mistakes.length > 0 && (
              <Mistakes sum={sum} sess={sess} reader={reader} tr={tr} />
            )}
          </section>
        )}

        <p className={styles.back}><Link to="/hifz"><Icon name="back" />{tr('رحلة الحفظ')}</Link></p>
      </div>
    </div>
  );
}

// The passage: ayat with each word marked. In «from memory» mode the words not read yet are
// shown as dots (the hint reveals the next one).
function Passage({ sess, hide, tr }) {
  const groups = [];
  sess.words.forEach((w, k) => {
    const key = `${w.s}:${w.a}`;
    let g = groups[groups.length - 1];
    if (!g || g.key !== key) { g = { key, s: w.s, a: w.a, words: [] }; groups.push(g); }
    g.words.push(k);
  });
  return (
    <div className={`nq-card ${styles.text}`} lang="ar" dir="rtl">
      {groups.map((g) => (
        <span key={g.key} className={styles.ayah}>
          {g.words.map((k) => {
            const st = sess.st[k], w = sess.words[k];
            const hidden = hide && st === 'pending' && !(sess.hint && k < sess.hint);
            return (
              <Fragment key={k}><span className={`${styles.w} ${styles['s_' + st]}`} title={st === 'wrong' ? tr('قرأتها بخلاف المصحف') : st === 'missed' ? tr('لم تقرأها') : undefined}>
                {hidden ? <span className={styles.dots} aria-label={tr('كلمة لم تُقرأ بعد')}>{'۰۰۰'}</span> : w.text}
              </span>{' '}</Fragment>
            );
          })}
          {g.a > 0 && <span className={styles.num} aria-label={tr('آية {n}', { n: num(g.a) })}>﴿{num(g.a, 'ar')}﴾</span>}
        </span>
      ))}
    </div>
  );
}

function Mistakes({ sum, sess, reader, tr }) {
  const audioRef = useRef(null);
  const [playing, setPlaying] = useState('');
  useEffect(() => () => { if (audioRef.current) audioRef.current.pause(); }, []);
  const play = (s, a) => {
    const key = `${s}:${a}`;
    if (audioRef.current) audioRef.current.pause();
    if (playing === key) { setPlaying(''); return; }
    try { if (engine.getSnapshot().playing) engine.pause(); } catch {}
    const el = new Audio(getAudioUrl(reader, s, a));
    el.onended = () => setPlaying('');
    el.play().catch(() => setPlaying(''));
    audioRef.current = el;
    setPlaying(key);
  };
  return (
    <section className={`nq-card ${styles.mist}`} aria-labelledby="rc-mist">
      <h2 id="rc-mist" className={styles.h2}>{tr('مواضع تحتاج مراجعة')}</h2>
      <ul>
        {sum.mistakes.map((m) => (
          <li key={`${m.s}:${m.a}`}>
            <div className={styles.mTop}>
              <b>{tr('{s}: آية {n}', { s: surahName(m.s), n: num(m.a) })}</b>
              {m.a > 0 && (
                <button type="button" className="nq-btn ghost sm" onClick={() => play(m.s, m.a)}>
                  <Icon name={playing === `${m.s}:${m.a}` ? 'pause' : 'play'} />{tr('استمع للآية')}
                </button>
              )}
            </div>
            {m.skipped ? (
              <p className={styles.mLine}>{tr('لم تقرأ هذه الآية.')}</p>
            ) : (
              <p className={styles.mLine} lang="ar" dir="rtl">
                {sess.words.map((w, k) => (w.s === m.s && w.a === m.a ? (
                  <Fragment key={k}><span className={`${styles.w} ${styles['s_' + sess.st[k]]}`}>{w.text}</span>{' '}</Fragment>
                ) : null))}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
