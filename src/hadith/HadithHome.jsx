// /hadith — «حديث اليوم», continue, search, the books, favourites, the source.
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PageHero, Icon, Badge8 } from '../components/ornaments/Ornaments';
import { useTr, num } from '../l10n';
import DailyHadithCard from './DailyHadithCard';
import { BOOK_IDS, isBundled, excerpt } from './core';
import { BOOKS } from './books';
import { bookIndex, downloads, getFavs, getLast, toggleFav } from './data';
import { bookName, hadithCount, refLine, useHadithStore } from './parts';
import s from './Hadith.module.css';

export default function HadithHome() {
  const tr = useTr();
  const nav = useNavigate();
  useHadithStore();
  const [q, setQ] = useState('');
  const [dl, setDl] = useState({});
  useEffect(() => { downloads().then(setDl).catch(() => {}); }, []);
  const last = getLast();
  const favs = getFavs();

  return (
    <div className={s.page}>
      <PageHero
        eyebrow={tr('السنة النبوية')}
        title={tr('الأحاديث النبوية')}
        sub={tr('الصحيحان والسنن الأربع والأربعون النووية والأحاديث القدسية، مع درجة كل حديث كما وردت في المصدر.')}
      />
      <div className={`nq-wrap ${s.wrap}`}>
        <form className={s.searchRow} role="search" onSubmit={e => { e.preventDefault(); if (q.trim()) nav(`/hadith/search?q=${encodeURIComponent(q.trim())}`); }}>
          <label className={`nq-input ${s.search}`}>
            <Icon name="search" />
            <input type="search" value={q} onChange={e => setQ(e.target.value)} dir="auto"
              placeholder={tr('ابحث في الأحاديث…')} aria-label={tr('ابحث في الأحاديث')} enterKeyHint="search" />
          </label>
          <button type="submit" className="nq-btn gold">{tr('بحث')}</button>
        </form>

        <DailyHadithCard />

        {last && BOOKS[last.book] && (
          <Link to={`/hadith/${last.book}/${last.number}`} className={`nq-card ${s.cont}`}>
            <Badge8 icon="scroll" size={50} />
            <span className={s.contText}>
              <small className="nq-eyebrow">{tr('أكمل من حيث توقفت')}</small>
              <b>{bookName(last.book, tr)}</b>
              <span>{tr('الحديث رقم {n}', { n: num(last.number, tr.lang) })}</span>
            </span>
            <Icon name="back" className={s.fwd} />
          </Link>
        )}

        <section aria-labelledby="hd-books" className={s.sec}>
          <h2 id="hd-books" className={s.h2}>{tr('كتب الحديث')}</h2>
          <ul className={s.books}>
            {BOOK_IDS.map(id => {
              const b = BOOKS[id], ix = bookIndex(id);
              return (
                <li key={id}>
                  <Link to={`/hadith/${id}`} className={`nq-card ${s.book}`}>
                    <span className={s.bookTop}>
                      <Badge8 icon={b.grading === 'sahihayn' ? 'star' : b.grading === 'graded' ? 'scroll' : 'heart'} size={46} />
                      <span className={s.bookNames}>
                        <b>{tr(b.name)}</b>
                        <small>{tr(b.author)}</small>
                      </span>
                    </span>
                    <span className={s.bookMeta}>
                      <span className="nq-pill nq-num">{hadithCount(ix.count, tr)}</span>
                      {b.grading === 'sahihayn' && <span className={`nq-pill ${s.pSahih}`}>{tr('كل أحاديثه صحيحة')}</span>}
                      {b.grading === 'graded' && <span className="nq-pill">{tr('مع أحكام العلماء')}</span>}
                      {b.grading === 'none' && <span className="nq-pill">{tr('الحكم غير مذكور في المصدر')}</span>}
                      {(isBundled(id) || dl[id]) && <span className="nq-pill on"><Icon name="download" />{tr('يعمل بدون إنترنت')}</span>}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        <section aria-labelledby="hd-favs" className={s.sec}>
          <h2 id="hd-favs" className={s.h2}>{tr('الأحاديث المفضلة')}{favs.length > 0 && <span className="nq-pill on nq-num">{num(favs.length, tr.lang)}</span>}</h2>
          {favs.length === 0 ? (
            <div className={`nq-card ${s.empty}`}>
              <Badge8 icon="bookmark" size={56} />
              <p>{tr('اضغط «أضف للمفضلة» في أي حديث ليظهر هنا.')}</p>
            </div>
          ) : (
            <ul className={s.list}>
              {favs.map(f => (
                <li key={`${f.book}:${f.number}`} className={`nq-card ${s.item}`}>
                  <Link to={`/hadith/${f.book}/${f.number}`} className={s.itemMain}>
                    <span className={s.itemRef}>{refLine(f.book, f.number, tr)}</span>
                    <span className={`${s.ar} ${s.clamp}`} lang="ar" dir="rtl">{excerpt(f.text, 240)}</span>
                  </Link>
                  <button type="button" className="nq-ibtn" onClick={() => toggleFav(f.book, f.number, f.text)}
                    aria-label={tr('إزالة من المفضلة')} title={tr('إزالة من المفضلة')}><Icon name="x" /></button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <About tr={tr} />
      </div>
    </div>
  );
}

export function About({ tr }) {
  return (
    <section className={`nq-card ${s.about}`} aria-labelledby="hd-about">
      <h2 id="hd-about" className={s.h3}><Icon name="doc" />{tr('عن المصدر والأحكام')}</h2>
      <ul>
        <li>{tr('أحاديث صحيح البخاري وصحيح مسلم صحيحة بحكم الكتابين، ونكتب ذلك عليها صراحة.')}</li>
        <li>{tr('في السنن الأربع نعرض حكم كل عالم على الحديث كما ورد في المصدر وباسمه، دون تعديل.')}</li>
        <li>{tr('إذا لم يذكر المصدر حكمًا كتبنا «لم يُذكر الحكم»، ولا نضع حكمًا من عندنا.')}</li>
        <li>{tr('«حديث اليوم» يُختار من الصحيحين فقط.')}</li>
        <li>{tr('النصوص تُقرأ من الإنترنت عند فتحها وتُحفظ على جهازك، ويمكنك تحميل أي كتاب كاملًا لقراءته بدون إنترنت.')}</li>
      </ul>
      <p className={s.credit}>
        {tr('المصدر: hadith-api (fawazahmed0) — ملكية عامة (Unlicense)')}{' · '}
        <a href="https://github.com/fawazahmed0/hadith-api" target="_blank" rel="noopener noreferrer">github.com/fawazahmed0/hadith-api</a>
      </p>
    </section>
  );
}
