// ─── /prophets/:id — one prophet's story ──────────────────────────────────────
// Picture of the place (Wikimedia Commons, with attribution), the story in sections, the Quran
// passages (links to the reader), lessons, the narrated episodes (StoryPlayer), the videos
// (YouTube, privacy-enhanced embed loaded only after a tap), previous / next and share.
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { PageHero, Icon, Badge8, Divider, toAr } from '../components/ornaments/Ornaments';
import { useTr, num, surahName } from '../l10n';
import { engine } from '../audio/controller';
import { NARRATORS, videosOf } from '../data/prophets/media';
import { storyPlayer } from './prophets/storyAudio';
import StoryPlayer from './prophets/StoryPlayer';
import { useProphets, pick, pickList, bodyLang, honorific, storyPath, stopWhenLeaving, SITE } from './prophets/shared';
import { isNative } from '../native/platform';
import styles from './ProphetStoryPage.module.css';

const VIDEO_PREVIEW = 4;

function refLabel(r, lang) {
  const range = r.b && r.b !== r.a ? `${num(r.a, lang)}–${num(r.b, lang)}` : num(r.a, lang);
  return `${surahName(r.s, lang)} ${range}`;
}

function Paragraphs({ text, lang }) {
  return String(text || '').split(/\n{1,}/).filter((p) => p.trim()).map((p, i) => (
    <p key={i} lang={lang} dir={lang === 'ar' ? 'rtl' : 'ltr'}>{p}</p>
  ));
}

function Videos({ videos, tr }) {
  const [open, setOpen] = useState('');
  const [all, setAll] = useState(false);
  const [blocked, setBlocked] = useState(false);
  useEffect(() => { setOpen(''); setAll(false); }, [videos]);
  useEffect(() => {
    // a voice room started: close the video (an embedded player cannot be paused from here)
    const onRoom = (e) => { if (e && e.detail && e.detail.active) setOpen(''); };
    window.addEventListener('nq-room-session', onRoom);
    return () => window.removeEventListener('nq-room-session', onRoom);
  }, []);
  if (!videos.length) return null;
  const shown = all ? videos : videos.slice(0, VIDEO_PREVIEW);
  const play = (id) => {
    if (engine.suspended) { setBlocked(true); return; }
    setBlocked(false);
    storyPlayer.pause();
    try { if (engine.getSnapshot().playing) engine.pause(); } catch {}
    if (isNative()) {
      // In the app the page's origin (capacitor://localhost) is not a web address, so YouTube refuses
      // the embedded player (error 153: no valid Referer). Play it in the in-app browser sheet
      // (SFSafariViewController / Chrome Custom Tab) on youtube.com instead; the app stays underneath.
      import('../native/browser').then(m => m.openExternal(`https://www.youtube.com/watch?v=${encodeURIComponent(id)}`)).catch(() => {});
      return;
    }
    setOpen(id);
  };
  return (
    <section className={styles.block} aria-labelledby="pv-h">
      <h2 id="pv-h" className={styles.h2}><Icon name="play" />{tr('شاهد القصة')}</h2>
      {blocked && <p className={styles.note} role="alert">{tr('لا يمكن التشغيل أثناء وجودك في غرفة صوتية.')}</p>}
      <ul className={styles.videos}>
        {shown.map((v) => {
          const narrator = NARRATORS.find((n) => n.id === v.narrator);
          return (
            <li key={v.id} className={`nq-card ${styles.video}`}>
              {open === v.id ? (
                <div className={styles.frame}>
                  <iframe
                    src={`https://www.youtube-nocookie.com/embed/${v.id}?autoplay=1&rel=0&playsinline=1`}
                    title={v.title || tr('فيديو')}
                    allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                    allowFullScreen
                    referrerPolicy="strict-origin-when-cross-origin"
                  />
                </div>
              ) : (
                <button type="button" className={styles.poster} onClick={() => play(v.id)} aria-label={tr('تشغيل الفيديو: {t}', { t: v.title || '' })}>
                  <span className={styles.posterArt} aria-hidden="true">
                    <span className={styles.posterPlay}><Icon name="play" fill /></span>
                  </span>
                </button>
              )}
              <div className={styles.videoText}>
                <span className={styles.videoTitle} dir="auto">{v.title}</span>
                {narrator && <span className={styles.videoBy}>{tr(narrator.name)} · YouTube</span>}
              </div>
            </li>
          );
        })}
      </ul>
      {videos.length > VIDEO_PREVIEW && (
        <button type="button" className={`nq-btn ghost sm ${styles.more}`} onClick={() => setAll((x) => !x)}>
          {all ? tr('عرض أقل') : tr('عرض كل الفيديوهات ({n})', { n: num(videos.length) })}
        </button>
      )}
      <p className={styles.small}>{tr('تُعرض الفيديوهات من قنوات الشيخين الرسمية على يوتيوب، ولا يُحمَّل المشغّل إلا بعد الضغط.')}</p>
    </section>
  );
}

