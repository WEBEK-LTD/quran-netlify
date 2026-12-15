// /hadith/:book — the book's chapters; ?s=<id> opens one chapter's hadith (one CDN file,
// shown 20 at a time). The two bundled books open straight on their hadith.
import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams, useNavigate } from 'react-router-dom';
import { Icon, Badge8, Pattern } from '../components/ornaments/Ornaments';
import { useTr, num } from '../l10n';
import { BOOKS } from './books';
import { isBundled, runsCount, runsToList, parseNumber, excerpt } from './core';
import {
  bookIndex, sectionName, getSection, downloads, downloadBook, downloadLangs, downloadSize, removeDownload,
} from './data';
import { bookName, hadithCount, fmtBytes, GradeChip, Waiting } from './parts';
import NotFoundHadith from './NotFoundHadith';
import s from './Hadith.module.css';

const PAGE = 20;

export default function HadithBook() {
  const { book } = useParams();
  const tr = useTr();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const ix = bookIndex(book);
  const [jump, setJump] = useState('');
  if (!ix || !BOOKS[book]) return <NotFoundHadith />;
  const b = BOOKS[book];
  const single = ix.sections.length === 1;
  const sid = single ? ix.sections[0][0] : (sp.get('s') !== null ? +sp.get('s') : null);
  const section = sid !== null ? ix.sections.find(x => x[0] === sid) : null;

  function onJump(e) {
    e.preventDefault();
    const n = parseNumber(jump);
    if (n) nav(`/hadith/${book}/${n}`);
  }

  return (
    <div className={s.page}>
      <header className={s.bhead}>
        <Pattern />
        <div className={`nq-wrap ${s.bheadIn}`}>
          <nav className={s.crumbs} aria-label={tr('مسار التصفح')}>
            <Link to="/hadith">{tr('الأحاديث')}</Link>
            {section && !single && <><Icon name="back" className={s.sep} /><Link to={`/hadith/${book}`}>{tr(b.name)}</Link></>}
          </nav>
          <h1>{section && !single ? sectionName(book, section, tr.lang) || tr('أحاديث غير مبوّبة في المصدر') : tr(b.name)}</h1>
          <p className={s.bsub}>
            {section && !single ? tr(b.name) : tr(b.author)}
            <span aria-hidden="true"> · </span>
            {hadithCount(section && !single ? runsCount(section[2]) : ix.count, tr)}
            {!section && !single && <><span aria-hidden="true"> · </span>{tr('{n} كتابًا', { n: num(ix.sections.length, tr.lang) })}</>}
          </p>
          <p className={s.bnote}>
            {b.grading === 'sahihayn' && <><span className={`${s.chip} ${s.gSahih}`}>{tr('صحيح')}</span>{tr('كل أحاديث هذا الكتاب صحيحة بحكمه.')}</>}
            {b.grading === 'graded' && <><Icon name="shield" />{tr('مع كل حديث حكم العلماء عليه كما ورد في المصدر.')}</>}
            {b.grading === 'none' && <><Icon name="shield" />{tr('لم يذكر المصدر أحكامًا لأحاديث هذا الكتاب.')}</>}
          </p>
          <div className={s.btools}>
            <form className={s.jump} onSubmit={onJump}>
              <label className="nq-input">
                <Icon name="list" />
                <input inputMode="decimal" value={jump} onChange={e => setJump(e.target.value)} placeholder={tr('رقم الحديث')} aria-label={tr('اذهب إلى حديث برقمه')} />
              </label>
              <button type="submit" className="nq-btn ghost sm">{tr('اذهب')}</button>
            </form>
            {!isBundled(book) ? <Download book={book} tr={tr} /> : <span className="nq-pill on"><Icon name="download" />{tr('مضمَّن — يعمل بدون إنترنت')}</span>}
          </div>
        </div>
      </header>

      <div className={`nq-wrap ${s.wrap} ${s.narrow}`}>
        {section ? <SectionHadith book={book} section={section} tr={tr} single={single} /> : <Sections book={book} ix={ix} tr={tr} />}
      </div>
    </div>
  );
}

