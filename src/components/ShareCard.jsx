// Share an ayah (or a short passage) as an image or as text.
// Every page opens this card the same way:
//   window.dispatchEvent(new CustomEvent('shareAyah', { detail: { surah, ayah, to?, text, segs? } }))
//     ayah/to — the ayah, or the first and last of a passage («3-5» is accepted too)
//     text    — the Arabic text (copied / sent as text)
//     segs    — [[ayahNumber, text], …] for a passage, so the image marks each ayah
// The preview is the PNG itself (src/share/ayahImage.js), so what you see is what is sent.
import { useState, useEffect, useRef } from 'react';
import { SURAHS_META } from '../data';
import { useTr, num, surahName } from '../l10n';
import { coreTr, coreTrNow } from '../locales/core';
import { Icon } from './ornaments/Ornaments';
import { renderAyahImage } from '../share/ayahImage';
import { shareBlob, downloadBlob, shareText, canShareText } from '../share/shareFile';
import { isNative } from '../native/platform';
import { setGlobal } from '../store';
import styles from './ShareCard.module.css';

function normalize(d) {
  if (!d) return null;
  let from = d.ayah, to = d.to;
  if (typeof from === 'string' && /^\d+\s*[-–]\s*\d+$/.test(from)) { const m = from.split(/[-–]/); from = +m[0]; to = +m[1]; }
  from = +from || 1; to = +to || from;
  const text = String(d.text || '').replace(/^﻿/, '');
  return { surah: +d.surah, from, to, text, segs: Array.isArray(d.segs) && d.segs.length ? d.segs : null };
}

