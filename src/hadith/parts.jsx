// Shared pieces of the hadith pages: the text, the grade box, names and references.
import { useEffect, useState } from 'react';
import { Icon } from '../components/ornaments/Ornaments';
import { num } from '../l10n';
import { setGlobal } from '../store';
import { highlightSegments } from '../arabic';
import { splitQuoted, gradeSummary, cleanText, normalizeSearch, RTL_EDITIONS } from './core';
import { BOOKS, EDITION_LABEL } from './books';
import s from './Hadith.module.css';

export const bookName = (book, tr) => tr(BOOKS[book]?.name || book);

/** «رواه البخاري برقم ١٢» / «الأربعون النووية، الحديث رقم ٣» */
export function refLine(book, n, tr) {
  const b = BOOKS[book];
  if (b && b.by) return tr('رواه {by} برقم {n}', { by: tr(b.by), n: num(n, tr.lang) });
  return tr('{book}، الحديث رقم {n}', { book: bookName(book, tr), n: num(n, tr.lang) });
}

/** «حديث واحد» / «حديثان» / «٥ أحاديث» / «٤٢ حديثًا» */
export function hadithCount(n, tr) {
  if (n === 1) return tr('حديث واحد');
  if (n === 2) return tr('حديثان');
  if (n >= 3 && n <= 10) return tr('{n} أحاديث', { n: num(n, tr.lang) });
  return tr('{n} حديثًا', { n: num(n, tr.lang) });
}

export function fmtBytes(b, tr) {
  const mb = b / 1048576;
  return tr('{n} م.ب', { n: num(mb >= 10 ? Math.round(mb) : Math.max(0.1, Math.round(mb * 10) / 10), tr.lang) });
}

/** Text with every query word marked (Arabic normalized: no tashkeel, one alef, ة/ه, ى/ي). */
export function markNodes(text, query) {
  const words = normalizeSearch(query).split(' ').filter(w => w.length > 1);
  let segs = [{ text, match: false }];
  for (const w of words.length ? words : [query]) segs = segs.flatMap(g => (g.match ? [g] : highlightSegments(g.text, w)));
  return segs.map((g, i) => (g.match ? <mark key={i}>{g.text}</mark> : <span key={i}>{g.text}</span>));
}

/** The Arabic text: the narration softer, the quoted words in full colour. */
export function HadithText({ text, className = '', query = '' }) {
  const parts = splitQuoted(text);
  const render = (t) => (query ? markNodes(t, query) : t);
  return (
    <p className={`${s.ar} ${className}`} lang="ar" dir="rtl">
      {parts.map((p, i) => {
        if (!p.quoted) return <span key={i} className={p.quoted === false ? s.narr : undefined}>{render(p.text)}</span>;
        // the source pads quotes with spaces (`قال " اللهم … "`): keep them outside the «»
        const [, pre, body, post] = p.text.match(/^(\s*)([\s\S]*?)(\s*)$/);
        return <span key={i}>{pre}<span className={s.quote}>«{render(body)}»</span>{post}</span>;
      })}
    </p>
  );
}

/** Translation block with its language and, when it is not the visitor's language, a note. */
export function Translation({ tr: t, tr2, className = '' }) {
  if (!t || !cleanText(t.text)) return null;
  const rtl = RTL_EDITIONS.includes(t.lang3);
  return (
    <div className={`${s.trans} ${className}`}>
      {t.fallback && <p className={s.transNote}><Icon name="globe" />{tr2('الترجمة بلغتك غير متاحة لهذا الحديث، فنعرض الترجمة الإنجليزية.')}</p>}
      <p className={s.transText} lang={{ eng: 'en', tur: 'tr', fra: 'fr', urd: 'ur', ind: 'id' }[t.lang3]} dir={rtl ? 'rtl' : 'ltr'}>{cleanText(t.text)}</p>
      <small className={s.transSrc}>{tr2('الترجمة: {lang} — من المصدر نفسه', { lang: EDITION_LABEL[t.lang3] || t.lang3 })}</small>
    </div>
  );
}

const KIND_CLASS = { sahih: 'gSahih', hasan: 'gHasan', daif: 'gDaif', mawdu: 'gDaif', mixed: 'gMixed', other: 'gOther', none: 'gNone' };

