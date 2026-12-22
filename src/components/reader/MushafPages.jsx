// «صفحة كاملة»: the printed Madani mushaf, one page at a time (604 pages, the print's own
// 15 lines), turned with a swipe, the arrows or the buttons. Every ayah on the page is a target:
// a tap recites from it, a long press (right click, context-menu key) opens its tools — the same
// as the other views. The recited ayah is highlighted and the page follows the recitation.
import { useEffect, useMemo, useRef, useState } from 'react';
import { SURAHS_META } from '../../data';
import { useTr, num, surahName } from '../../l10n';
import { quranTr } from '../../locales/quran';
import { Icon } from '../ornaments/Ornaments';
import { BASMALA_TEXT } from './ayahItems';
import { PAGES, loadPage, loadPageFont, prefetchPage, fontFamily, pageOf, juzOfPage, firstAyahOf, keptCount, downloadAll } from '../../mushaf/madani';
import styles from './MushafPages.module.css';

const LONG_PRESS_MS = 480;
const LS_KEY = 'nq_mushaf_page';
const LINE = 1.75;           // line height, in font sizes
const WIDTH_EM = 19.3 + 1.4; // a full line of the print is up to 19 font sizes wide, plus the page's side padding

/** Is surah s (any of its ayahs) on page n? */
function surahOnPage(s, n) {
  const count = SURAHS_META[s - 1][2];
  return pageOf(s, 1) <= n && n <= pageOf(s, count);
}

