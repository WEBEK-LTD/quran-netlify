// ─── حِكم ومعلومات إسلامية (/wisdom) ─────────────────────────────────────────
// Ayat, hadith, lessons from the prophets' stories and facts about the Quran, each with its source
// and its meaning on the back. Shown as a turning ring of steel frames (src/motion/wisdomRing.js);
// «قائمة» shows the same cards as plain text, which is also what a device without 3D gets.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon, PageHero } from '../components/ornaments/Ornaments';
import { useTr } from '../l10n';
import { useAppearance } from '../appearance';
import { canRender3D } from '../motion/support';
import { useWisdom, WISDOM_KINDS, dailyOrder, cardText, savedWisdom, toggleSaved, refParts } from '../content/wisdom';
import { shareBlob } from '../share/shareFile';
import styles from './WisdomPage.module.css';

const VIEW = 'nq_wisdom_view';
const PAGE = 24;

/** Where the card comes from, inside the site. */
function sourceLink(x, tr) {
  const r = refParts(x.ref);
  if (r) return { to: `/reader?surah=${r.s}&ayah=${r.a}`, label: tr('افتح الآية في المصحف|wisdom'), icon: 'book' };
  if (x.story) return { to: `/prophets/${x.story}`, label: tr('اقرأ القصة كاملة|wisdom'), icon: 'doc' };
  if (x.kind === 'hadith') return { to: '/hadith', label: tr('افتح كتب الحديث|wisdom'), icon: 'scroll' };
  return null;
}

