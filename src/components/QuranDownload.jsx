// «تنزيل المصحف كاملاً» — the whole Quran by one reciter, kept on the phone (app only).
// Used in the player's menu and in Settings. The download itself lives in src/audio/offline.js
// (it goes on while the member uses the app).
import { useEffect, useState } from 'react';
import { useTr, num, intlLocale } from '../l10n';
import { coreTr } from '../locales/core';
import { Icon, toAr } from './ornaments/Ornaments';
import {
  wholeQuranSupported, quranOfflineStatus, startQuranDownload, quranJob, quranJobResult, onQuranJob, onOfflineChange,
} from '../audio/offline';
import styles from './QuranDownload.module.css';

export function fmtSize(bytes, tr) {
  const mb = (bytes || 0) / (1024 * 1024);
  const fmt = (v, d) => { try { return num(new Intl.NumberFormat(intlLocale(), { maximumFractionDigits: d }).format(v)); } catch { return num(Math.round(v)); } };
  return mb >= 1024 ? tr('{n} ج.ب', { n: fmt(mb / 1024, 1) }) : tr('{n} م.ب', { n: fmt(mb, mb < 10 ? 1 : 0) });
}

export default function QuranDownload({ reader, readerName }) {
  const tr = coreTr(useTr());
  const [status, setStatus] = useState(null);   // { have, total, bytes }
  const [job, setJob] = useState(quranJob);
  const [last, setLast] = useState(quranJobResult);

  useEffect(() => {
    if (!wholeQuranSupported()) return undefined;
    let alive = true;
    const refresh = () => quranOfflineStatus(reader).then(s => { if (alive) setStatus(s); }).catch(() => {});
    refresh();
    const off1 = onQuranJob(() => { setJob(quranJob()); setLast(quranJobResult()); if (!quranJob()) refresh(); });
    const off2 = onOfflineChange(refresh);
    return () => { alive = false; off1(); off2(); };
  }, [reader]);

  if (!wholeQuranSupported()) return null;

  const mine = job && job.reader === reader;
  const other = job && job.reader !== reader;
  const complete = status && status.have >= status.total;

  function start() {
    const ok = window.confirm(tr('سيُنزَّل المصحف كاملاً بصوت {reader}: {n} ملفاً، قرابة ١ جيجابايت أو أكثر حسب القارئ. يُفضَّل الاتصال بشبكة Wi-Fi وإبقاء التطبيق مفتوحاً حتى ينتهي، وإن توقّف تكمله من حيث وقف. متابعة؟', { reader: readerName || '', n: toAr(status ? status.total - status.have : 6237) }));
    if (ok) startQuranDownload(reader);
  }

  const pct = mine ? Math.round(((job.done + job.failed) / (job.total || 1)) * 100) : 0;

  return (
    <div className={styles.box}>
      {mine ? (
        <div className={styles.dl}>
          <div className={styles.bar} role="progressbar" aria-label={tr('تنزيل المصحف كاملاً')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
            <i style={{ width: pct + '%' }} />
          </div>
          <div className={styles.row}>
            <span className="nq-num">{tr('{a} من {b}', { a: toAr(job.done), b: toAr(job.total) })} · {toAr(pct)}٪</span>
            <button type="button" className="nq-btn ghost sm" onClick={() => job.cancel()}>{tr('إيقاف')}</button>
          </div>
          <p className={styles.hint}>{tr('يستمر التنزيل وأنت تستخدم التطبيق. أبقِ التطبيق مفتوحاً حتى ينتهي.')}</p>
        </div>
      ) : complete ? (
        <span className={styles.ok}><Icon name="check" />{tr('المصحف كاملاً محفوظ على جهازك بصوت هذا القارئ')}{status.bytes ? ` · ${fmtSize(status.bytes, tr)}` : ''}</span>
      ) : (
        <button type="button" className={`nq-btn ghost sm ${styles.btn}`} onClick={start} disabled={!!other}>
          <Icon name="download" />
          {status && status.have > 1
            ? tr('أكمل تنزيل المصحف كاملاً ({a} من {b})', { a: toAr(status.have), b: toAr(status.total) })
            : tr('تنزيل المصحف كاملاً للاستماع دون اتصال')}
        </button>
      )}
      {other && <p className={styles.hint}>{tr('يجري الآن تنزيل المصحف بصوت قارئ آخر.')}</p>}
      {!job && last && last.reader === reader && (
        <p className={styles.hint} role="status">
          {last.cancelled ? tr('أُوقف التنزيل — تكمله متى شئت من حيث وقف.')
            : last.failed ? tr('تعذّر تنزيل {n} ملف — اضغط «أكمل» لإعادة المحاولة', { n: num(last.failed) })
              : tr('اكتمل تنزيل المصحف كاملاً')}
        </p>
      )}
    </div>
  );
}