function Sections({ book, ix, tr }) {
  return (
    <ol className={s.secList}>
      {ix.sections.map(sec => {
        const nums = runsToList(sec[2]);
        const title = sectionName(book, sec, tr.lang) || tr('أحاديث غير مبوّبة في المصدر');
        return (
          <li key={sec[0]}>
            <Link to={`/hadith/${book}?s=${sec[0]}`} className={`nq-card ${s.secItem}`}>
              {sec[0] ? <Badge8 size={42}>{num(sec[0], tr.lang)}</Badge8> : <Badge8 size={42} icon="doc" />}
              <span className={s.secText}>
                <b>{title}</b>
                <small>
                  {hadithCount(nums.length, tr)}
                  {sec[0] !== 0 && <> · {tr('من {a} إلى {b}', { a: num(nums[0], tr.lang), b: num(nums[nums.length - 1], tr.lang) })}</>}
                </small>
              </span>
              <Icon name="back" className={s.fwd} />
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

function SectionHadith({ book, section, tr, single }) {
  const ix = bookIndex(book);
  const [state, setState] = useState({ status: 'loading', list: [] });
  const [shown, setShown] = useState(PAGE);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let alive = true;
    setState({ status: 'loading', list: [] }); setShown(PAGE);
    getSection(book, section[0], 'ara')
      .then(list => { if (alive) setState({ status: 'ready', list }); })
      .catch(() => { if (alive) setState({ status: 'error', list: [] }); });
    return () => { alive = false; };
  }, [book, section[0], retry]); // eslint-disable-line react-hooks/exhaustive-deps

  const at = ix.sections.findIndex(x => x[0] === section[0]);
  const prev = at > 0 ? ix.sections[at - 1] : null;
  const next = at < ix.sections.length - 1 ? ix.sections[at + 1] : null;

  if (state.status === 'loading') return <Waiting lines={6} label={tr('جارٍ تحميل الأحاديث')} />;
  if (state.status === 'error') return <LoadError tr={tr} onRetry={() => setRetry(x => x + 1)} />;
  const list = state.list;
  return (
    <>
      <ul className={s.list}>
        {list.slice(0, shown).map(h => (
          <li key={h.hadithnumber}>
            <Link to={`/hadith/${book}/${h.hadithnumber}`} className={`nq-card ${s.hItem}`}>
              <span className={s.hTop}>
                <span className={s.hNum}>{tr('الحديث {n}', { n: num(h.hadithnumber, tr.lang) })}</span>
                <GradeChip book={book} grades={h.grades} tr={tr} />
              </span>
              <span className={`${s.ar} ${s.clamp}`} lang="ar" dir="rtl">{excerpt(h.text, 300)}</span>
            </Link>
          </li>
        ))}
      </ul>
      {shown < list.length && (
        <button type="button" className={`nq-btn ghost ${s.more}`} onClick={() => setShown(x => x + PAGE)}>
          <Icon name="chev" />{tr('عرض المزيد ({n} باقية)', { n: num(list.length - shown, tr.lang) })}
        </button>
      )}
      {!single && (
        <nav className={s.pager} aria-label={tr('التنقل بين الكتب')}>
          {prev ? <Link className="nq-btn ghost sm" to={`/hadith/${book}?s=${prev[0]}`}><Icon name="back" className={s.flipBack} />{tr('الكتاب السابق')}</Link> : <span />}
          {next ? <Link className="nq-btn ghost sm" to={`/hadith/${book}?s=${next[0]}`}>{tr('الكتاب التالي')}<Icon name="back" className={s.flipFwd} /></Link> : <span />}
        </nav>
      )}
    </>
  );
}

export function LoadError({ tr, onRetry }) {
  return (
    <div className={`nq-card ${s.empty}`} role="alert">
      <Badge8 icon="globe" size={56} />
      <p>{tr('تعذّر تحميل الأحاديث. تحقّق من اتصالك بالإنترنت؛ ما فتحته من قبل أو حمّلته يعمل بدون إنترنت.')}</p>
      {onRetry && <button type="button" className="nq-btn ghost sm" onClick={onRetry}><Icon name="repeat" />{tr('أعد المحاولة')}</button>}
    </div>
  );
}

function Download({ book, tr }) {
  const langs = downloadLangs(book, tr.lang);
  const size = downloadSize(book, langs);
  const [st, setSt] = useState({ status: 'checking', p: 0 });
  const ctl = useRef(null);
  useEffect(() => {
    let alive = true;
    downloads().then(d => { if (alive) setSt({ status: d[book] ? 'done' : 'idle', p: 0 }); }).catch(() => alive && setSt({ status: 'idle', p: 0 }));
    return () => { alive = false; if (ctl.current) ctl.current.abort(); };
  }, [book]);

  async function start() {
    const c = new AbortController();
    ctl.current = c;
    setSt({ status: 'running', p: 0 });
    try {
      await downloadBook(book, langs, { signal: c.signal, onProgress: p => setSt({ status: 'running', p }) });
      setSt({ status: 'done', p: 1 });
    } catch {
      setSt({ status: c.signal.aborted ? 'idle' : 'error', p: 0 });
    } finally { ctl.current = null; }
  }
  async function remove() {
    await removeDownload(book).catch(() => {});
    setSt({ status: 'idle', p: 0 });
  }

  if (st.status === 'checking') return null;
  if (st.status === 'running') {
    return (
      <div className={s.dl} role="status">
        <span className={s.dlBar}><i style={{ width: `${Math.round(st.p * 100)}%` }} /></span>
        <span className="nq-num">{num(Math.round(st.p * 100), tr.lang)}٪</span>
        <button type="button" className="nq-btn ghost sm" onClick={() => ctl.current && ctl.current.abort()}>{tr('إلغاء')}</button>
      </div>
    );
  }
  if (st.status === 'done') {
    return (
      <div className={s.dl}>
        <span className="nq-pill on"><Icon name="check" />{tr('محمَّل للقراءة بدون إنترنت')}</span>
        <button type="button" className="nq-btn ghost sm" onClick={remove}>{tr('حذف التحميل')}</button>
      </div>
    );
  }
  return (
    <div className={s.dl}>
      <button type="button" className="nq-btn ghost sm" onClick={start}>
        <Icon name="download" />{tr('تحميل للقراءة بدون إنترنت')} <small className="nq-num">({fmtBytes(size, tr)})</small>
      </button>
      {st.status === 'error' && <small className={s.err}>{tr('تعذّر التحميل، أعد المحاولة.')}</small>}
    </div>
  );
}