export default function MushafPages({ surah, ayah, playing, buffering, selected, follow, immersive, onAyah, onPage }) {
  const tr = quranTr(useTr());
  const [page, setPage] = useState(() => {
    const p = pageOf(surah, ayah || 1);
    try {
      const kept = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
      if (kept && kept.n >= 1 && kept.n <= PAGES && surahOnPage(surah, kept.n) && (!ayah || ayah <= 1)) return kept.n;
    } catch {}
    return p;
  });
  const [data, setData] = useState(null);        // { n, lines } once loaded
  const [font, setFont] = useState(0);           // page whose font is ready
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [fs, setFs] = useState(30);
  const wrap = useRef(null);
  const press = useRef(null);
  const suppress = useRef(0);
  const swipe = useRef(null);

  // load the page and its font; the next and previous ones in the background
  useEffect(() => {
    let alive = true;
    setError(false);
    loadPage(page).then(d => { if (alive) setData({ n: page, lines: d.l }); }).catch(() => { if (alive) setError(true); });
    loadPageFont(page).then(ok => { if (alive && ok) setFont(page); });
    const t = setTimeout(() => { prefetchPage(page + 1); prefetchPage(page - 1); prefetchPage(page + 2); }, 600);
    try { localStorage.setItem(LS_KEY, JSON.stringify({ n: page, at: Date.now() })); } catch {}
    return () => { alive = false; clearTimeout(t); };
  }, [page, retry]);

  // tell the reader which surah / ayah this page opens with (title, «continue reading»)
  useEffect(() => {
    const [s, a] = firstAyahOf(page);
    onPage && onPage(page, s, a);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  // another surah picked elsewhere (the index, search, a link): open its page
  useEffect(() => {
    if (!surahOnPage(surah, page)) setPage(pageOf(surah, ayah || 1));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surah]);

  // follow the recitation onto the next page
  useEffect(() => {
    if (!follow || !playing) return;
    const p = pageOf(playing.s, playing.a);
    if (p !== page) setPage(p);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [follow, playing && playing.s, playing && playing.a]);

  // font size from the space there is (and the screen height in full screen)
  useEffect(() => {
    const el = wrap.current;
    if (!el) return undefined;
    const fit = () => {
      const w = el.clientWidth - 6;   // the page's borders
      let f = w / WIDTH_EM;
      if (immersive) f = Math.min(f, (window.innerHeight - 130) / (15 * LINE + 2.6));   // + the page's top line, number and padding
      setFs(Math.max(12, Math.min(48, f)));
    };
    fit();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    if (ro) ro.observe(el);
    window.addEventListener('resize', fit);
    return () => { if (ro) ro.disconnect(); window.removeEventListener('resize', fit); };
  }, [immersive]);

  const go = n => { if (n >= 1 && n <= PAGES && n !== page) { setPage(n); setData(d => (d && d.n === n ? d : null)); } };

  // keys: in a right-to-left book the next page is on the left
  useEffect(() => {
    const onKey = e => {
      const t = e.target;
      if (t instanceof Element && t.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(page + 1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); go(page - 1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ── taps, long presses and swipes ──
  const target = e => {
    const el = e.target instanceof Element ? e.target.closest('[data-s]') : null;
    return el ? { s: +el.getAttribute('data-s'), a: +el.getAttribute('data-a') } : null;
  };
  const cancelPress = () => { if (press.current) { clearTimeout(press.current.timer); press.current = null; } };
  const handlers = {
    onClick(e) {
      if (Date.now() < suppress.current) return;
      const t = target(e);
      if (t) onAyah(t.s, t.a, 'play');
    },
    onKeyDown(e) {
      const t = target(e);
      if (!t) return;
      if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) { e.preventDefault(); onAyah(t.s, t.a, 'tools'); return; }
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) onAyah(t.s, t.a, 'play'); }
    },
    onContextMenu(e) {
      const t = target(e);
      if (!t) return;
      e.preventDefault();
      cancelPress();
      suppress.current = Date.now() + 700;
      onAyah(t.s, t.a, 'tools');
    },
    onPointerDown(e) {
      swipe.current = { x: e.clientX, y: e.clientY, at: Date.now() };
      if (e.button !== 0 || e.pointerType === 'mouse') return;
      const t = target(e);
      if (!t) return;
      cancelPress();
      press.current = {
        x: e.clientX, y: e.clientY,
        timer: setTimeout(() => {
          press.current = null;
          suppress.current = Date.now() + 700;
          try { navigator.vibrate && navigator.vibrate(12); } catch {}
          onAyah(t.s, t.a, 'tools');
        }, LONG_PRESS_MS),
      };
    },
    onPointerMove(e) {
      const p = press.current;
      if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) cancelPress();
    },
    onPointerUp(e) {
      cancelPress();
      const sw = swipe.current;
      swipe.current = null;
      if (!sw) return;
      const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && Date.now() - sw.at < 800) {
        suppress.current = Date.now() + 400;
        go(dx > 0 ? page + 1 : page - 1);   // a swipe to the right brings the next page (right-to-left book)
      }
    },
    onPointerCancel() { cancelPress(); swipe.current = null; },
  };

  const lines = data && data.n === page ? data.lines : null;
  const withFont = font === page;
  const juz = juzOfPage(page);
  const surahsHere = useMemo(() => {
    if (!lines) return [firstAyahOf(page)[0]];
    const set = [];
    for (const l of lines) for (const k of l.k || []) if (!set.includes(k[0])) set.push(k[0]);
    return set.length ? set : [firstAyahOf(page)[0]];
  }, [lines, page]);

  const isSel = (s, a) => !!selected && selected.s === s && selected.a === a;
  const isPlay = (s, a) => !!playing && playing.s === s && playing.a === a;

  function renderLine(l, i) {
    if (l.t === 's') {
      const meta = SURAHS_META[l.s - 1];
      return (
        <div key={i} className={styles.head} style={{ height: `${LINE}em` }}>
          <svg viewBox="0 0 400 62" preserveAspectRatio="none" aria-hidden="true">
            <path d="M26 4H374L396 31 374 58H26L4 31Z" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <path d="M34 10H366L382 31 366 52H34L18 31Z" style={{ fill: 'var(--hl)' }} stroke="currentColor" strokeOpacity=".5" strokeWidth="1" />
          </svg>
          <h2 lang="ar">سورة {meta[0]}</h2>
        </div>
      );
    }
    if (l.t === 'b') {
      return <div key={i} className={styles.basm} lang="ar" style={{ height: `${LINE}em` }}>{BASMALA_TEXT}</div>;
    }
    if (l.t !== 'a') return <div key={i} style={{ height: `${LINE}em` }} />;
    // the line's glyph groups (or words, before the font is here) shared out between its ayahs
    const toks = (withFont ? l.g : l.x).split(' ');
    const total = l.k.reduce((n, k) => n + k[2], 0);
    const runs = [];
    let at = 0;
    for (const [s, a, n] of l.k) {
      const part = toks.length === total ? toks.slice(at, at + n) : (runs.length ? [] : toks);
      at += n;
      if (!part.length) continue;
      runs.push(
        <span key={`${s}:${a}`} data-s={s} data-a={a} role="button" tabIndex={0}
          className={`${styles.ay} ${isSel(s, a) ? styles.sel : ''} ${isPlay(s, a) ? styles.playing : ''} ${isPlay(s, a) && buffering ? styles.buffering : ''}`}
          aria-label={tr('{name} · الآية {n}', { name: surahName(s), n: num(a) })}>
          {part.join(' ')}
        </span>
      );
      runs.push(' ');
    }
    runs.pop();
    return (
      <div key={i} className={`${styles.line} ${l.c ? styles.centre : ''} ${withFont ? '' : styles.plain}`}
        style={withFont ? { fontFamily: `'${fontFamily(page)}'` } : undefined}
        lang="ar" title={withFont ? undefined : undefined}>
        {runs}
      </div>
    );
  }

  return (
    <div className={`${styles.wrap} ${immersive ? styles.full : ''}`} ref={wrap}>
      <article className={styles.page} style={{ fontSize: `${fs}px` }}
        aria-label={tr('الصفحة {n}', { n: num(page) })} aria-busy={!lines} dir="rtl" {...handlers}>
        <div className={styles.top} style={{ fontSize: `${Math.max(11, fs * 0.36)}px` }}>
          <span>{surahsHere.map(s => tr('سورة {name}', { name: surahName(s) })).join(' · ')}</span>
          <span>{tr('الجزء {n}', { n: num(juz) })}</span>
        </div>
        {lines ? <div className={styles.lines}>{lines.map(renderLine)}</div> : error ? (
          <div className={styles.msg} role="alert">
            <p>{tr('تعذّر تحميل الصفحة. تحقّق من اتصالك بالإنترنت.')}</p>
            <button type="button" className="nq-btn gold sm" onClick={() => setRetry(n => n + 1)}><Icon name="repeat" />{tr('إعادة المحاولة')}</button>
          </div>
        ) : (
          <div className={styles.skel} role="status" aria-label={tr('جاري تحميل الصفحة')}>
            {Array.from({ length: 15 }, (_, i) => <i key={i} />)}
          </div>
        )}
        <div className={styles.num} style={{ fontSize: `${Math.max(12, fs * 0.42)}px` }}>{num(page, 'ar')}</div>
      </article>

      <nav className={styles.nav} aria-label={tr('صفحات المصحف')}>
        <button type="button" className="nq-ibtn" onClick={() => go(page - 1)} disabled={page <= 1}
          aria-label={tr('الصفحة السابقة')} title={tr('الصفحة السابقة')}><Icon name="back" /></button>
        <label className={styles.jump}>
          <span className="nq-sr">{tr('اذهب إلى الصفحة')}</span>
          <input type="number" inputMode="numeric" min={1} max={PAGES} value={page}
            onChange={e => { const n = parseInt(e.target.value, 10); if (n >= 1 && n <= PAGES) go(n); }} />
          <span>/ {num(PAGES)}</span>
        </label>
        <button type="button" className="nq-ibtn" onClick={() => go(page + 1)} disabled={page >= PAGES}
          aria-label={tr('الصفحة التالية')} title={tr('الصفحة التالية')}><Icon name="back" className={styles.flip} /></button>
      </nav>
      {!immersive && <KeepAll tr={tr} />}
    </div>
  );
}

// «احفظ المصحف على جهازك»: every page for reading without internet (about 110 MB).
function KeepAll({ tr }) {
  const [kept, setKept] = useState(null);
  const [run, setRun] = useState(null);     // { done, ctl } while downloading
  const [err, setErr] = useState(false);
  useEffect(() => { let alive = true; keptCount().then(n => { if (alive) setKept(n); }); return () => { alive = false; }; }, []);
  const ctlRef = useRef(null);
  useEffect(() => () => { if (ctlRef.current) ctlRef.current.abort(); }, []);   // leaving the page stops it
  if (kept === null) return null;
  const all = kept >= PAGES;
  async function start() {
    const ctl = new AbortController();
    ctlRef.current = ctl;
    setErr(false);
    setRun({ done: kept, ctl });
    try {
      await downloadAll((d) => setRun(r => (r ? { ...r, done: d } : r)), ctl.signal);
      if (!ctl.signal.aborted) setKept(await keptCount());
    } catch { if (!ctl.signal.aborted) setErr(true); }
    setKept(await keptCount());
    setRun(null);
  }
  return (
    <div className={styles.keep}>
      {all ? (
        <p><Icon name="check" />{tr('المصحف كاملاً محفوظ على جهازك، ويُقرأ دون إنترنت.')}</p>
      ) : run ? (
        <>
          <p>{tr('جارٍ حفظ الصفحات: {n} من {t}', { n: num(run.done), t: num(PAGES) })}</p>
          <span className={styles.bar} aria-hidden="true"><i style={{ width: `${(run.done / PAGES) * 100}%` }} /></span>
          <button type="button" className="nq-btn ghost sm" onClick={() => run.ctl.abort()}>{tr('إيقاف')}</button>
        </>
      ) : (
        <>
          <p>{kept > 0 ? tr('{n} صفحة محفوظة على جهازك.', { n: num(kept) }) + ' ' : ''}{tr('احفظ صفحات المصحف كلها لتقرأها دون إنترنت (نحو ١١٠ م.ب).')}</p>
          <button type="button" className="nq-btn ghost sm" onClick={start}><Icon name="download" />{tr('احفظ المصحف على جهازي')}</button>
          {err && <p role="alert">{tr('توقّف الحفظ. تحقّق من اتصالك ثم أعد المحاولة.')}</p>}
        </>
      )}
      <small>{tr('خط مصحف المدينة النبوية ونصّه من مجمع الملك فهد لطباعة المصحف الشريف.')}</small>
    </div>
  );
}