export default function WisdomPage() {
  const tr = useTr();
  const { lang, dir } = tr;
  const items = useWisdom();
  const { mode, qfont } = useAppearance();
  const [kind, setKind] = useState('');
  const [saved, setSaved] = useState(savedWisdom);
  const [view, setView] = useState(() => { try { return localStorage.getItem(VIEW) === 'list' ? 'list' : 'ring'; } catch { return 'ring'; } });
  const [no3D, setNo3D] = useState(() => !canRender3D());
  const [at, setAt] = useState({ i: 0, open: false });
  const [ready, setReady] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [msg, setMsg] = useState('');
  const host = useRef(null), ring = useRef(null), plate = useRef(null);

  const ordered = useMemo(() => dailyOrder(items), [items]);
  // the kept list does not change under the finger: a card let go stays until the filter changes
  const keptAt = useRef(saved);
  const list = useMemo(() => (kind === 'saved' ? keptAt.current.map(id => items.find(x => x.id === id)).filter(Boolean) : kind ? ordered.filter(x => x.kind === kind) : ordered), [kind, ordered, items]);
  const cards = useMemo(() => list.map(x => cardText(x, lang)), [list, lang]);
  const in3D = view === 'ring' && !no3D && mode !== 'contrast';
  const shown = list[at.i] || null, card = cards[at.i] || null;

  // the scene: made once per language and Quran font, then only its cards change
  const cardsNow = useRef(cards); cardsNow.current = cards;
  useEffect(() => {
    if (!in3D) return undefined;
    let off = false; setReady(false);
    const fail = () => { if (!off) setNo3D(true); };
    (async () => {
      try {
        const m = await import('../motion/wisdomPlates'); plate.current = m;
        const r = await m.openRing(host.current, { rtl: dir === 'rtl', lang, cancelled: () => off, onCard: (i, open) => setAt({ i, open }), onReady: () => setReady(true), onLost: fail });
        if (!r) return;
        ring.current = r; r.setCards(cardsNow.current.map(c => m.plateCard(c, lang, dir)));
      } catch { fail(); }
    })();
    return () => { off = true; ring.current?.dispose(); ring.current = null; };
  }, [in3D, lang, dir, qfont]);
  useEffect(() => { setAt({ i: 0, open: false }); setLimit(PAGE); if (ring.current) ring.current.setCards(cards.map(c => plate.current.plateCard(c, lang, dir))); }, [cards]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!msg) return undefined; const t = setTimeout(() => setMsg(''), 2600); return () => clearTimeout(t); }, [msg]);

  const choose = k => { keptAt.current = saved; setKind(k); };
  const changeView = v => { setView(v); try { localStorage.setItem(VIEW, v); } catch {} };
  const keep = x => { const had = saved.includes(x.id); setSaved(toggleSaved(x.id)); setMsg(had ? tr('أُزيلت من المحفوظة|wisdom') : tr('حُفظت على هذا الجهاز|wisdom')); };
  const share = async c => {
    try {
      const m = await import('../motion/wisdomPlates');
      const r = await shareBlob(await m.cardImage(c, lang, dir), { filename: `nur-alquran-${c.id}.png`, title: tr('حِكم ومعلومات إسلامية') });
      if (r === 'downloaded') setMsg(tr('حُفظت الصورة على جهازك|wisdom'));
    } catch { setMsg(tr('تعذّر تجهيز الصورة، حاول مرة أخرى|wisdom')); }
  };
  const onKey = e => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); ring.current?.turn((e.key === 'ArrowLeft') === (dir === 'rtl') ? 1 : -1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ring.current?.flip(); }
  };
  const spoken = c => (!c ? '' : at.open ? `${c.backTitle}. ${c.backAyah} ${c.back}. ${c.backSrc}` : `${c.cat}. ${c.big} ${c.arabic} ${c.text} ${c.gloss}. ${c.src}`);

  const chips = [['', tr('الكل|wisdom')], ...WISDOM_KINDS.map(k => [k.id, tr(`${k.label}|wisdom`)]), ['saved', tr('المحفوظة|wisdom')]];
  const tools = (x, c) => {
    const go = sourceLink(x, tr), on = saved.includes(x.id);
    return (
      <div className={styles.tools}>
        <button type="button" aria-pressed={on} onClick={() => keep(x)}><Icon name="bookmark" fill={on} />{on ? tr('محفوظة|wisdom') : tr('احفظ|wisdom')}</button>
        <button type="button" onClick={() => share(c)}><Icon name="share" />{tr('شارك صورة|wisdom')}</button>
        {go && <Link to={go.to}><Icon name={go.icon} />{go.label}</Link>}
      </div>
    );
  };

  return (
    <div className={styles.page}>
      <PageHero title={tr('حِكم ومعلومات إسلامية')} sub={tr('آيات وأحاديث وعِبر من قصص الأنبياء ومعلومات عن القرآن، ومع كل واحدة معناها ومصدرها.')} />
      <div className={`${styles.card} ${in3D ? '' : styles.plain}`}>
        <div className={styles.head}>
          <div className={styles.chips} role="group" aria-label={tr('نوع البطاقات|wisdom')}>
            {chips.map(([k, n]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => choose(k)}>{n}</button>)}
          </div>
          {!no3D && mode !== 'contrast' && (
            <button type="button" className={styles.switch} onClick={() => changeView(view === 'ring' ? 'list' : 'ring')}>
              <Icon name={view === 'ring' ? 'list' : 'repeat'} />{view === 'ring' ? tr('اعرضها قائمة|wisdom') : tr('اعرضها حلقة|wisdom')}
            </button>
          )}
        </div>

        {!list.length && (
          <div className={styles.empty}>
            <Icon name="bookmark" />
            <p>{tr('لا توجد بطاقات محفوظة بعد. اضغط «احفظ» تحت أي بطاقة لتجدها هنا.|wisdom')}</p>
            <button type="button" className="nq-btn gold" onClick={() => choose('')}>{tr('تصفّح كل البطاقات|wisdom')}</button>
          </div>
        )}

        {in3D && (
          <div hidden={!list.length}>
            <div ref={host} className={`${styles.view} ${ready ? styles.on : ''}`} tabIndex={0} role="group" aria-roledescription={tr('حلقة بطاقات|wisdom')} aria-label={tr('أدر الحلقة بإصبعك، والمس اللوح لتقرأ معناه|wisdom')} onKeyDown={onKey} />
            <p className={styles.say} aria-live="polite" lang={lang}>{spoken(card)}</p>
            <div className={styles.nav}>
              <button type="button" aria-label={tr('السابقة|wisdom')} disabled={list.length < 2} onClick={() => ring.current?.turn(-1)}><Icon name="back" className={styles.prev} /></button>
              <button type="button" className={styles.main} onClick={() => ring.current?.flip()}>{at.open ? tr('العودة إلى النص|wisdom') : card ? card.backTitle : ''}</button>
              <button type="button" aria-label={tr('التالية|wisdom')} disabled={list.length < 2} onClick={() => ring.current?.turn(1)}><Icon name="back" className={styles.next} /></button>
            </div>
            {shown && card && tools(shown, card)}
            <p className={styles.tip}>{tr('أدر الحلقة بإصبعك، والمس اللوح لتقرأ معناه|wisdom')}</p>
          </div>
        )}

        {!in3D && list.length > 0 && (
          <>
            <ul className={styles.list}>
              {list.slice(0, limit).map((x, i) => {
                const c = cards[i];
                return (
                  <li key={x.id}>
                    <span className={styles.cat}>{c.cat}</span>
                    {c.big && <b className={styles.big}>{c.big}</b>}
                    {c.arabic && <p className={c.quran ? styles.quran : styles.hadith} lang="ar" dir="rtl">{c.arabic}</p>}
                    {c.text && <p className={styles.text}>{c.text}</p>}
                    {c.gloss && <p className={styles.gloss}>{c.gloss}</p>}
                    <p className={styles.src}>{c.src}</p>
                    <details>
                      <summary>{c.backTitle}</summary>
                      {c.backAyah && <p className={styles.quran} lang="ar" dir="rtl">{c.backAyah}</p>}
                      {c.back && <p>{c.back}</p>}
                      {c.backSrc && <p className={styles.src}>{c.backSrc}</p>}
                    </details>
                    {tools(x, c)}
                  </li>
                );
              })}
            </ul>
            {limit < list.length && <div className={styles.more}><button type="button" className="nq-btn ghost" onClick={() => setLimit(limit + PAGE)}>{tr('اعرض المزيد|wisdom')}</button></div>}
          </>
        )}
      </div>
      <p className={styles.msg} role="status">{msg && <span>{msg}</span>}</p>
    </div>
  );
}
