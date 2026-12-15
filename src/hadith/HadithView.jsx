// /hadith/:book/:number — one hadith: Arabic text, grade, translation, reference, actions.
import { useEffect, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { Icon, Badge8, Corners, Divider } from '../components/ornaments/Ornaments';
import { useTr, num } from '../l10n';
import { isNative } from '../native/platform';
import { BOOKS, SITE } from './books';
import { parseNumber, sectionOf, neighbours, cleanText, splitQuoted } from './core';
import { bookIndex, bookNumbers, sectionName, getHadith, getTranslation, isFav, toggleFav, setLast } from './data';
import { bookName, refLine, GradeBox, HadithText, Translation, copyText, useHadithStore, Waiting } from './parts';
import { LoadError } from './HadithBook';
import NotFoundHadith from './NotFoundHadith';
import s from './Hadith.module.css';

export default function HadithView() {
  const { book, number } = useParams();
  const n = parseNumber(number);
  const ix = bookIndex(book);
  if (!ix || !BOOKS[book] || !n) return <NotFoundHadith />;
  return <View key={`${book}:${n}`} book={book} n={n} ix={ix} />;
}

function View({ book, n, ix }) {
  const tr = useTr();
  const nav = useNavigate();
  useHadithStore();
  const [st, setSt] = useState({ status: 'loading', h: null });
  const [trans, setTrans] = useState(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let alive = true;
    setSt({ status: 'loading', h: null });
    getHadith(book, n, 'ara')
      .then(h => {
        if (!alive) return;
        setSt({ status: h ? 'ready' : 'missing', h });
        if (h) setLast(book, n);
      })
      .catch(() => alive && setSt({ status: 'error', h: null }));
    return () => { alive = false; };
  }, [book, n, retry]);

  useEffect(() => {
    let alive = true;
    setTrans(null);
    getTranslation(book, n, tr.lang).then(t => alive && setTrans(t)).catch(() => {});
    return () => { alive = false; };
  }, [book, n, tr.lang, retry]);

  const section = sectionOf(ix, n);
  const { prev, next } = neighbours(bookNumbers(book), n);
  const h = st.h;
  const fav = isFav(book, n);
  const path = `/hadith/${book}/${n}`;
  const link = (isNative() ? SITE : window.location.origin) + path;
  const ref = refLine(book, n, tr);
  const shareBody = () => `${cleanText(h.text)}\n\n${ref}${trans ? `\n\n${cleanText(trans.text)}` : ''}`;

  async function share() {
    const data = { title: bookName(book, tr), text: shareBody(), url: link };
    if (navigator.share) {
      try { await navigator.share(data); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    copyText(`${shareBody()}\n${link}`, tr('نُسخ الحديث مع الرابط'), tr);
  }

  return (
    <div className={s.page}>
      <div className={`nq-wrap ${s.wrap} ${s.narrow} ${s.viewWrap}`}>
        <nav className={s.crumbs} aria-label={tr('مسار التصفح')}>
          <Link to="/hadith">{tr('الأحاديث')}</Link>
          <Icon name="back" className={s.sep} />
          <Link to={`/hadith/${book}`}>{tr(BOOKS[book].name)}</Link>
          {section && ix.sections.length > 1 && <>
            <Icon name="back" className={s.sep} />
            <Link to={`/hadith/${book}?s=${section[0]}`}>{sectionName(book, section, tr.lang) || tr('أحاديث غير مبوّبة في المصدر')}</Link>
          </>}
        </nav>

        <article className={`nq-card ${s.frame}`} aria-labelledby="hd-ref">
          <Corners />
          <div className={s.frameIn}>
            <div className={s.vTop}>
              <Badge8 size={52}>{num(n, tr.lang)}</Badge8>
              <div className={s.vRef}>
                <h1 id="hd-ref">{ref}</h1>
                {h && h.arabicnumber && Math.floor(h.arabicnumber) !== n && book === 'muslim' && (
                  <small>{tr('ترقيم محمد فؤاد عبد الباقي: {n}', { n: num(Math.floor(h.arabicnumber), tr.lang) })}</small>
                )}
              </div>
            </div>

            {st.status === 'loading' && <Waiting lines={5} label={tr('جارٍ تحميل الحديث')} />}
            {st.status === 'error' && <LoadError tr={tr} onRetry={() => setRetry(x => x + 1)} />}
            {st.status === 'missing' && <p className={s.muted}>{tr('لا يوجد في المصدر حديث بهذا الرقم.')}</p>}
            {h && (
              <>
                <HadithText text={h.text} className={s.big} />
                {splitQuoted(h.text).some(p => p.quoted) && (
                  <p className={s.legend}>{tr('ما بين «» نصّ الحديث، والأخفّ لونًا الإسناد وسياق الرواية.')}</p>
                )}
                <Divider />
                <GradeBox book={book} grades={h.grades} tr={tr} />
                {trans && <Translation tr={trans} tr2={tr} />}
                <div className={s.actions}>
                  <button type="button" className="nq-btn ghost" onClick={() => copyText(`${cleanText(h.text)}\n\n${ref}`, tr('نُسخ الحديث مع مرجعه'), tr)}>
                    <Icon name="copy" />{tr('نسخ')}
                  </button>
                  <button type="button" className="nq-btn ghost" onClick={share}><Icon name="share" />{tr('مشاركة')}</button>
                  <button type="button" className="nq-btn ghost" onClick={() => copyText(link, tr('نُسخ الرابط'), tr)}><Icon name="globe" />{tr('نسخ الرابط')}</button>
                  <button type="button" className={`nq-btn ghost ${fav ? s.on : ''}`} aria-pressed={fav} onClick={() => toggleFav(book, n, h.text)}>
                    <Icon name="bookmark" fill={fav} />{fav ? tr('في المفضلة') : tr('أضف للمفضلة')}
                  </button>
                </div>
              </>
            )}
          </div>
        </article>

        <nav className={s.pager} aria-label={tr('التنقل بين الأحاديث')}>
          {prev !== null ? <button type="button" className="nq-btn ghost" onClick={() => nav(`/hadith/${book}/${prev}`)}><Icon name="back" className={s.flipBack} />{tr('السابق')} <small className="nq-num">{num(prev, tr.lang)}</small></button> : <span />}
          {next !== null ? <button type="button" className="nq-btn ghost" onClick={() => nav(`/hadith/${book}/${next}`)}>{tr('التالي')} <small className="nq-num">{num(next, tr.lang)}</small><Icon name="back" className={s.flipFwd} /></button> : <span />}
        </nav>
      </div>
    </div>
  );
}