export default function ProphetStoryPage() {
  const tr = useTr();
  const lang = tr.lang;
  const { id } = useParams();
  const prophets = useProphets();
  const i = prophets.findIndex((s) => String(s.id) === String(id));
  const story = i >= 0 ? prophets[i] : null;
  const prev = i > 0 ? prophets[i - 1] : null;
  const next = i >= 0 && i < prophets.length - 1 ? prophets[i + 1] : null;
  const [copied, setCopied] = useState(false);
  const [imgFailed, setImgFailed] = useState('');

  useEffect(() => () => stopWhenLeaving(storyPlayer), []);
  useEffect(() => { try { window.scrollTo(0, 0); } catch {} setCopied(false); }, [id]);

  const name = story ? pick(story.name, lang) : '';
  useEffect(() => {
    if (!story) return undefined;
    const old = document.title;
    document.title = `${name} — ${tr('قصص الأنبياء')} | ${tr('نور القرآن')}`;
    return () => { document.title = old; };
  }, [story, name]); // eslint-disable-line react-hooks/exhaustive-deps

  const bl = bodyLang(lang);
  const sections = useMemo(() => (story && Array.isArray(story.sections) ? story.sections : [])
    .map((sec) => ({ h: pick(sec.h, bl) || pick(sec.h, 'ar'), b: pick(sec.b, bl) || pick(sec.b, 'ar'), bodyIsAr: !(sec.b && sec.b[bl]) && bl !== 'ar' }))
    .filter((sec) => sec.h || sec.b), [story, bl]);

  if (!story) {
    return (
      <div className={styles.page}>
        <PageHero eyebrow={tr('قصص الأنبياء')} title={tr('القصة غير موجودة')} />
        <div className={`nq-wrap ${styles.wrap}`}>
          <div className={`nq-card ${styles.missing}`}>
            <p>{tr('لم نجد هذه القصة. ربما تغيّر الرابط.')}</p>
            <Link className="nq-btn gold" to="/prophets">{tr('كل قصص الأنبياء')}</Link>
          </div>
        </div>
      </div>
    );
  }

  const url = `${SITE}${storyPath(story.id)}`;
  const share = async () => {
    const data = { title: `${name} — ${tr('قصص الأنبياء')}`, text: pick(story.summary, lang), url };
    if (navigator.share) {
      try { await navigator.share(data); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2200); } catch {}
  };

  const img0 = story.media && story.media.image && story.media.image.thumb && story.media.image.thumb.startsWith('https://') ? story.media.image : null;
  const img = img0 && imgFailed !== img0.thumb ? img0 : null;   // a picture that does not load is left out
  const refs = Array.isArray(story.refs) ? story.refs.filter((r) => r && r.s >= 1 && r.s <= 114 && r.a >= 1) : [];
  const lessons = pickList(story.lessons, lang);
  const videos = videosOf(story.media);
  const fallbackNote = lang !== 'ar' && lang !== 'en';
  const honor = honorific(story.id, tr);

  return (
    <div className={styles.page}>
      <PageHero
        eyebrow={tr('قصص الأنبياء · {n} من {t}', { n: toAr(i + 1), t: toAr(prophets.length) })}
        title={<>{name} <span className={styles.honor}>{honor}</span></>}
        sub={pick(story.epithet, lang)}
      >
        <button type="button" className="nq-btn ghost sm" onClick={share}>
          <Icon name={copied ? 'check' : 'share'} />{copied ? tr('تم نسخ الرابط') : tr('مشاركة القصة')}
        </button>
        <Link className="nq-btn ghost sm" to="/prophets"><Icon name="list" />{tr('كل القصص')}</Link>
      </PageHero>

      <div className={`nq-wrap ${styles.wrap}`}>
        <div className={styles.layout}>
          <div className={styles.main}>
            {img && (
              <figure className={styles.figure}>
                <img src={img.thumb} alt={img.title || pick(story.place, lang)} loading="lazy" decoding="async" onError={() => setImgFailed(img.thumb)} />
                <figcaption>
                  <span dir="auto">{img.title}</span>
                  <span>
                    {img.author && <>{tr('تصوير: {a}', { a: img.author })} · </>}
                    {img.licenseUrl ? <a href={img.licenseUrl} target="_blank" rel="noopener noreferrer">{img.license}</a> : img.license}
                    {img.page && <> · <a href={img.page} target="_blank" rel="noopener noreferrer">{tr('ويكيميديا كومنز')}</a></>}
                  </span>
                </figcaption>
              </figure>
            )}

            <section className={`nq-card ${styles.summary}`}>
              <p className={styles.lead}>{pick(story.summary, lang)}</p>
              <dl className={styles.facts}>
                {story.place && (
                  <div><dt><Icon name="pin" />{tr('المكان')}</dt><dd>{pick(story.place, lang)}</dd></div>
                )}
                {story.people && (
                  <div><dt><Icon name="users" />{tr('القوم')}</dt><dd>{pick(story.people, lang)}</dd></div>
                )}
              </dl>
            </section>

            <article className={styles.story} aria-label={tr('القصة')}>
              {fallbackNote && <p className={styles.note}><Icon name="globe" />{tr('النص الكامل للقصة متاح بالعربية والإنجليزية، ونعرضه هنا بالإنجليزية.')}</p>}
              {sections.map((sec, k) => (
                <section key={k} className={styles.section}>
                  <h2 className={styles.secH} lang={sec.bodyIsAr ? 'ar' : bl} dir="auto">
                    <Badge8 size={34}>{toAr(k + 1)}</Badge8>
                    <span>{sec.h}</span>
                  </h2>
                  <Paragraphs text={sec.b} lang={sec.bodyIsAr ? 'ar' : bl} />
                </section>
              ))}
            </article>

            {lessons.length > 0 && (
              <section className={`nq-card ${styles.lessons}`} aria-labelledby="pl-h">
                <h2 id="pl-h" className={styles.h2}><Icon name="star" />{tr('دروس وعبر')}</h2>
                <ul>{lessons.map((l, k) => <li key={k}>{l}</li>)}</ul>
              </section>
            )}

            <Videos videos={videos} tr={tr} />
          </div>

          <aside className={styles.side}>
            <div className={styles.playerSlot}>
              <StoryPlayer storyId={story.id} storyName={name} media={story.media} tr={tr} />
            </div>
            {refs.length > 0 && (
              <section className={`nq-card ${styles.refs}`} aria-labelledby="pr-h">
                <h2 id="pr-h" className={styles.h2}><Icon name="book" />{tr('في القرآن الكريم')}</h2>
                <ul>
                  {refs.map((r, k) => (
                    <li key={k}>
                      <Link to={`/reader?surah=${r.s}&ayah=${r.a}`}>
                        <span>{refLabel(r, lang)}</span>
                        <Icon name="back" className={styles.chev} />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </aside>
        </div>

        <Divider style={{ margin: '36px 0 24px' }} />

        <nav className={styles.pager} aria-label={tr('التنقل بين القصص')}>
          {prev ? (
            <Link className={`nq-card ${styles.pg} ${styles.pgPrev}`} to={storyPath(prev.id)}>
              <small>{tr('القصة السابقة')}</small>
              <b>{pick(prev.name, lang)}</b>
            </Link>
          ) : <span />}
          {next ? (
            <Link className={`nq-card ${styles.pg} ${styles.pgNext}`} to={storyPath(next.id)}>
              <small>{tr('القصة التالية')}</small>
              <b>{pick(next.name, lang)}</b>
            </Link>
          ) : <span />}
        </nav>
      </div>
    </div>
  );
}
