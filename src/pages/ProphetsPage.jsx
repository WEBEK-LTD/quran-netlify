// ─── /prophets — the stories of the 25 prophets named in the Quran ────────────
// A chronological timeline (Adam … Muhammad ﷺ) with search and a "has audio" filter. Texts and
// links are bundled and overridden by the admins' edits (src/pages/prophets/shared.js).
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { PageHero, Icon, Badge8, toAr } from '../components/ornaments/Ornaments';
import { useTr, num } from '../l10n';
import { useProphets, pick, honorific, storyPath, stopWhenLeaving } from './prophets/shared';
import { hasAudio, videosOf, episodes, NARRATORS } from '../data/prophets/media';
import { storyPlayer } from './prophets/storyPlayer';
import styles from './ProphetsPage.module.css';

const norm = (s) => String(s || '').toLowerCase()
  .replace(/[ً-ْٰـ]/g, '')            // tashkeel, tatweel
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .normalize('NFD').replace(/[̀-ͯ]/g, '');       // latin accents

function haystack(s) {
  const parts = [];
  for (const k of ['name', 'epithet', 'place', 'people', 'summary']) {
    const v = s[k];
    if (typeof v === 'string') parts.push(v);
    else if (v) parts.push(...Object.values(v));
  }
  return norm(parts.join(' '));
}

export default function ProphetsPage() {
  const tr = useTr();
  const lang = tr.lang;
  const prophets = useProphets();
  const [search, setSearch] = useState('');
  const [onlyAudio, setOnlyAudio] = useState(false);
  const snap = useSyncExternalStore(storyPlayer.subscribe, storyPlayer.getSnapshot, storyPlayer.getSnapshot);

  useEffect(() => () => stopWhenLeaving(storyPlayer), []);

  const index = useMemo(() => prophets.map((s) => ({ s, h: haystack(s) })), [prophets]);
  const q = norm(search.trim());
  const shown = index.filter(({ s, h }) => (!onlyAudio || hasAudio(s.media)) && (!q || h.includes(q))).map((x) => x.s);
  const audioCount = prophets.filter((s) => hasAudio(s.media)).length;

  // what is playing (if the visitor came back from a story while listening)
  const playingStory = snap.ep && prophets.find((s) => NARRATORS.some((n) => episodes(s.media, n.id).some((e) => e.url === snap.ep.url)));

  return (
    <div className={styles.page}>
      <PageHero
        eyebrow={tr('من القرآن الكريم')}
        title={tr('قصص الأنبياء')}
        ayah="لَقَدْ كَانَ فِي قَصَصِهِمْ عِبْرَةٌ لِّأُولِي الْأَلْبَابِ"
        ayahRef={tr('يوسف: {n}', { n: toAr(111) })}
        sub={tr('قصص الأنبياء الخمسة والعشرين المذكورين في القرآن، من آدم إلى محمد ﷺ، مع الآيات والدروس، وتسجيلات صوتية بإذن من الشيخ نبيل العوضي والدكتور طارق السويدان.')}
      />

      <div className={`nq-wrap ${styles.wrap}`}>
        {playingStory && (
          <div className={`nq-card ${styles.now}`} role="status">
            <button type="button" className={styles.nowBtn} onClick={() => storyPlayer.toggle()}
              aria-label={snap.playing ? tr('إيقاف مؤقت') : tr('تشغيل')}>
              <Icon name={snap.playing ? 'pause' : 'play'} fill />
            </button>
            <span className={styles.nowText}>
              <small>{snap.playing ? tr('يُشغَّل الآن') : tr('متوقف مؤقتًا')}</small>
              <b dir="auto">{snap.ep.title}</b>
            </span>
            <Link className="nq-btn ghost sm" to={storyPath(playingStory.id)}>{tr('افتح القصة')}</Link>
          </div>
        )}

        <div className={styles.tools}>
          <label className={`nq-input ${styles.search}`}>
            <Icon name="search" />
            <span className="nq-sr">{tr('ابحث في قصص الأنبياء')}</span>
            <input value={search} onChange={(e) => setSearch(e.target.value)} type="search" dir={tr.dir}
              placeholder={tr('ابحث باسم النبي أو المكان أو القوم…')} />
            {search && (
              <button type="button" className={styles.clear} onClick={() => setSearch('')} aria-label={tr('مسح البحث')}><Icon name="x" /></button>
            )}
          </label>
          <div className="nq-seg" role="group" aria-label={tr('تصفية القصص')}>
            <button type="button" aria-pressed={!onlyAudio} onClick={() => setOnlyAudio(false)}>
              {tr('الكل|stories')} <small className="nq-num">{toAr(prophets.length)}</small>
            </button>
            <button type="button" aria-pressed={onlyAudio} onClick={() => setOnlyAudio(true)}>
              <Icon name="head" />{tr('فيها تسجيل صوتي')} <small className="nq-num">{toAr(audioCount)}</small>
            </button>
          </div>
        </div>

        {shown.length === 0 ? (
          <div className={`nq-card ${styles.empty}`}>
            <Icon name="search" />
            <p>{tr('لا توجد قصة بهذا الاسم.')}</p>
            {(search || onlyAudio) && (
              <button type="button" className="nq-btn ghost sm" onClick={() => { setSearch(''); setOnlyAudio(false); }}>{tr('عرض كل القصص')}</button>
            )}
          </div>
        ) : (
          <ol className={styles.timeline}>
            {shown.map((s) => {
              const audio = NARRATORS.reduce((n, x) => n + episodes(s.media, x.id).length, 0);
              const videos = videosOf(s.media).length;
              const narrators = NARRATORS.filter((n) => episodes(s.media, n.id).length > 0);
              return (
                <li key={s.id} className={styles.item}>
                  <span className={styles.dot} aria-hidden="true"><Badge8>{toAr(Number(s.order) || '')}</Badge8></span>
                  <Link to={storyPath(s.id)} className={`nq-card ${styles.card}`}>
                    <span className={styles.cardTop}>
                      <span className={styles.name}>
                        {pick(s.name, lang)}
                        {(lang === 'ar' || lang === 'ur' || s.id === 'muhammad') && <small className={styles.honor}>{honorific(s.id, tr)}</small>}
                      </span>
                      <Icon name="back" className={styles.chev} />
                    </span>
                    {s.epithet && <span className={styles.epithet}>{pick(s.epithet, lang)}</span>}
                    {s.place && (
                      <span className={styles.place}><Icon name="pin" />{pick(s.place, lang)}</span>
                    )}
                    {(audio > 0 || videos > 0) && (
                      <span className={styles.badges}>
                        {audio > 0 && (
                          <span className="nq-pill" title={narrators.map((n) => tr(n.short)).join(' · ')}>
                            <Icon name="head" />{tr('{n} تسجيل صوتي', { n: num(audio) })}
                          </span>
                        )}
                        {videos > 0 && (
                          <span className="nq-pill"><Icon name="play" />{tr('{n} فيديو', { n: num(videos) })}</span>
                        )}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}