/** Small chip for lists: the book's standing, or each grader's grade, or «لم يُذكر الحكم». */
export function GradeChip({ book, grades, tr }) {
  const g = gradeSummary(book, grades);
  const ar = tr.lang === 'ar' || tr.lang === 'ur';
  if (g.basis === 'sahihayn') return <span className={`${s.chip} ${s.gSahih}`}>{tr('صحيح')}</span>;
  if (g.basis === 'none') return <span className={`${s.chip} ${s.gNone}`}>{tr('لم يُذكر الحكم')}</span>;
  const first = g.list.find(x => x.kind !== 'none');
  const label = ar ? (first.gradeAr || first.grade) : first.grade;
  const who = ar ? (first.nameAr || first.name) : first.name;
  return (
    <span className={`${s.chip} ${s[KIND_CLASS[first.kind]]}`} title={g.list.map(x => `${x.name}: ${x.grade || '—'}`).join(' · ')}>
      <span dir="auto">{label}</span><small dir="auto">{who}</small>
      {g.list.length > 1 && <small className={s.chipMore}>+{num(g.list.length - 1, tr.lang)}</small>}
    </span>
  );
}

/** Full grade box on the hadith page. Grades and graders are shown exactly as the data gives them. */
export function GradeBox({ book, grades, tr }) {
  const g = gradeSummary(book, grades);
  const ar = tr.lang === 'ar' || tr.lang === 'ur';
  return (
    <section className={s.grade} aria-label={tr('درجة الحديث')}>
      <h3 className={s.gradeH}><Icon name="shield" />{tr('درجة الحديث')}</h3>
      {g.basis === 'sahihayn' && (
        <div className={s.gradeRow}>
          <span className={`${s.badge} ${s.gSahih}`}>{tr('صحيح')}</span>
          <span className={s.gradeWhy}>{tr('بحكم وروده في {book}؛ أحاديث الصحيحين المسندة صحيحة عند أهل العلم.', { book: bookName(book, tr) })}</span>
        </div>
      )}
      {g.basis === 'none' && (
        <div className={s.gradeRow}>
          <span className={`${s.badge} ${s.gNone}`}>{tr('لم يُذكر الحكم')}</span>
          <span className={s.gradeWhy}>{tr('لم يذكر المصدر حكمًا على هذا الحديث، فلا نذكر له حكمًا من عندنا.')}</span>
        </div>
      )}
      {g.basis === 'graders' && (
        <ul className={s.graders}>
          {g.list.map((x, i) => (
            <li key={i} className={s.gradeRow}>
              <span className={`${s.badge} ${s[KIND_CLASS[x.kind]]}`} dir="auto">
                {x.kind === 'none' ? tr('لم يُذكر الحكم') : (ar ? (x.gradeAr || x.grade) : x.grade)}
              </span>
              <span className={s.grader} dir="auto">{ar ? (x.nameAr || x.name) : x.name}</span>
              {ar && x.grade && <small className={s.raw} dir="ltr" lang="en">{x.name}: {x.grade}</small>}
            </li>
          ))}
        </ul>
      )}
      {g.basis === 'graders' && <p className={s.gradeFoot}>{tr('الأحكام كما وردت في المصدر بأسماء أصحابها، وقد يختلف العلماء في الحكم على الحديث الواحد.')}</p>}
    </section>
  );
}

/** Copy text to the clipboard with a toast. */
export async function copyText(text, okMsg, tr) {
  try {
    await navigator.clipboard.writeText(text);
    setGlobal({ toast: okMsg });
    return true;
  } catch {
    setGlobal({ toast: tr('تعذّر النسخ') });
    return false;
  }
}

/** Re-render when favourites / last read change (this tab or another). */
export function useHadithStore() {
  const [, bump] = useState(0);
  useEffect(() => {
    const f = () => bump(x => x + 1);
    window.addEventListener('nq-hadith-store', f);
    window.addEventListener('storage', f);
    return () => { window.removeEventListener('nq-hadith-store', f); window.removeEventListener('storage', f); };
  }, []);
}

export function Waiting({ lines = 3, label }) {
  return <div className={s.wait} aria-busy="true" aria-label={label}>{Array.from({ length: lines }, (_, i) => <span key={i} />)}</div>;
}
