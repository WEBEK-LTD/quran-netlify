// Share an occasion greeting (Eid, Ramadan…) as an image with names, or as text.
// Opened from the greeting bar and the calendar:
//   window.dispatchEvent(new CustomEvent('shareGreeting', { detail: { o, year } }))
// The preview is the PNG itself (src/share/greetingImage.js).
import { useEffect, useRef, useState } from 'react';
import { useTr } from '../l10n';
import { Icon } from './ornaments/Ornaments';
import { occText } from '../calendar';
import { renderGreetingImage } from '../share/greetingImage';
import { shareBlob, shareText, canShareText } from '../share/shareFile';
import { isNative } from '../native/platform';
import { setGlobal } from '../store';
import styles from './ShareCard.module.css';
import own from './GreetingShare.module.css';

const FROM_KEY = 'nq_greet_from';

export default function GreetingShare() {
  const tr = useTr();
  const [data, setData] = useState(null);
  const [to, setTo] = useState('');
  const [from, setFrom] = useState(() => { try { return localStorage.getItem(FROM_KEY) || ''; } catch { return ''; } });
  const [img, setImg] = useState({ state: 'idle', blob: null, url: '' });
  const [busy, setBusy] = useState(false);
  const urlRef = useRef('');

  useEffect(() => {
    const h = e => { if (e.detail && e.detail.o) { setData(e.detail); setTo(''); } };
    window.addEventListener('shareGreeting', h);
    return () => window.removeEventListener('shareGreeting', h);
  }, []);
  useEffect(() => {
    if (!data) return undefined;
    const onKey = e => { if (e.key === 'Escape') setData(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [data]);

  const lang = tr.lang;
  const vars = data ? { year: data.year || '' } : null;
  const title = data ? occText(data.o.title || data.o.name, lang, vars) : '';
  const body = data ? occText(data.o.body, lang, vars) : '';

  // draw (again) shortly after the names change, so «share» runs inside the tap
  useEffect(() => {
    if (!data) return undefined;
    let live = true;
    setImg(i => ({ ...i, state: 'busy' }));
    const t = setTimeout(() => {
      renderGreetingImage({ title, body, to, from, toLabel: tr('إلى {name}'), fromLabel: tr('مع أطيب التمنيات، {name}'), rtl: tr.dir === 'rtl' })
        .then(blob => {
          if (!live) return;
          const url = URL.createObjectURL(blob);
          if (urlRef.current) URL.revokeObjectURL(urlRef.current);
          urlRef.current = url;
          setImg({ state: 'ready', blob, url });
        })
        .catch(() => { if (live) setImg({ state: 'error', blob: null, url: '' }); });
    }, 350);
    return () => { live = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, title, body, to, from, tr.lang, tr.dir]);   // (tr is a new function each render)
  useEffect(() => () => { if (urlRef.current) URL.revokeObjectURL(urlRef.current); }, []);

  if (!data) return null;
  const text = `${to ? tr('إلى {name}', { name: to }) + '\n' : ''}${title}\n${body}${from ? '\n\n' + tr('مع أطيب التمنيات، {name}', { name: from }) : ''}\n\nnuralquran.net`;

  async function shareImage(download) {
    if (!img.blob || busy) return;
    setBusy(true);
    try {
      const r = await shareBlob(img.blob, { filename: `nur-alquran-${data.o.id}.png`, title, download });
      if (r === 'downloaded') setGlobal({ toast: tr('حُفظت الصورة على جهازك') });
    } catch { setGlobal({ toast: tr('تعذّرت مشاركة الصورة') }); } finally { setBusy(false); }
  }

  return (
    <div className={styles.backdrop} onClick={e => e.target === e.currentTarget && setData(null)}>
      <div className={styles.panel} role="dialog" aria-modal="true" aria-labelledby="greet-share-title">
        <div className={styles.panelHeader}>
          <h3 id="greet-share-title">{tr('شارك التهنئة')}</h3>
          <button className={styles.closeBtn} onClick={() => setData(null)} aria-label={tr('إغلاق')}><Icon name="x" /></button>
        </div>
        <div className={own.names}>
          <label><span>{tr('اسمك')}</span>
            <input value={from} maxLength={40} onChange={e => { setFrom(e.target.value); try { localStorage.setItem(FROM_KEY, e.target.value); } catch {} }} placeholder={tr('اختياري')} />
          </label>
          <label><span>{tr('اسم من تهديه التهنئة')}</span>
            <input value={to} maxLength={40} onChange={e => setTo(e.target.value)} placeholder={tr('اختياري')} />
          </label>
        </div>
        <div className={styles.preview} aria-busy={img.state !== 'ready'}>
          {img.url && <img src={img.url} alt={title} className={styles.previewImg} style={{ opacity: img.state === 'ready' ? 1 : 0.6 }} />}
          {!img.url && img.state !== 'error' && <div className={styles.previewWait}><span className={styles.spinner} />{tr('جارٍ تجهيز الصورة…')}</div>}
          {img.state === 'error' && <div className={styles.previewWait}>{tr('تعذّر تجهيز الصورة')}</div>}
        </div>
        <div className={styles.imgRow}>
          <button type="button" className={`nq-btn gold ${styles.grow}`} onClick={() => shareImage(false)} disabled={img.state !== 'ready' || busy}><Icon name="share" />{tr('مشاركة كصورة')}</button>
          {!isNative() && <button type="button" className={`nq-btn ghost ${styles.grow}`} onClick={() => shareImage(true)} disabled={img.state !== 'ready' || busy}><Icon name="download" />{tr('تحميل الصورة')}</button>}
        </div>
        <div className={styles.shareRow}>
          <button type="button" className={`${styles.shareBtn} ${styles.whatsapp}`} onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener')}>{tr('واتساب')}</button>
          <button type="button" className={`${styles.shareBtn} ${styles.copy}`} onClick={() => navigator.clipboard?.writeText(text).then(() => setGlobal({ toast: tr('تم النسخ') })).catch(() => {})}><Icon name="copy" />{tr('نسخ')}</button>
        </div>
        {canShareText() && <button type="button" className={styles.nativeShare} onClick={() => shareText(text, title)}>{tr('مشاركة نص')}</button>}
      </div>
    </div>
  );
}
