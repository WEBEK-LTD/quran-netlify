// Quizzes (المسابقات): review, edit, add and delete the quiz questions.
// The questions ship with the site (src/data/quiz); the server keeps one row per
// edited, added or deleted question (/admin/content/quiz_kids|quiz_adults), and the
// site merges those rows over its copy. «تمت المراجعة» records who checked a
// question and when; any later edit needs a new review.
import { useEffect, useId, useMemo, useState } from 'react';
import { Icon } from '../../components/ornaments/Ornaments';
import { SURAHS_META } from '../../data';
import { translate } from '../../l10n';
import { loadBundled } from '../../data/quiz';
import { LANGS, BOOKS, REFS, PROPHETS, COMPANIONS } from '../../data/quiz/common';
import { CATEGORIES, LEVELS, validateQuestion } from '../../data/quiz/validate';
import { listAdmin, saveItem, deleteItem, restoreItem } from '../../content/adminContent';
import { CAT_LABEL, LEVEL_LABEL, Rich, SourceLine, optionText, pickText, promptText } from '../quiz/shared';
import quizStyles from '../QuizPage.module.css';
import qs from './QuizTab.module.css';
import {
  styles, useLoader, useNotice, useDebounced, TabHeader, SectionCard, Pill, Ico, Kpi,
  ConfirmDialog, Toast, ErrorLine, Empty, PageLoader, Pagination, fmtDate, errMsg,
} from './shared';

const AUD_LABEL = { kids: 'الأطفال', adults: 'الكبار' };
const LANG_LABEL = { ar: 'العربية', en: 'English', tr: 'Türkçe', fr: 'Français', ur: 'اردو', id: 'Indonesia' };
const TYPE_LABEL = { mc: 'اختيار من متعدد', tf: 'صح أو خطأ', pick: 'اختر العبارة الصحيحة' };
const STATUS = [
  ['all', 'الكل'], ['pending', 'بانتظار المراجعة'], ['reviewed', 'تمت المراجعة'],
  ['edited', 'معدّل'], ['added', 'مضاف'], ['deleted', 'محذوف'],
];
const OPT_KINDS = [['t', 'نص'], ['n', 'رقم'], ['s', 'سورة'], ['p', 'نبي'], ['c', 'صحابي أو علم']];
const SRC_KINDS = [['q', 'آية من القرآن'], ['h', 'حديث'], ['r', 'مرجع معروف'], ['t', 'نص حر']];
const PER_PAGE = 20;
const empty6 = () => LANGS.map(() => '');
const kindOf = o => (Array.isArray(o) ? 't' : o && typeof o === 'object' ? ['n', 's', 'p', 'c', 'tf'].find(k => k in o) || 't' : 't');
const srcKind = s => (!s ? 'q' : s.k === 'r' ? (s.ref ? 'r' : 't') : s.k);
const clean = q => { const { reviewed, _reviewed, ...rest } = q || {}; return rest; }; // eslint-disable-line no-unused-vars

