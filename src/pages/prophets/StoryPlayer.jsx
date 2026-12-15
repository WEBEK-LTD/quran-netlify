// The narrated episodes of one story: narrator choice, episode list, play / pause, seek, ±15 s,
// speed, resume, and (in the app) keeping an episode on the phone. One shared <audio>: storyPlayer.js.
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Icon } from '../../components/ornaments/Ornaments';
import { num } from '../../l10n';
import { NARRATORS, episodes, sourceName } from '../../data/prophets/media';
import { storyPlayer, SKIP, RATE_STEPS, savedPosition } from './storyPlayer';
import {
  canDownloadStories, initStoryDownloads, isStoryDownloaded, isStoryDownloading,
  downloadStory, removeStory, onStoryDownloadsChange,
} from './storyDownloads';
import { clock } from './shared';
import styles from './StoryPlayer.module.css';

const NARRATOR_KEY = 'nq_story_narrator';
const readNarrator = () => { try { return localStorage.getItem(NARRATOR_KEY) || ''; } catch { return ''; } };

// circular arrow with the number of seconds (back: anticlockwise, forward: clockwise)
function SkipIcon({ n, fwd = false }) {
  return (
    <span className={styles.skip} aria-hidden="true">
      <svg viewBox="0 0 24 24" className="nq-ico" style={fwd ? { transform: 'scaleX(-1)' } : undefined}>
        <path d="M5.2 8.5A8 8 0 1 1 4 12.5 M4.6 3.8v4.9h4.9" />
      </svg>
      <b className="nq-num">{n}</b>
    </span>
  );
}

function useDownloads(enabled) {
  const [, force] = useState(0);
  useEffect(() => {
    if (!enabled) return undefined;
    initStoryDownloads();
    return onStoryDownloadsChange(() => force((n) => n + 1));
  }, [enabled]);
}

