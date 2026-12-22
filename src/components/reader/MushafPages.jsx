// «صفحة كاملة»: a printed mushaf, one page at a time (15 lines a page), turned with a swipe, the
// arrows or the buttons. Madinah (Hafs, the print's own lines), Turkish (Diyanet, Hafs), Warsh and
// Qalun (King Fahd Complex) — see src/mushaf/mushaf.js. In the Hafs mushafs every ayah on the page is
// a target: a tap recites from it, a long press (right click, context-menu key) opens its tools — the
// same as the other views; the recited ayah is highlighted and the page follows the recitation.
// Warsh and Qalun number their ayahs differently, so they are for reading. Indo-Pak: 13 lines a page.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { SURAHS_META } from '../../data';
import { useTr, num, surahName } from '../../l10n';
import { quranTr } from '../../locales/quran';
import { Icon } from '../ornaments/Ornaments';
import { BASMALA_TEXT } from './ayahItems';
import { EDITIONS, editionById, MADANI, loadMeta, loadPage, loadPageFont, prefetchPage, fontFamily, keptCount, downloadAll } from '../../mushaf/mushaf';
import styles from './MushafPages.module.css';

const LONG_PRESS_MS = 480;
const ED_KEY = 'nq_mushaf_edition';
const pageKey = id => (id === 'madani' ? 'nq_mushaf_page' : `nq_mushaf_page_${id}`);
const PAD_EM = 1.4;          // the page's side padding, in font sizes
// zoom: ×1 is a full line across the room there is; bigger, the page scrolls both ways
const ZOOM_KEY = 'nq_mushaf_zoom';
const Z_MIN = 1, Z_MAX = 2.5, Z_STEP = 0.25;
const clampZoom = z => Math.round(Math.max(Z_MIN, Math.min(Z_MAX, z)) * 100) / 100;