// validate.js speaks English (it also serves the test suite); the dashboard shows Arabic.
const FIELD_AR = { question: 'السؤال', explanation: 'الشرح', reference: 'المرجع' };
const fieldAr = f => FIELD_AR[f] || f.replace(/^option (\d+)/, 'الخيار $1');
const LANG_AR = l => LANG_LABEL[l] || l;
function arabize(m) {
  const rules = [
    [/^id "(.*)" is not valid$/, (_, v) => `المعرّف «${v}» غير صالح: حروف إنجليزية صغيرة وأرقام وشرطات فقط`],
    [/^category .* is not valid/, () => 'الفئة لا تناسب هذا الجمهور'],
    [/^level .* is not valid/, () => 'المستوى لا يناسب هذا الجمهور'],
    [/^type .* is not valid$/, () => 'نوع السؤال غير صالح'],
    [/^(.+): needs \d+ languages$/, (_, f) => `${fieldAr(f)}: يجب كتابته باللغات الست`],
    [/^(.+) \[(\w+)\]: missing or untrimmed text$/, (_, f, l) => `${fieldAr(f)} (${LANG_AR(l)}): ناقص أو فيه مسافة زائدة في أوله أو آخره`],
    [/^(.+) \[(\w+)\]: not in Arabic script$/, (_, f, l) => `${fieldAr(f)} (${LANG_AR(l)}): يجب أن يكون بالحروف العربية`],
    [/^(.+) \[(\w+)\]: not translated$/, (_, f, l) => `${fieldAr(f)} (${LANG_AR(l)}): لم يُترجم`],
    [/^options missing$/, () => 'لا توجد خيارات'],
    [/^needs 2–4 options$/, () => 'يجب أن تكون الخيارات من ٢ إلى ٤'],
    [/^true\/false needs/, () => 'سؤال «صح أو خطأ» يحتاج خياري صح وخطأ فقط'],
    [/^option (\d+) is empty$/, (_, n) => `الخيار ${n} فارغ`],
    [/^option (\d+): not a number$/, (_, n) => `الخيار ${n}: ليس رقمًا`],
    [/^option (\d+): surah (.+) does not exist$/, (_, n) => `الخيار ${n}: السورة غير موجودة`],
    [/^option (\d+): unknown prophet/, (_, n) => `الخيار ${n}: اسم نبي غير معروف`],
    [/^option (\d+): unknown name/, (_, n) => `الخيار ${n}: اسم غير معروف`],
    [/^option (\d+) is not valid$/, (_, n) => `الخيار ${n} غير صالح`],
    [/^two options are the same \[(\w+)\]$/, (_, l) => `خياران متطابقان (${LANG_AR(l)})`],
    [/^the correct answer is not one of the options$/, () => 'حدّد الإجابة الصحيحة من الخيارات'],
    [/^source missing$/, () => 'المصدر مطلوب'],
    [/^surah (.+) does not exist$/, () => 'المصدر: السورة غير موجودة'],
    [/^ayah (\d+):(\d+) does not exist \((\d+) ayahs\)$/, (_, s, a, n) => `المصدر: سورة ${s} فيها ${n} آية فقط، ولا توجد الآية ${a}`],
    [/^ayah range .* is not valid$/, () => 'المصدر: آخر آية يجب أن تكون بعد أول آية وداخل السورة'],
    [/^Quran source .* needs the words/, () => 'المصدر: اكتب كلمات من الآية (للتحقق من النص)'],
    [/^unknown hadith collection/, () => 'المصدر: كتاب الحديث غير معروف'],
    [/^hadith number .* is not valid$/, () => 'المصدر: رقم الحديث غير صالح'],
    [/^unknown reference/, () => 'المصدر: المرجع غير معروف'],
    [/^unknown source kind/, () => 'نوع المصدر غير معروف'],
  ];
  for (const [re, fn] of rules) { const mm = m.match(re); if (mm) return fn(...mm); }
  return m;
}

// The site's own strings for a preview in any language.
function previewTr(lang) {
  const t = (s, vars) => translate(lang, s, vars);
  t.lang = lang; t.dir = lang === 'ar' || lang === 'ur' ? 'rtl' : 'ltr';
  return t;
}

