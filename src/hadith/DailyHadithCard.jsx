// «حديث اليوم» card: the hadith section's home (framed, with translation) and the app's
// home screen (compact). Only صحيح hadith (Bukhari / Muslim) are on the daily list.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Corners, Pattern, Icon, Divider } from '../components/ornaments/Ornaments';
import { useTr, num } from '../l10n';
import { dailyRef, loadDaily } from './daily';
import { excerpt, cleanText, RTL_EDITIONS } from './core';
import { BOOKS } from './books';
import s from './DailyHadithCard.module.css';

export default function DailyHadithCard({ compact = false }) {
  const tr = useTr();
  const ref = useMemo(() => dailyRef(), []);
  const [item, setItem] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    loadDaily(tr.lang).then(x => { if (alive) { setItem(x); setFailed(!x); } }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [tr.lang]);

  const book = BOOKS[ref.book];
  const href = `/hadith/${ref.book}/${ref.number}`;
  const refText = tr('رواه {by} برقم {n}', { by: tr(book.by), n: num(ref.number, tr.lang) });
  const trText = item && item.tr && cleanText(item.tr.text);

  return (
    <section className={`nq-card ${s.card} ${compact ? s.compact : ''}`} aria-labelledby="hd-daily">
      {!compact && <Pattern />}
      <Corners />
      <div className={s.in}>
        <h2 className={compact ? 'nq-eyebrow' : s.eyebrow} id="hd-daily">
          {!compact && <Icon name="star" />}{tr('حديث اليوم')}
        </h2>
        {item ? (
          <p className={s.text} lang="ar" dir="rtl">{excerpt(item.text, compact ? 220 : 420)}</p>
        ) : (
          <p className={`${s.text} ${s.wait}`}>{failed ? tr('تعذّر تحميل حديث اليوم.') : '…'}</p>
        )}
        <p className={s.ref}>
          <span>{refText}</span>
          <span className={s.ok}>{tr('صحيح')}</span>
        </p>
        {!compact && trText && (
          <>
            <Divider />
            <p className={s.tr} dir={RTL_EDITIONS.includes(item.tr.lang3) ? 'rtl' : 'ltr'}>{excerpt(trText, 360)}</p>
            {item.tr.fallback && <small className={s.note}>{tr('الترجمة بلغتك غير متاحة لهذا الحديث، فنعرض الترجمة الإنجليزية.')}</small>}
          </>
        )}
        <div className={s.acts}>
          <Link className={`nq-btn ${compact ? 'ghost sm' : 'gold'}`} to={href}><Icon name="scroll" />{tr('اقرأ الحديث كاملًا')}</Link>
          {compact && <Link className="nq-btn ghost sm" to="/hadith"><Icon name="book" />{tr('كتب الحديث')}</Link>}
        </div>
      </div>
    </section>
  );
}