export default function ShareCard() {
  const tr = coreTr(useTr());
  const [data, setData]     = useState(null);
  const [open, setOpen]     = useState(false);
  const [copied, setCopied] = useState(false);
  const [img, setImg]       = useState({ state: 'idle', blob: null, url: '' });
  const [busy, setBusy]     = useState(false);
  const [attempt, setAttempt] = useState(0);
  const urlRef = useRef('');

  useEffect(() => {
    function handler(e) {
      const d = normalize(e.detail);
      if (!d || !d.surah || !(d.text || d.segs)) return;
      setData(d); setOpen(true); setCopied(false);
    }
    window.addEventListener('shareAyah', handler);
    return () => window.removeEventListener('shareAyah', handler);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = e => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const lang = tr.lang;
  const range = data ? (data.from === data.to ? num(data.from) : `${num(data.from)}–${num(data.to)}`) : '';
  const localRef = data && lang !== 'ar'
    ? tr('{name} {s}:{a}', { name: surahName(data.surah), s: num(data.surah), a: range })
    : '';

  // Draw the image as soon as the card opens, so «share» can run inside the tap
  useEffect(() => {
    if (!open || !data) return undefined;
    let live = true;
    setImg({ state: 'busy', blob: null, url: '' });
    renderAyahImage({ surah: data.surah, ayah: data.from, to: data.to, text: data.text, segs: data.segs, localRef, localDir: tr.dir })
      .then(blob => {
        if (!live) return;
        const url = URL.createObjectURL(blob);
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        urlRef.current = url;
        setImg({ state: 'ready', blob, url });
      })
      .catch(() => { if (live) setImg({ state: 'error', blob: null, url: '' }); });
    return () => { live = false; };
  }, [open, data, localRef, tr.dir, attempt]);

  useEffect(() => () => { if (urlRef.current) URL.revokeObjectURL(urlRef.current); }, []);

  if (!open || !data) return null;

  const meta = SURAHS_META[data.surah - 1];
  const ref  = data.from === data.to
    ? `سورة ${meta?.[0]} — الآية ${num(data.from, 'ar')}`
    : `سورة ${meta?.[0]} — الآيات ${num(data.from, 'ar')}–${num(data.to, 'ar')}`;
  const full = `${data.text}\n\n﴿ ${ref} ﴾${localRef ? `\n${localRef}` : ''}\n\n${tr('نور القرآن')} — nuralquran.net`;
  const filename = `nur-alquran-${data.surah}-${data.from}${data.to !== data.from ? '-' + data.to : ''}.png`;
  const native = isNative();

  async function shareImage(download = false) {
    if (!img.blob || busy) return;
    setBusy(true);
    try {
      const r = await shareBlob(img.blob, { filename, title: coreTrNow('آية قرآنية'), download });
      if (r === 'downloaded') setGlobal({ toast: coreTrNow('حُفظت الصورة على جهازك') });
    } catch {
      setGlobal({ toast: coreTrNow('تعذّرت مشاركة الصورة') });
    } finally { setBusy(false); }
  }

  function copyText() {
    navigator.clipboard?.writeText(full).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => {});
  }
  const openUrl = u => window.open(u, '_blank', 'noopener');
  const shareWhatsApp = () => openUrl(`https://wa.me/?text=${encodeURIComponent(full)}`);
  const shareTwitter = () => openUrl(`https://twitter.com/intent/tweet?text=${encodeURIComponent(`${data.text}\n\n﴿ ${ref} ﴾${localRef ? `\n${localRef}` : ''}`)}`);
  const shareTelegram = () => openUrl(`https://t.me/share/url?url=${encodeURIComponent('https://nuralquran.net')}&text=${encodeURIComponent(full)}`);

  return (
    <div className={styles.backdrop} onClick={e => e.target === e.currentTarget && setOpen(false)}>
      <div className={styles.panel} role="dialog" aria-modal="true" aria-labelledby="share-card-title">
        <div className={styles.panelHeader}>
          <h3 id="share-card-title">{tr('مشاركة الآية')}</h3>
          <button className={styles.closeBtn} onClick={() => setOpen(false)} aria-label={tr('إغلاق')}><Icon name="x" /></button>
        </div>

        {/* The PNG itself */}
        <div className={styles.preview} aria-busy={img.state === 'busy' || img.state === 'idle'}>
          {img.state === 'ready' && (
            <img src={img.url} alt={`${ref}${localRef ? ` — ${localRef}` : ''}`} className={styles.previewImg} />
          )}
          {(img.state === 'busy' || img.state === 'idle') && <div className={styles.previewWait}><span className={styles.spinner} />{tr('جارٍ تجهيز الصورة…')}</div>}
          {img.state === 'error' && (
            <div className={styles.previewWait}>
              {tr('تعذّر تجهيز الصورة')}
              <button type="button" className="nq-btn ghost sm" onClick={() => setAttempt(a => a + 1)}>{tr('إعادة المحاولة')}</button>
            </div>
          )}
        </div>

        <div className={styles.imgRow}>
          <button type="button" className={`nq-btn gold ${styles.grow}`} onClick={() => shareImage(false)} disabled={img.state !== 'ready' || busy}>
            <Icon name="share" />{tr('مشاركة كصورة')}
          </button>
          {!native && (
            <button type="button" className={`nq-btn ghost ${styles.grow}`} onClick={() => shareImage(true)} disabled={img.state !== 'ready' || busy}>
              <Icon name="download" />{tr('تحميل الصورة')}
            </button>
          )}
        </div>

        <div className={styles.shareRow}>
          <button type="button" className={`${styles.shareBtn} ${styles.whatsapp}`} onClick={shareWhatsApp}>{tr('واتساب')}</button>
          <button type="button" className={`${styles.shareBtn} ${styles.twitter}`} onClick={shareTwitter}>{tr('تويتر')}</button>
          <button type="button" className={`${styles.shareBtn} ${styles.telegram}`} onClick={shareTelegram}>{tr('تيليجرام')}</button>
          <button type="button" className={`${styles.shareBtn} ${styles.copy} ${copied ? styles.copied : ''}`} onClick={copyText}>
            <Icon name={copied ? 'check' : 'copy'} />{copied ? tr('تم') : tr('نسخ')}
          </button>
        </div>
        {canShareText() && (
          <button type="button" className={styles.nativeShare} onClick={() => shareText(full, coreTrNow('آية قرآنية'))}>
            {tr('مشاركة نص')}
          </button>
        )}
      </div>
    </div>
  );
}