export default function QuizTab() {
  const [aud, setAud] = useState('kids');
  const kind = `quiz_${aud}`;
  const bundled = useLoader(() => loadBundled(aud), [aud]);
  const remote = useLoader(() => listAdmin(kind), [kind]);
  const [notice, showNotice, hideNotice] = useNotice();
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim(), 200);
  const [cat, setCat] = useState('');
  const [level, setLevel] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null); // { id, isNew }

  useEffect(() => { setCat(''); setLevel(''); setPage(1); setEditing(null); }, [aud]);
  useEffect(() => { setPage(1); }, [q, cat, level, status]);

  // one entry per question: bundled original, server row, merged data, status flags
  const entries = useMemo(() => {
    const rows = new Map();
    for (const r of (remote.data && remote.data.items) || []) if (r && r.id != null) rows.set(String(r.id), r);
    const out = [];
    const seen = new Set();
    for (const b of bundled.data || []) {
      const row = rows.get(b.id);
      seen.add(b.id);
      out.push({ id: b.id, orig: clean(b), row, data: row && row.data ? { ...clean(b), ...row.data, id: b.id } : clean(b) });
    }
    for (const [id, row] of rows) {
      if (seen.has(id) || !row.data) continue;
      out.push({ id, orig: null, row, data: { ...row.data, id } });
    }
    return out.map(e => ({
      ...e,
      deleted: !!(e.row && e.row.deleted),
      reviewed: !!(e.row && e.row.reviewed && !e.row.deleted),
      edited: !!(e.orig && e.row && e.row.data && !e.row.deleted),
      added: !e.orig,
    }));
  }, [bundled.data, remote.data]);

  const counts = useMemo(() => {
    const live = entries.filter(e => !e.deleted);
    return {
      total: live.length,
      reviewed: live.filter(e => e.reviewed).length,
      edited: entries.filter(e => e.edited).length,
      added: entries.filter(e => e.added && !e.deleted).length,
      deleted: entries.filter(e => e.deleted).length,
    };
  }, [entries]);

  const shown = useMemo(() => {
    const needle = q.toLowerCase();
    return entries.filter(e => {
      const d = e.data;
      if (cat && d.cat !== cat) return false;
      if (level && String(d.level) !== level) return false;
      if (status === 'pending' && (e.reviewed || e.deleted)) return false;
      if (status === 'reviewed' && !e.reviewed) return false;
      if (status === 'edited' && !e.edited) return false;
      if (status === 'added' && !(e.added && !e.deleted)) return false;
      if (status === 'deleted' && !e.deleted) return false;
      if (!needle) return true;
      const hay = [e.id, ...(d.q || []), ...(d.x || []), ...(d.o || []).flatMap(o => (Array.isArray(o) ? o : [optionText(o, previewTr('ar'))]))].join(' ').toLowerCase();
      return hay.includes(needle);
    });
  }, [entries, q, cat, level, status]);

  const pageItems = shown.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const loading = (bundled.loading && !bundled.data) || (remote.loading && !remote.data && !remote.error);
  const current = editing && (editing.isNew ? editing : entries.find(e => e.id === editing.id));

  async function act(fn, ok) {
    try { await fn(); showNotice('ok', ok); await remote.reload({ silent: true }); return true; }
    catch (e) { showNotice('err', errMsg(e)); return false; }
  }

  return (
    <div className={styles.tabContent}>
      <TabHeader icon="quiz" title="المسابقات"
        sub="أسئلة المسابقات والألعاب: راجعها، عدّلها، أضف أسئلة جديدة أو احذف. التعديلات تظهر في الموقع والتطبيق فورًا.">
        <div className={`nq-seg ${styles.seg}`} role="group" aria-label="الجمهور">
          {['kids', 'adults'].map(a => (
            <button key={a} type="button" aria-pressed={aud === a} onClick={() => setAud(a)}>أسئلة {AUD_LABEL[a]}</button>
          ))}
        </div>
      </TabHeader>

      <div className={styles.helper}>
        <Ico name="info" />
        <span>النصوص الدينية لازم يراجعها شيخ أو متخصص قبل اعتمادها. افتح كل سؤال وتأكد من السؤال والإجابة والشرح والمصدر، ثم اضغط «تمت المراجعة ✓». أي تعديل بعد المراجعة يرجّع السؤال إلى «بانتظار المراجعة».</span>
      </div>

      {remote.error && <ErrorLine message={`تعذّر تحميل التعديلات من الخادم (${remote.error}). تظهر الأسئلة الأصلية فقط، ولن يُحفظ أي تعديل حتى يعمل الاتصال.`} onRetry={() => remote.reload()} />}
      {bundled.error && <ErrorLine message={bundled.error} onRetry={() => bundled.reload()} />}
      {loading && <PageLoader label="جارٍ تحميل الأسئلة..." />}

      {!loading && !current && (
        <>
          <div className={styles.kpiGrid}>
            <Kpi icon="list" label={`أسئلة ${AUD_LABEL[aud]}`} value={counts.total} sub={`${counts.added} مضاف · ${counts.edited} معدّل · ${counts.deleted} محذوف`} />
            <Kpi icon="check" label="تمت المراجعة" value={`${counts.reviewed} / ${counts.total}`}
              sub={counts.total ? `${Math.round((100 * counts.reviewed) / counts.total)}٪ من الأسئلة` : undefined}
              onClick={() => setStatus('reviewed')} />
            <Kpi icon="timer" label="بانتظار المراجعة" value={counts.total - counts.reviewed} tone="warn" onClick={() => setStatus('pending')} />
          </div>

          <SectionCard icon="list" title="الأسئلة"
            action={<button type="button" className="nq-btn gold sm" onClick={() => setEditing({ isNew: true, id: null })}><Icon name="plus" />إضافة سؤال</button>}>
            <div className={styles.toolbar}>
              <label className={`nq-input ${styles.searchBox}`}>
                <Icon name="search" />
                <input type="search" aria-label="بحث في الأسئلة" placeholder="بحث في نص السؤال أو الإجابات أو المعرّف..."
                  value={search} onChange={e => setSearch(e.target.value)} />
              </label>
              <select className={`${styles.input} ${styles.select} ${qs.sel}`} value={cat} onChange={e => setCat(e.target.value)} aria-label="الفئة">
                <option value="">كل الفئات</option>
                {CATEGORIES[aud].map(c => <option key={c} value={c}>{CAT_LABEL[c]}</option>)}
              </select>
              <select className={`${styles.input} ${styles.select} ${qs.sel}`} value={level} onChange={e => setLevel(e.target.value)} aria-label="المستوى">
                <option value="">كل المستويات</option>
                {LEVELS[aud].map(l => <option key={l} value={String(l)}>{LEVEL_LABEL[l]}</option>)}
              </select>
            </div>
            <div className={`nq-seg ${styles.seg}`} role="group" aria-label="حالة المراجعة">
              {STATUS.map(([k, l]) => <button key={k} type="button" aria-pressed={status === k} onClick={() => setStatus(k)}>{l}</button>)}
            </div>
            <p className={styles.resultCount}><b className="nq-num">{shown.length}</b> سؤال</p>
            {shown.length === 0 ? <Empty icon="search" text="لا توجد أسئلة بهذه التصفية" /> : (
              <ul className={qs.list}>
                {pageItems.map(e => (
                  <li key={e.id}>
                    <button type="button" className={`${qs.item} ${e.deleted ? qs.itemGone : ''}`} onClick={() => setEditing({ id: e.id })}>
                      <span className={qs.itemTop}>
                        <bdi className={styles.ltrInline}>{e.id}</bdi>
                        <Pill tone="gold">{CAT_LABEL[e.data.cat] || e.data.cat}</Pill>
                        <Pill tone="muted">{LEVEL_LABEL[e.data.level] || e.data.level}</Pill>
                        {e.deleted ? <Pill tone="danger" icon="trash">محذوف</Pill>
                          : e.reviewed ? <Pill tone="ok" icon="check">تمت المراجعة</Pill>
                            : <Pill tone="warn" icon="timer">بانتظار المراجعة</Pill>}
                        {e.edited && <Pill tone="info" icon="pen">معدّل</Pill>}
                        {e.added && <Pill tone="info" icon="plus">مضاف</Pill>}
                      </span>
                      <span className={qs.itemQ}><Rich text={promptText(e.data, previewTr('ar'))} /></span>
                      <span className={qs.itemA}><Icon name="check" /> {e.data.o && e.data.o[e.data.a] !== undefined ? <Rich text={optionText(e.data.o[e.data.a], previewTr('ar'))} /> : '—'}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <Pagination page={page} perPage={PER_PAGE} total={shown.length} onPage={setPage} />
          </SectionCard>
        </>
      )}

      {!loading && current && (
        <Editor
          key={current.id || 'new'} aud={aud} entry={current.isNew ? null : current}
          takenIds={new Set(entries.map(e => e.id))}
          onBack={() => setEditing(null)}
          onSave={(data, reviewed) => act(() => saveItem(kind, data.id, data, reviewed),
            reviewed ? 'تم الحفظ وتسجيل المراجعة' : 'تم حفظ السؤال').then(ok => { if (ok) setEditing({ id: data.id }); return ok; })}
          onDelete={id => act(() => deleteItem(kind, id), 'تم حذف السؤال من الموقع')}
          onRestore={id => act(() => restoreItem(kind, id), 'تم استرجاع النسخة الأصلية').then(ok => { if (ok && current.added) setEditing(null); return ok; })}
        />
      )}
      <Toast notice={notice} onClose={hideNotice} />
    </div>
  );
}

function newQuestion(aud) {
  return {
    id: `${aud === 'kids' ? 'k' : 'a'}-new-${Date.now().toString(36)}`,
    cat: CATEGORIES[aud][0], level: 1, type: 'mc',
    q: empty6(), o: [empty6(), empty6(), empty6()], a: 0, x: empty6(),
    src: { k: 'q', s: 1, a: 1, v: '' },
  };
}

function Editor({ aud, entry, takenIds, onBack, onSave, onDelete, onRestore }) {
  const isNew = !entry;
  const [d, setD] = useState(() => JSON.parse(JSON.stringify(entry ? entry.data : newQuestion(aud))));
  const [lang, setLang] = useState('ar');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [showErr, setShowErr] = useState(false);
  const uid = useId();
  const li = LANGS.indexOf(lang);
  const rtl = lang === 'ar' || lang === 'ur';
  const dirty = JSON.stringify(d) !== JSON.stringify(entry ? entry.data : null);

  const errs = useMemo(() => {
    const e = validateQuestion(d, aud).map(arabize);
    if (isNew && takenIds.has(d.id)) e.unshift('هذا المعرّف مستخدم لسؤال آخر');
    return e;
  }, [d, aud, isNew, takenIds]);

  const set = patch => setD(x => ({ ...x, ...patch }));
  const setTuple = (field, v) => setD(x => { const t = [...(x[field] || empty6())]; t[li] = v; return { ...x, [field]: t }; });
  const setOpt = (i, v) => setD(x => { const o = [...x.o]; o[i] = v; return { ...x, o }; });
  const setType = type => setD(x => {
    if (type === 'tf') return { ...x, type, q: x.q || empty6(), o: [{ tf: true }, { tf: false }], a: 0 };
    const o = x.type === 'tf' ? [empty6(), empty6(), empty6()] : x.o;
    return { ...x, type, q: type === 'pick' ? null : x.q || empty6(), o, a: Math.min(x.a, o.length - 1) };
  });
  const setOptKind = (i, k) => setOpt(i, k === 't' ? empty6() : k === 'n' ? { n: 1 } : k === 's' ? { s: 1 } : k === 'p' ? { p: 'adam' } : { c: 'abubakr' });
  const addOpt = () => setD(x => ({ ...x, o: [...x.o, empty6()] }));
  const delOpt = i => setD(x => { const o = x.o.filter((_, k) => k !== i); return { ...x, o, a: x.a === i ? 0 : x.a > i ? x.a - 1 : x.a }; });
  const setSrc = patch => setD(x => ({ ...x, src: { ...x.src, ...patch } }));
  const setSrcKind = k => set({ src: k === 'q' ? { k: 'q', s: 1, a: 1, v: '' } : k === 'h' ? { k: 'h', book: 'bukhari', n: 1 } : k === 'r' ? { k: 'r', ref: 'ijma' } : { k: 'r', t: empty6() } });

  // languages with something missing (a dot on the tab)
  const missing = useMemo(() => LANGS.filter((l, i) => {
    const tuples = [d.type !== 'pick' ? d.q : null, d.x, ...(d.o || []).filter(Array.isArray), d.src && d.src.k === 'r' && !d.src.ref ? d.src.t : null].filter(Boolean);
    return tuples.some(t => !String(t[i] || '').trim());
  }), [d]);

  async function save(reviewed) {
    if (errs.length) { setShowErr(true); return; }
    setBusy(true);
    await onSave(clean(d), reviewed);
    setBusy(false);
  }

  const row = entry && entry.row;
  const surah = d.src && d.src.k === 'q' ? SURAHS_META[(d.src.s || 1) - 1] : null;
  const ptr = previewTr(lang);

  return (
    <div className={qs.editor}>
      <div className={qs.edHead}>
        <button type="button" className="nq-btn ghost sm" onClick={onBack}><Icon name="back" />كل الأسئلة</button>
        <h2 className={qs.edTitle}>{isNew ? 'سؤال جديد' : <>تعديل السؤال <bdi className={styles.ltrInline}>{d.id}</bdi></>}</h2>
        <span className={qs.edPills}>
          {entry && entry.deleted && <Pill tone="danger" icon="trash">محذوف من الموقع</Pill>}
          {entry && entry.reviewed && <Pill tone="ok" icon="check">تمت المراجعة{row.reviewed_by ? ` — ${row.reviewed_by}` : ''}{row.reviewed_at ? ` · ${fmtDate(row.reviewed_at)}` : ''}</Pill>}
          {entry && !entry.reviewed && !entry.deleted && <Pill tone="warn" icon="timer">بانتظار المراجعة</Pill>}
          {entry && entry.edited && <Pill tone="info" icon="pen">معدّل عن الأصل</Pill>}
          {entry && entry.added && <Pill tone="info" icon="plus">سؤال مضاف</Pill>}
        </span>
      </div>

      <div className={qs.edGrid}>
        <SectionCard icon="pen" title="بيانات السؤال" as="div">
          <div className={qs.row3}>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor={`${uid}-id`}>المعرّف</label>
              <input id={`${uid}-id`} className={`${styles.input} ${styles.ltr}`} value={d.id} readOnly={!isNew}
                onChange={e => set({ id: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} />
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor={`${uid}-cat`}>الفئة</label>
              <select id={`${uid}-cat`} className={`${styles.input} ${styles.select}`} value={d.cat} onChange={e => set({ cat: e.target.value })}>
                {CATEGORIES[aud].map(c => <option key={c} value={c}>{CAT_LABEL[c]}</option>)}
              </select>
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor={`${uid}-lvl`}>المستوى</label>
              <select id={`${uid}-lvl`} className={`${styles.input} ${styles.select}`} value={d.level} onChange={e => set({ level: Number(e.target.value) })}>
                {LEVELS[aud].map(l => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}
              </select>
            </div>
          </div>
          <div className={styles.field}>
            <span className={styles.fieldLabel} id={`${uid}-type`}>نوع السؤال</span>
            <div className={`nq-seg ${styles.seg}`} role="group" aria-labelledby={`${uid}-type`}>
              {Object.entries(TYPE_LABEL).map(([k, l]) => <button key={k} type="button" aria-pressed={d.type === k} onClick={() => setType(k)}>{l}</button>)}
            </div>
          </div>

          <div className={styles.field}>
            <span className={styles.fieldLabel} id={`${uid}-lang`}>لغة النص</span>
            <div className={qs.langs} role="group" aria-labelledby={`${uid}-lang`}>
              {LANGS.map(l => (
                <button key={l} type="button" className={qs.langBtn} aria-pressed={lang === l} onClick={() => setLang(l)}>
                  {LANG_LABEL[l]}{missing.includes(l) && <span className={qs.dot} aria-label="ناقص" />}
                </button>
              ))}
            </div>
            <p className={styles.note}>اكتب السؤال والخيارات والشرح بكل لغة. الآيات بين ﴿ ﴾ تبقى بالعربية في كل اللغات.</p>
          </div>

          {d.type !== 'pick' && (
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor={`${uid}-q`}>السؤال ({LANG_LABEL[lang]})</label>
              <textarea id={`${uid}-q`} className={styles.input} rows={2} dir={rtl ? 'rtl' : 'ltr'} lang={lang}
                value={(d.q || [])[li] || ''} onChange={e => setTuple('q', e.target.value)} />
            </div>
          )}

          <fieldset className={qs.fs}>
            <legend className={styles.fieldLabel}>الخيارات والإجابة الصحيحة</legend>
            {d.type === 'tf' ? (
              <div className={`nq-seg ${styles.seg}`} role="radiogroup" aria-label="الإجابة الصحيحة">
                {[['صح', 0], ['خطأ', 1]].map(([l, i]) => <button key={i} type="button" role="radio" aria-checked={d.a === i} aria-pressed={d.a === i} onClick={() => set({ a: i })}>العبارة {l}</button>)}
              </div>
            ) : (
              <>
                {d.o.map((o, i) => {
                  const k = kindOf(o);
                  return (
                    <div key={i} className={`${qs.opt} ${d.a === i ? qs.optOn : ''}`}>
                      <label className={qs.optRight}>
                        <input type="radio" name={`${uid}-a`} checked={d.a === i} onChange={() => set({ a: i })} />
                        <span>{d.a === i ? 'الصحيحة' : `خيار ${i + 1}`}</span>
                      </label>
                      <select className={`${styles.input} ${styles.select} ${qs.optKind}`} value={k} onChange={e => setOptKind(i, e.target.value)} aria-label={`نوع الخيار ${i + 1}`}>
                        {OPT_KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      </select>
                      <div className={qs.optVal}>
                        {k === 't' && <input className={styles.input} dir={rtl ? 'rtl' : 'ltr'} lang={lang} aria-label={`الخيار ${i + 1} (${LANG_LABEL[lang]})`} value={o[li] || ''} onChange={e => { const t = [...o]; t[li] = e.target.value; setOpt(i, t); }} />}
                        {k === 'n' && <input className={styles.input} type="number" aria-label={`الخيار ${i + 1}`} value={o.n} onChange={e => setOpt(i, { n: Number(e.target.value) })} />}
                        {k === 's' && (
                          <select className={`${styles.input} ${styles.select}`} aria-label={`الخيار ${i + 1}`} value={o.s} onChange={e => setOpt(i, { s: Number(e.target.value) })}>
                            {SURAHS_META.map((m, n) => <option key={n} value={n + 1}>{n + 1}. سورة {m[0]}</option>)}
                          </select>
                        )}
                        {k === 'p' && (
                          <select className={`${styles.input} ${styles.select}`} aria-label={`الخيار ${i + 1}`} value={o.p} onChange={e => setOpt(i, { p: e.target.value })}>
                            {Object.entries(PROPHETS).map(([id, t]) => <option key={id} value={id}>{t[0]}</option>)}
                          </select>
                        )}
                        {k === 'c' && (
                          <select className={`${styles.input} ${styles.select}`} aria-label={`الخيار ${i + 1}`} value={o.c} onChange={e => setOpt(i, { c: e.target.value })}>
                            {Object.entries(COMPANIONS).map(([id, t]) => <option key={id} value={id}>{t[0]}</option>)}
                          </select>
                        )}
                      </div>
                      <button type="button" className={`nq-ibtn ${styles.ibtnDanger}`} onClick={() => delOpt(i)} disabled={d.o.length <= 2} aria-label={`حذف الخيار ${i + 1}`} title="حذف الخيار"><Ico name="trash" /></button>
                    </div>
                  );
                })}
                {d.o.length < 4 && <button type="button" className="nq-btn ghost sm" onClick={addOpt}><Icon name="plus" />إضافة خيار</button>}
                <p className={styles.note}>ترتيب الخيارات يتغيّر في كل جولة، فلا يهم مكان الإجابة الصحيحة. «نبي» و«صحابي» و«سورة» تُترجم تلقائيًا.</p>
              </>
            )}
          </fieldset>

          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor={`${uid}-x`}>الشرح ({LANG_LABEL[lang]}) <span className={styles.fieldHint}>سطر أو سطران</span></label>
            <textarea id={`${uid}-x`} className={styles.input} rows={3} dir={rtl ? 'rtl' : 'ltr'} lang={lang}
              value={(d.x || [])[li] || ''} onChange={e => setTuple('x', e.target.value)} />
          </div>

          <fieldset className={qs.fs}>
            <legend className={styles.fieldLabel}>المصدر</legend>
            <div className={`nq-seg ${styles.seg}`} role="group" aria-label="نوع المصدر">
              {SRC_KINDS.map(([k, l]) => <button key={k} type="button" aria-pressed={srcKind(d.src) === k} onClick={() => setSrcKind(k)}>{l}</button>)}
            </div>
            {d.src.k === 'q' && (
              <>
                <div className={qs.row3}>
                  <div className={styles.field}>
                    <label className={styles.fieldLabel} htmlFor={`${uid}-s`}>السورة</label>
                    <select id={`${uid}-s`} className={`${styles.input} ${styles.select}`} value={d.src.s} onChange={e => setSrc({ s: Number(e.target.value), a: 1, b: undefined })}>
                      {SURAHS_META.map((m, n) => <option key={n} value={n + 1}>{n + 1}. {m[0]} ({m[2]} آية)</option>)}
                    </select>
                  </div>
                  <div className={styles.field}>
                    <label className={styles.fieldLabel} htmlFor={`${uid}-a`}>الآية</label>
                    <input id={`${uid}-a`} className={styles.input} type="number" min={1} max={surah ? surah[2] : 286} value={d.src.a}
                      onChange={e => setSrc({ a: Number(e.target.value) })} />
                  </div>
                  <div className={styles.field}>
                    <label className={styles.fieldLabel} htmlFor={`${uid}-b`}>إلى الآية <span className={styles.fieldHint}>(اختياري)</span></label>
                    <input id={`${uid}-b`} className={styles.input} type="number" min={1} max={surah ? surah[2] : 286} value={d.src.b ?? ''}
                      onChange={e => setSrc({ b: e.target.value === '' ? undefined : Number(e.target.value) })} />
                  </div>
                </div>
                {!d.src.gen && (
                  <div className={styles.field}>
                    <label className={styles.fieldLabel} htmlFor={`${uid}-v`}>كلمات من الآية <span className={styles.fieldHint}>بدون تشكيل، للتحقق من أن المصدر صحيح</span></label>
                    <input id={`${uid}-v`} className={styles.input} lang="ar" dir="rtl" value={d.src.v || ''} onChange={e => setSrc({ v: e.target.value })} />
                  </div>
                )}
              </>
            )}
            {d.src.k === 'h' && (
              <div className={qs.row3}>
                <div className={styles.field}>
                  <label className={styles.fieldLabel} htmlFor={`${uid}-book`}>الكتاب</label>
                  <select id={`${uid}-book`} className={`${styles.input} ${styles.select}`} value={d.src.book} onChange={e => setSrc({ book: e.target.value })}>
                    {Object.entries(BOOKS).map(([id, t]) => <option key={id} value={id}>{t[0]}</option>)}
                  </select>
                </div>
                <div className={styles.field}>
                  <label className={styles.fieldLabel} htmlFor={`${uid}-hn`}>رقم الحديث</label>
                  <input id={`${uid}-hn`} className={styles.input} type="number" min={1} value={d.src.n} onChange={e => setSrc({ n: Number(e.target.value) })} />
                </div>
              </div>
            )}
            {d.src.k === 'r' && d.src.ref !== undefined && (
              <select className={`${styles.input} ${styles.select}`} aria-label="المرجع" value={d.src.ref} onChange={e => setSrc({ ref: e.target.value })}>
                {Object.entries(REFS).map(([id, t]) => <option key={id} value={id}>{t[0]}</option>)}
              </select>
            )}
            {d.src.k === 'r' && d.src.ref === undefined && (
              <input className={styles.input} dir={rtl ? 'rtl' : 'ltr'} lang={lang} aria-label={`نص المصدر (${LANG_LABEL[lang]})`}
                value={(d.src.t || [])[li] || ''} onChange={e => { const t = [...(d.src.t || empty6())]; t[li] = e.target.value; setSrc({ t }); }} />
            )}
          </fieldset>

          {errs.length > 0 && (showErr || !isNew) && (
            <div className={qs.errs} role="alert">
              <b><Ico name="alert" /> يجب تصحيح ما يلي قبل الحفظ ({errs.length})</b>
              <ul>{errs.slice(0, 12).map((e, i) => <li key={i}>{e}</li>)}</ul>
            </div>
          )}

          <div className={qs.acts}>
            <button type="button" className="nq-btn gold" disabled={busy || (!dirty && !isNew)} onClick={() => save(false)}>
              <Icon name="check" />{isNew ? 'إضافة السؤال' : 'حفظ التعديلات'}
            </button>
            <button type="button" className={`nq-btn ${styles.btnOutlineOk}`} disabled={busy} onClick={() => save(true)}>
              تمت المراجعة ✓
            </button>
            {entry && entry.reviewed && !dirty && (
              <button type="button" className={styles.linkBtn} disabled={busy} onClick={() => save(false)}>إلغاء علامة المراجعة</button>
            )}
            <span className={qs.grow} />
            {entry && (entry.edited || entry.deleted || entry.added) && entry.row && (
              <button type="button" className="nq-btn ghost" disabled={busy} onClick={() => setConfirm({
                title: entry.added ? 'إزالة السؤال المضاف' : 'استرجاع الأصل',
                message: entry.added ? 'سيُزال هذا السؤال المضاف نهائيًا من الموقع.' : 'تُلغى كل التعديلات على هذا السؤال ويعود كما هو في نسخة الموقع الأصلية (ويرجع لقائمة «بانتظار المراجعة»).',
                confirmLabel: entry.added ? 'إزالة' : 'استرجاع الأصل', danger: !!entry.added, icon: 'repeat',
                onConfirm: () => onRestore(entry.id),
              })}><Icon name="repeat" />{entry.added ? 'إزالة نهائيًا' : 'استرجاع الأصل'}</button>
            )}
            {entry && !entry.deleted && (
              <button type="button" className={`nq-btn ${styles.btnOutlineDanger}`} disabled={busy} onClick={() => setConfirm({
                title: 'حذف السؤال', danger: true, icon: 'trash', confirmLabel: 'حذف',
                message: 'سيختفي السؤال من الموقع والتطبيق. يمكنك استرجاعه لاحقًا من تصفية «محذوف».',
                onConfirm: () => onDelete(entry.id),
              })}><Ico name="trash" />حذف</button>
            )}
          </div>
          {row && (row.updated_at || row.updated_by) && (
            <p className={styles.note}>آخر تعديل على الخادم: {row.updated_by || '—'} · {fmtDate(row.updated_at)}</p>
          )}
        </SectionCard>

        <SectionCard icon="eye" title={`معاينة (${LANG_LABEL[lang]})`} as="div" className={qs.preview}>
          <div dir={ptr.dir} lang={lang} className={qs.previewIn}>
            <article className={`nq-card ${quizStyles.qcard} ${quizStyles.right}`} style={{ animation: 'none' }}>
              <h3 className={quizStyles.qtext}><Rich text={promptText(d, ptr)} /></h3>
              <div className={`${quizStyles.opts} ${d.type === 'tf' ? quizStyles.optsTf : ''}`}>
                {(d.o || []).map((o, i) => (
                  <div key={i} className={`${quizStyles.opt} ${i === d.a ? quizStyles.optRight : ''}`} style={{ animation: 'none' }}>
                    <span className={quizStyles.key}>{i + 1}</span>
                    <span className={quizStyles.optText}><Rich text={optionText(o, ptr) || '…'} /></span>
                    {i === d.a && <Icon name="check" className={quizStyles.optMark} />}
                  </div>
                ))}
              </div>
              <div className={quizStyles.reveal} style={{ animation: 'none' }}>
                <p className={quizStyles.xp}><Rich text={pickText(d.x, lang) || '…'} /></p>
                <SourceLine src={d.src} tr={ptr} />
              </div>
            </article>
          </div>
          <p className={styles.note}>هكذا يظهر السؤال للاعب بعد الإجابة (الإجابة الصحيحة باللون الأخضر).</p>
        </SectionCard>
      </div>
      {confirm && <ConfirmDialog {...confirm} onClose={() => setConfirm(null)} />}
    </div>
  );
}