export default function StoryPlayer({ storyId, storyName, media, tr }) {
  const snap = useSyncExternalStore(storyPlayer.subscribe, storyPlayer.getSnapshot, storyPlayer.getSnapshot);
  const lists = useMemo(() => Object.fromEntries(NARRATORS.map((n) => [n.id, episodes(media, n.id)])), [media]);
  const available = NARRATORS.filter((n) => lists[n.id].length > 0);
  // the narrator of the episode playing, else the last one chosen, else the first with episodes
  const playingNarrator = snap.ep && available.find((n) => lists[n.id].some((e) => e.url === snap.ep.url));
  const [narrator, setNarrator] = useState(() => {
    const saved = readNarrator();
    return (available.find((n) => n.id === saved) || available[0] || NARRATORS[0]).id;
  });
  useEffect(() => {          // another story with other narrators
    if (!lists[narrator] || !lists[narrator].length) setNarrator((playingNarrator || available[0] || NARRATORS[0]).id);
  }, [storyId, available.map((x) => x.id).join()]); // eslint-disable-line react-hooks/exhaustive-deps

  const canDl = canDownloadStories();
  useDownloads(canDl);
  const [dlError, setDlError] = useState('');

  const list = lists[narrator] || [];
  const n = NARRATORS.find((x) => x.id === narrator) || NARRATORS[0];
  const mine = !!snap.ep && list.some((e) => e.url === snap.ep.url);
  const current = mine ? snap.ep : null;
  // the episode the big button starts: the one playing here, else the first one with a saved position
  const [picked, setPicked] = useState(null);
  const target = current || (picked && list.find((e) => e.url === picked)) || list.find((e) => savedPosition(e.url) > 0) || list[0] || null;

  if (!available.length) {
    return (
      <section className={`nq-card ${styles.box}`} aria-labelledby="sp-h">
        <h2 id="sp-h" className={styles.h2}><Icon name="head" />{tr('استمع إلى القصة')}</h2>
        <p className={styles.none}>{tr('لا يتوفر تسجيل صوتي لهذه القصة بعد.')}</p>
      </section>
    );
  }

  const meta = { artist: tr(n.name), album: tr('قصص الأنبياء') + ' — ' + storyName };
  meta._for = () => meta;
  const start = (ep) => { setPicked(ep.url); storyPlayer.load(ep, meta, { autoplay: true, list }); };
  const toggleMain = () => {
    if (mine) storyPlayer.toggle();
    else if (target) start(target);
  };

  const chooseNarrator = (id) => {
    setNarrator(id);
    setPicked(null);
    try { localStorage.setItem(NARRATOR_KEY, id); } catch {}
  };

  const dur = mine ? snap.duration : (target && target.duration) || 0;
  const time = mine ? snap.time : (target ? savedPosition(target.url) : 0);
  const playing = mine && snap.playing;
  const loading = mine && (snap.status === 'loading' || snap.buffering) && snap.playing;
  const err = mine ? snap.error : (snap.error === 'room' ? 'room' : '');
  const pct = dur ? Math.min(100, (time / dur) * 100) : 0;

  const nextRate = () => {
    const i = RATE_STEPS.indexOf(snap.rate);
    storyPlayer.setRate(RATE_STEPS[(i + 1) % RATE_STEPS.length]);
  };

  const download = async (ep) => {
    setDlError('');
    const ok = await downloadStory(ep.url);
    if (!ok) setDlError(tr('تعذّر تحميل الحلقة. تحقق من اتصالك ومساحة التخزين ثم حاول مرة أخرى.'));
  };

  return (
    <section className={`nq-card ${styles.box}`} aria-labelledby="sp-h">
      <h2 id="sp-h" className={styles.h2}><Icon name="head" />{tr('استمع إلى القصة')}</h2>

      <div className={`nq-seg ${styles.narrators}`} role="group" aria-label={tr('اختر الراوي')}>
        {NARRATORS.map((x) => (
          <button key={x.id} type="button" aria-pressed={narrator === x.id} disabled={!lists[x.id].length}
            onClick={() => chooseNarrator(x.id)} title={lists[x.id].length ? undefined : tr('غير متاح لهذه القصة')}>
            {tr(x.short)}
            <small className="nq-num">{lists[x.id].length ? num(lists[x.id].length) : '—'}</small>
          </button>
        ))}
      </div>

      <div className={styles.deck}>
        <p className={styles.epTitle} dir="auto">{target ? target.title : ''}</p>
        <div className={styles.seek} dir="ltr">
          <input type="range" min="0" max={Math.max(1, Math.floor(dur))} step="1" value={Math.floor(time)}
            disabled={!mine || !dur} aria-label={tr('موضع التشغيل')} aria-valuetext={clock(time)}
            style={{ '--p': pct + '%' }}
            onChange={(e) => storyPlayer.seek(Number(e.target.value))} />
          <div className={styles.times}>
            <span className="nq-num">{clock(time, num)}</span>
            <span className="nq-num">{dur ? clock(dur, num) : '—'}</span>
          </div>
        </div>
        <div className={styles.controls} dir="ltr">
          <button type="button" className={styles.speed} onClick={nextRate} aria-label={tr('سرعة التشغيل')}>
            <span className="nq-num">{num(snap.rate)}×</span>
          </button>
          <button type="button" className="nq-ibtn" disabled={!mine} onClick={() => storyPlayer.skip(-SKIP)} aria-label={tr('رجوع {n} ثانية', { n: num(SKIP) })}>
            <SkipIcon n={num(SKIP)} />
          </button>
          <button type="button" className={`${styles.play} ${playing ? styles.playOn : ''}`} onClick={toggleMain}
            aria-label={playing ? tr('إيقاف مؤقت') : tr('تشغيل')}>
            {loading ? <span className={styles.spinner} aria-hidden="true" /> : <Icon name={playing ? 'pause' : 'play'} fill />}
          </button>
          <button type="button" className="nq-ibtn" disabled={!mine} onClick={() => storyPlayer.skip(SKIP)} aria-label={tr('تقديم {n} ثانية', { n: num(SKIP) })}>
            <SkipIcon n={num(SKIP)} fwd />
          </button>
          <span className={styles.speedSpacer} aria-hidden="true" />
        </div>
        {err && (
          <p className={styles.err} role="alert">
            {err === 'room' ? tr('لا يمكن التشغيل أثناء وجودك في غرفة صوتية.')
              : err === 'blocked' ? tr('اضغط زر التشغيل لبدء الاستماع.')
                : tr('تعذّر تشغيل الحلقة. تحقق من اتصالك ثم حاول مرة أخرى.')}
          </p>
        )}
      </div>

      <ol className={styles.eps} aria-label={tr('الحلقات')}>
        {list.map((ep, i) => {
          const on = mine && snap.ep.url === ep.url;
          const pos = savedPosition(ep.url);
          const have = canDl && isStoryDownloaded(ep.url);
          const busy = canDl && isStoryDownloading(ep.url);
          return (
            <li key={ep.url} className={`${styles.ep} ${on ? styles.epOn : ''}`}>
              <button type="button" className={styles.epMain} onClick={() => (on ? storyPlayer.toggle() : start(ep))}
                aria-current={on ? 'true' : undefined}>
                <span className={styles.epNum} aria-hidden="true">
                  {on && snap.playing ? <span className={styles.wave}><i /><i /><i /></span> : <b className="nq-num">{num(i + 1)}</b>}
                </span>
                <span className={styles.epText}>
                  <span className={styles.epName} dir="auto">{ep.title}</span>
                  <span className={styles.epMeta}>
                    {ep.duration > 0 && <span className="nq-num">{clock(ep.duration, num)}</span>}
                    {pos > 0 && !on && <span className={styles.resume}>{tr('توقفت عند {t}', { t: clock(pos, num) })}</span>}
                    {have && <span className={styles.saved}><Icon name="check" />{tr('محفوظة على الجهاز')}</span>}
                  </span>
                </span>
              </button>
              {canDl && (
                busy ? (
                  <span className={styles.dl} role="status" aria-label={tr('جارٍ التحميل…')}><span className={styles.spinner} /></span>
                ) : have ? (
                  <button type="button" className={styles.dl} onClick={() => removeStory(ep.url)} aria-label={tr('حذف النسخة المحفوظة')} title={tr('حذف النسخة المحفوظة')}>
                    <Icon name="x" />
                  </button>
                ) : (
                  <button type="button" className={styles.dl} onClick={() => download(ep)} aria-label={tr('تحميل للاستماع بدون إنترنت')} title={tr('تحميل للاستماع بدون إنترنت')}>
                    <Icon name="download" />
                  </button>
                )
              )}
            </li>
          );
        })}
      </ol>
      {dlError && <p className={styles.err} role="alert">{dlError}</p>}

      <p className={styles.credit}>
        <span>{tr(n.credit)}</span>
        {target && sourceName(target) && (
          <span>
            {tr('المصدر:')}{' '}
            <a href={target.page || target.url} target="_blank" rel="noopener noreferrer">{tr(sourceName(target))}</a>
          </span>
        )}
      </p>
    </section>
  );
}