// Which mushaf: chosen above the page, kept on the device. Switching keeps the place (the ayah that
// opens the page shown).
export default function MushafPages(props) {
  const tr = quranTr(useTr());
  const [edId, setEdId] = useState(() => {
    try { return editionById(localStorage.getItem(ED_KEY) || 'madani').id; } catch { return 'madani'; }
  });
  const [meta, setMeta] = useState(() => (edId === 'madani' ? MADANI : null));
  const [failed, setFailed] = useState(false);
  const at = useRef(null);       // [surah, ayah] opening the page shown
  useEffect(() => {
    let alive = true;
    setFailed(false);
    if (!meta || meta.id !== edId) loadMeta(edId).then(m => { if (alive) setMeta(m); }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edId]);
  const choose = id => {
    try { localStorage.setItem(ED_KEY, id); } catch {}
    setEdId(id);
  };
  const ed = editionById(edId);
  const picker = !props.immersive && (
    <label className={styles.ed}>
      <span>{tr('المصحف')}</span>
      <select value={edId} onChange={e => choose(e.target.value)}>
        {EDITIONS.map(x => <option key={x.id} value={x.id}>{tr(x.name)} · {tr(x.riwaya)}</option>)}
      </select>
    </label>
  );
  if (!meta || meta.id !== edId) {
    return (
      <div className={styles.wrap}>
        {picker}
        <article className={styles.page} aria-busy="true" dir="rtl">
          {failed ? (
            <div className={styles.msg} role="alert">
              <p>{tr('تعذّر تحميل الصفحة. تحقّق من اتصالك بالإنترنت.')}</p>
              <button type="button" className="nq-btn gold sm" onClick={() => choose('madani')}>{tr('مصحف المدينة')}</button>
            </div>
          ) : (
            <div className={styles.skel} role="status" aria-label={tr('جاري تحميل الصفحة')}>
              {Array.from({ length: 15 }, (_, i) => <i key={i} />)}
            </div>
          )}
        </article>
      </div>
    );
  }
  return <PageView key={edId} {...props} meta={meta} ed={ed} picker={picker} at={at} tr={tr} />;
}

function PageView({ surah, ayah, playing, buffering, selected, follow, immersive, onAyah, onPage, meta, ed, picker, at, tr }) {
  const PAGES = meta.PAGES;
  const id = meta.id;
  const LINE = meta.LINE_EM;   // line height, in font sizes
  const [page, setPage] = useState(() => {
    if (at.current) return meta.pageOf(at.current[0], at.current[1]);   // another mushaf was open: same place
    const p = meta.pageOf(surah, ayah || 1);
    try {
      const kept = JSON.parse(localStorage.getItem(pageKey(id)) || 'null');
      if (kept && kept.n >= 1 && kept.n <= PAGES && meta.surahOn(surah, kept.n) && (!ayah || ayah <= 1)) return kept.n;
    } catch {}
    return p;
  });
  const [data, setData] = useState(null);        // { n, lines } once loaded
  const [font, setFont] = useState(0);           // page whose font is ready
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [box, setBox] = useState(null);         // { w, h } the room for the page (h only in full screen)
  const wrap = useRef(null);
  const press = useRef(null);
  const suppress = useRef(0);
  const swipe = useRef(null);
  const scroller = useRef(null);
  const article = useRef(null);
  const [zoom, setZoomState] = useState(() => {
    try { const z = parseFloat(localStorage.getItem(ZOOM_KEY)); return z >= Z_MIN && z <= Z_MAX ? z : 1; } catch { return 1; }
  });
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const focus = useRef(null);      // the point (fraction of the page's width) to keep in view while zooming
  const setZoom = (z, keep = true) => {
    z = clampZoom(z);
    if (z === zoomRef.current) return;
    const el = scroller.current;
    if (el && el.scrollWidth > 0) {
      const fromLeft = el.scrollWidth - el.clientWidth + el.scrollLeft;   // right-to-left: scrollLeft runs 0 → negative
      focus.current = (fromLeft + el.clientWidth / 2) / el.scrollWidth;
    }
    zoomRef.current = z;
    setZoomState(z);
    if (keep) { try { localStorage.setItem(ZOOM_KEY, String(z)); } catch {} }
  };
  // after a zoom: the same part of the page stays in the middle
  useLayoutEffect(() => {
    const el = scroller.current, f = focus.current;
    focus.current = null;
    if (!el || f == null) return;
    const fromLeft = f * el.scrollWidth - el.clientWidth / 2;
    el.scrollLeft = fromLeft - (el.scrollWidth - el.clientWidth);
  }, [zoom]);
  // a new page opens at its start (the right) when zoomed in
  useLayoutEffect(() => { if (scroller.current) scroller.current.scrollLeft = 0; }, [page]);

  // two fingers: pinch to zoom (the browser's own zoom is held back on the page only)
  const pinch = useRef(null);
  useEffect(() => {
    const el = article.current;
    if (!el) return undefined;
    const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const start = e => {
      if (e.touches.length !== 2) return;
      pinch.current = { d: dist(e.touches) || 1, z: zoomRef.current };
      cancelPress();
      swipe.current = null;
    };
    const move = e => {
      const p = pinch.current;
      if (!p || e.touches.length !== 2) return;
      e.preventDefault();
      setZoom(p.z * dist(e.touches) / p.d, false);
    };
    const end = e => {
      if (!pinch.current || e.touches.length >= 2) return;
      pinch.current = null;
      suppress.current = Date.now() + 500;
      const z = zoomRef.current < 1.06 ? 1 : zoomRef.current;
      zoomRef.current = -1;   // save even when the value did not change
      setZoom(z);
    };
    // trackpads pinch as a wheel with Ctrl held
    const wheel = e => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      setZoom(zoomRef.current * Math.exp(-e.deltaY / 200));
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
      el.removeEventListener('wheel', wheel);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // load the page and its font; the next and previous ones in the background
  useEffect(() => {
    let alive = true;
    setError(false);
    loadPage(id, page).then(d => { if (alive) setData({ n: page, lines: d.l, w: d.w || 0 }); }).catch(() => { if (alive) setError(true); });
    loadPageFont(meta, page).then(ok => { if (alive && ok) setFont(id === 'madani' ? page : -1); });   // -1: one font for every page
    const t = setTimeout(() => { prefetchPage(meta, page + 1); prefetchPage(meta, page - 1); prefetchPage(meta, page + 2); }, 600);
    try { localStorage.setItem(pageKey(id), JSON.stringify({ n: page, at: Date.now() })); } catch {}
    return () => { alive = false; clearTimeout(t); };
  }, [page, retry]);

  // tell the reader which surah / ayah this page opens with (title, «continue reading»)
  useEffect(() => {
    const [s, a] = meta.firstAyahOf(page);
    at.current = [s, a];
    // Warsh and Qalun count some ayahs differently: never point past the surah's last ayah elsewhere
    onPage && onPage(page, s, Math.min(a, SURAHS_META[s - 1][2]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  // another surah picked elsewhere (the index, search, a link): open its page
  useEffect(() => {
    if (!meta.surahOn(surah, page)) setPage(meta.pageOf(surah, ayah || 1));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surah]);

  // follow the recitation onto the next page
  useEffect(() => {
    if (!follow || !playing || !ed.hafs) return;
    const p = meta.pageOf(playing.s, playing.a);
    if (p !== page) setPage(p);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [follow, playing && playing.s, playing && playing.a]);

  // font size from the space there is (and the screen height in full screen)
  useEffect(() => {
    const el = wrap.current;
    if (!el) return undefined;
    const fit = () => setBox({ w: el.clientWidth - 6, h: immersive ? window.innerHeight - 130 : 0 });   // - the page's borders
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
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(page + 1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); go(page - 1); }
      else if (e.key === '+' || e.key === '=') { e.preventDefault(); setZoom(zoom + Z_STEP); }
      else if (e.key === '-') { e.preventDefault(); setZoom(zoom - Z_STEP); }
      else if (e.key === '0') { e.preventDefault(); setZoom(1); }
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
      // zoomed in, a drag moves around the page: turn pages with the buttons or the arrows
      swipe.current = zoom > 1 || pinch.current ? null : { x: e.clientX, y: e.clientY, at: Date.now() };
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
      if (!sw || pinch.current || Date.now() < suppress.current) return;
      const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && Date.now() - sw.at < 800) {
        suppress.current = Date.now() + 400;
        go(dx > 0 ? page + 1 : page - 1);   // a swipe to the right brings the next page (right-to-left book)
      }
    },
    onPointerCancel() { cancelPress(); swipe.current = null; },
  };

  const lines = data && data.n === page ? data.lines : null;
  const withFont = font === page || font === -1;
  const juz = meta.juzOfPage(page);
  const surahsHere = useMemo(() => {
    if (!lines) return [meta.firstAyahOf(page)[0]];
    const set = [];
    for (const l of lines) for (const k of l.k || []) if (!set.includes(k[0])) set.push(k[0]);
    return set.length ? set : [meta.firstAyahOf(page)[0]];
  }, [lines, page, meta]);

  // the font size: a full line fills the page's width (a dense page of the other mushafs a little smaller)
  const widthEm = Math.max(meta.WIDTH_EM, (data && data.n === page && data.w) || 0) + PAD_EM;
  let fs = box ? box.w / widthEm : 30;
  if (box && box.h) fs = Math.min(fs, box.h / (meta.LINES * LINE + 2.6));   // + the page's top line, number and padding
  fs = Math.max(12, Math.min(48, fs)) * zoom;
  const zoomed = zoom > 1;

  const live = ed.hafs;   // ayahs that listen and open their tools
  const isSel = (s, a) => live && !!selected && selected.s === s && selected.a === a;
  const isPlay = (s, a) => live && !!playing && playing.s === s && playing.a === a;
  const edFont = id !== 'madani' && withFont ? `'${fontFamily(id, page)}'` : null;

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
      if (edFont) return <div key={i} className={`${styles.basm} ${styles.basmEd}`} lang="ar" style={{ fontFamily: edFont, '--lh': LINE }}>{meta.BASMALA}</div>;
      return <div key={i} className={styles.basm} lang="ar" style={{ height: `${LINE}em` }}>{meta.BASMALA || BASMALA_TEXT}</div>;
    }
    if (l.t !== 'a') return <div key={i} style={{ height: `${LINE}em` }} />;
    // the line's glyph groups (or words, before the font is here) shared out between its ayahs
    const toks = (withFont && l.g ? l.g : l.x).split(' ');
    const total = l.k.reduce((n, k) => n + k[2], 0);
    const runs = [];
    let at = 0;
    for (const [s, a, n] of l.k) {
      const part = toks.length === total ? toks.slice(at, at + n) : (runs.length ? [] : toks);
      at += n;
      if (!part.length) continue;
      runs.push(live ? (
        <span key={`${s}:${a}`} data-s={s} data-a={a} role="button" tabIndex={0}
          className={`${styles.ay} ${isSel(s, a) ? styles.sel : ''} ${isPlay(s, a) ? styles.playing : ''} ${isPlay(s, a) && buffering ? styles.buffering : ''}`}
          aria-label={tr('{name} · الآية {n}', { name: surahName(s), n: num(a) })}>
          {part.join(' ')}
        </span>
      ) : <span key={`${s}:${a}`}>{part.join(' ')}</span>);
      runs.push(' ');
    }
    runs.pop();
    return (
      <div key={i} className={`${styles.line} ${l.c ? styles.centre : ''} ${withFont ? '' : styles.plain}`}
        style={withFont ? { fontFamily: `'${fontFamily(id, page)}'`, ...(LINE !== 1.75 ? { lineHeight: LINE, height: `${LINE}em` } : null) }
          : LINE !== 1.75 ? { lineHeight: LINE / 0.6, height: `${LINE / 0.6}em` } : undefined} lang="ar">
        {runs}
      </div>
    );
  }

  return (
    <div className={`${styles.wrap} ${immersive ? styles.full : ''}`} ref={wrap}>
      {picker}
      <div className={`${styles.scroller} ${zoomed ? styles.zoomed : ''}`} ref={scroller}>
      <article ref={article} className={styles.page}
        style={{ fontSize: `${fs}px`, ...(zoomed ? { width: `${Math.ceil(fs * widthEm + 6)}px` } : null) }}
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
            {Array.from({ length: meta.LINES }, (_, i) => <i key={i} />)}
          </div>
        )}
        <div className={styles.num} style={{ fontSize: `${Math.max(12, fs * 0.42)}px` }}>{num(page, 'ar')}</div>
      </article>
      </div>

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
        <span className={styles.zoom} role="group" aria-label={tr('حجم الصفحة')}>
          <button type="button" className="nq-ibtn" onClick={() => setZoom(zoom - Z_STEP)} disabled={zoom <= Z_MIN}
            aria-label={tr('تصغير الصفحة')} title={tr('تصغير الصفحة')}><Icon name="zoomOut" /></button>
          <button type="button" className={styles.zoomVal} onClick={() => setZoom(1)} disabled={!zoomed}
            aria-label={tr('الحجم الأصلي')} title={tr('الحجم الأصلي')}>{num(Math.round(zoom * 100))}٪</button>
          <button type="button" className="nq-ibtn" onClick={() => setZoom(zoom + Z_STEP)} disabled={zoom >= Z_MAX}
            aria-label={tr('تكبير الصفحة')} title={tr('تكبير الصفحة')}><Icon name="zoomIn" /></button>
        </span>
      </nav>
      {!immersive && !live && <p className={styles.note}>{tr('هذا المصحف للقراءة. الاستماع والتفسير وأدوات الآيات على ترقيم رواية حفص، فتجدها في مصحف المدينة والمصحف التركي.')}</p>}
      {!immersive && <KeepAll key={id} tr={tr} meta={meta} ed={ed} />}
    </div>
  );
}

// «احفظ المصحف على جهازك»: every page of the mushaf shown, for reading without internet
// (Madinah about 110 MB with its 604 fonts, the others about 3 MB).
function KeepAll({ tr, meta, ed }) {
  const PAGES = meta.PAGES;
  const [kept, setKept] = useState(null);
  const [run, setRun] = useState(null);     // { done, ctl } while downloading
  const [err, setErr] = useState(false);
  useEffect(() => { let alive = true; keptCount(meta).then(n => { if (alive) setKept(n); }); return () => { alive = false; }; }, []);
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
      await downloadAll(meta, (d) => setRun(r => (r ? { ...r, done: d } : r)), ctl.signal);
      if (!ctl.signal.aborted) setKept(await keptCount(meta));
    } catch { if (!ctl.signal.aborted) setErr(true); }
    setKept(await keptCount(meta));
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
          <p>{kept > 0 ? tr('{n} صفحة محفوظة على جهازك.', { n: num(kept) }) + ' ' : ''}{tr('احفظ صفحات هذا المصحف كلها لتقرأها دون إنترنت (نحو {n} م.ب).', { n: num(ed.id === 'madani' ? 110 : ed.id === 'indopak' ? 4 : 3) })}</p>
          <button type="button" className="nq-btn ghost sm" onClick={start}><Icon name="download" />{tr('احفظ المصحف على جهازي')}</button>
          {err && <p role="alert">{tr('توقّف الحفظ. تحقّق من اتصالك ثم أعد المحاولة.')}</p>}
        </>
      )}
      <small>{tr(ed.credit)}</small>
    </div>
  );
}
