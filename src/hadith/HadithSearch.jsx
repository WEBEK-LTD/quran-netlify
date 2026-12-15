// /hadith/search?q= — searches what is on this device only (see data.js): the bundled
// books, «حديث اليوم», the chapters and hadith already opened, and downloaded books.
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Icon, Badge8 } from '../components/ornaments/Ornaments';
import { useTr, num } from '../l10n';
import { highlightSegments } from '../arabic';
import { cleanText, hasArabic, normalizeSearch, RTL_EDITIONS, BOOK_IDS } from './core';
import { searchHadith, searchCoverage } from './data';
import { bookName, refLine, HadithText, Waiting, markNodes } from './parts';
import s from './Hadith.module.css';

// A window of the text around the first match, so long hadith show the relevant part.
function snippet(text, query, max = 260) {
  const t = cleanText(text);
  if (t.length <= max) return t;
  const words = normalizeSearch(query).split(' ').filter(Boolean);
  const segs = highlightSegments(t, words[0] || query);
  const first = segs.findIndex(g => g.match);
  const at = first > 0 ? segs.slice(0, first).reduce((a, g) => a + g.text.length, 0) : 0;
  // start and end on whole words
  let start = Math.max(0, at - 80);
  if (start > 0) { const sp = t.indexOf(' ', start); start = sp >= 0 && sp < at ? sp + 1 : start; }
  let end = Math.min(t.length, start + max);
  if (end < t.length) { const sp = t.lastIndexOf(' ', end); if (sp > at) end = sp; }
  return (start > 0 ? '… ' : '') + t.slice(start, end) + (end < t.length ? ' …' : '');
}

export default function HadithSearch() {
  const tr = useTr();
  const [sp, setSp] = useSearchParams();
  const q = sp.get('q') || '';
  const [input, setInput] = useState(q);
  const [res, setRes] = useState({ status: 'idle', list: [] });
  const [cov, setCov] = useState(null);

  useEffect(() => { setInput(q); }, [q]);
  useEffect(() => { searchCoverage().then(setCov).catch(() => setCov({ books: {} })); }, []);
  useEffect(() => {
    if (normalizeSearch(q).length < 2) { setRes({ status: 'idle', list: [] }); return; }
    let alive = true;
    setRes({ status: 'loading', list: [] });
    searchHadith(q, tr.lang).then(list => alive && setRes({ status: 'ready', list })).catch(() => alive && setRes({ status: 'ready', list: [] }));
    return () => { alive = false; };
  }, [q, tr.lang]);

  const covered = cov ? BOOK_IDS.filter(b => cov.books[b]) : [];

  return (
    <div className={s.page}>
      <div className={`nq-wrap ${s.wrap} ${s.narrow} ${s.viewWrap}`}>
        <nav className={s.crumbs} aria-label={tr('مسار التصفح')}>
          <Link to="/hadith">{tr('الأحاديث')}</Link>
        </nav>
        <h1 className={s.h1}>{tr('البحث في الأحاديث')}</h1>
        <form className={s.searchRow} role="search" onSubmit={e => { e.preventDefault(); setSp(input.trim() ? { q: input.trim() } : {}); }}>
          <label className={`nq-input ${s.search}`}>
            <Icon name="search" />
            <input type="search" value={input} onChange={e => setInput(e.target.value)} dir="auto" autoFocus={!q}
              placeholder={tr('كلمة أو جملة من الحديث…')} aria-label={tr('ابحث في الأحاديث')} enterKeyHint="search" />
          </label>
          <button type="submit" className="nq-btn gold">{tr('بحث')}</button>
        </form>

        <details className={`nq-card ${s.scope}`} open={!q}>
          <summary><Icon name="list" />{tr('أين يبحث؟')}</summary>
          <p>{tr('يبحث في ما على جهازك فقط: الأربعين النووية والأحاديث القدسية وأحاديث «حديث اليوم» كاملة، والكتب التي حمّلتها، والأبواب والأحاديث التي فتحتها من قبل. لا يُنزّل البحث كتبًا كاملة من تلقاء نفسه؛ لتبحث في كتاب كامل حمّله أولًا من صفحته («تحميل للقراءة بدون إنترنت»).')}</p>
          <p>{tr('اكتب بالعربية للبحث في نص الحديث (بلا تشكيل، والهمزات والتاء المربوطة سواء)، أو بلغة الترجمة للبحث في الترجمة.')}</p>
          {covered.length > 0 && (
            <ul className={s.covList}>
              {covered.map(b => {
                const c = cov.books[b];
                return (
                  <li key={b}>
                    <b>{bookName(b, tr)}</b>
                    {c.downloaded ? tr('محمَّل كاملًا') : tr('{a} من الأبواب و{b} من الأحاديث فتحتها', { a: num(c.chapters, tr.lang), b: num(c.hadith, tr.lang) })}
                  </li>
                );
              })}
            </ul>
          )}
        </details>

        {res.status === 'loading' && <Waiting lines={4} label={tr('جارٍ البحث')} />}
        {res.status === 'ready' && (
          <p className={s.count} role="status">
            {res.list.length ? tr('عدد النتائج: {n}', { n: num(res.list.length, tr.lang) }) : tr('لا نتائج في ما على جهازك. جرّب كلمة أخرى، أو حمّل الكتاب الذي تبحث فيه.')}
          </p>
        )}
        {res.status === 'ready' && res.list.length > 0 && (
          <ul className={s.list}>
            {res.list.map(r => {
              const ar = r.lang3 === 'ara';
              return (
                <li key={`${r.book}:${r.number}`}>
                  <Link to={`/hadith/${r.book}/${r.number}`} className={`nq-card ${s.hItem}`}>
                    <span className={s.hTop}>
                      <span className={s.hNum}>{refLine(r.book, r.number, tr)}</span>
                    </span>
                    {ar
                      ? <HadithText text={snippet(r.text, q)} query={q} className={s.res} />
                      : <span className={s.resTr} dir={RTL_EDITIONS.includes(r.lang3) || hasArabic(r.text) ? 'rtl' : 'ltr'}>{markNodes(snippet(r.text, q), q)}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        {res.status === 'idle' && !q && (
          <div className={`nq-card ${s.empty}`}>
            <Badge8 icon="search" size={56} />
            <p>{tr('مثال: «إنما الأعمال بالنيات» أو «الدين النصيحة».')}</p>
          </div>
        )}
      </div>
    </div>
  );
}
