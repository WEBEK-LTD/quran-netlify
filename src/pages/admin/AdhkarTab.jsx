// الأذكار (حصن المسلم): review, correct, add and delete the chapters of «حصن المسلم» shown on
// the adhkar page. The book ships with the site (src/data/hisn.json); the server keeps one row
// per edited, added or deleted chapter (/admin/content/hisn), and the site merges those rows
// over its copy. «تمت المراجعة» records who checked a chapter and when; a later edit needs a new review.
import { useEffect, useId, useMemo, useState } from 'react';
import { Icon } from '../../components/ornaments/Ornaments';
import { normalizeArabic } from '../../arabic';
import { loadHisn, HISN_GROUPS } from '../../adhkar/hisn';
import { listAdmin, saveItem, deleteItem, restoreItem } from '../../content/adminContent';
import qs from './QuizTab.module.css';
import {
  styles, useLoader, useNotice, useDebounced, TabHeader, SectionCard, Pill, Ico, Kpi,
  ConfirmDialog, Toast, ErrorLine, Empty, PageLoader, Pagination, fmtDate, errMsg,
} from './shared';

const KIND = 'hisn';
const LANGS = ['ar', 'en', 'tr', 'fr', 'ur', 'id'];
const LANG_LABEL = { ar: 'العربية', en: 'English', tr: 'Türkçe', fr: 'Français', ur: 'اردو', id: 'Indonesia' };
const STATUS = [
  ['all', 'الكل'], ['pending', 'بانتظار المراجعة'], ['reviewed', 'تمت المراجعة'],
  ['edited', 'معدّل'], ['added', 'مضاف'], ['deleted', 'محذوف'],
];
const PER_PAGE = 30;
const clean = c => {
  const { reviewed, _reviewed, _origin, id, n, ...rest } = c || {}; // eslint-disable-line no-unused-vars
  return { ...rest, n: Number(n) || undefined };
};
const titleAr = d => (d && d.title && (typeof d.title === 'string' ? d.title : d.title.ar)) || '';

export default function AdhkarTab() {
  const bundled = useLoader(() => loadHisn(), []);
  const remote = useLoader(() => listAdmin(KIND), []);
  const [notice, showNotice, hideNotice] = useNotice();
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim(), 200);
  const [group, setGroup] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null); // { id, isNew }

  useEffect(() => { setPage(1); }, [q, group, status]);

  const groupOf = useMemo(() => {
    const m = new Map();
    for (const g of (bundled.data && bundled.data.groups) || []) for (const n of g.chapters) m.set(String(n), g.id);
    return m;
  }, [bundled.data]);

  const entries = useMemo(() => {
    const rows = new Map();
    for (const r of (remote.data && remote.data.items) || []) if (r && r.id != null) rows.set(String(r.id), r);
    const out = [];
    const seen = new Set();
    for (const b of (bundled.data && bundled.data.chapters) || []) {
      const id = String(b.n);
      const row = rows.get(id);
      seen.add(id);
      out.push({ id, orig: b, row, data: row && row.data ? { ...b, ...row.data } : b });
    }
    for (const [id, row] of rows) {
      if (seen.has(id) || !row.data) continue;
      out.push({ id, orig: null, row, data: row.data });
    }
    return out.map(e => ({
      ...e,
      group: groupOf.get(e.id) || 'added',
      deleted: !!(e.row && e.row.deleted),
      reviewed: !!(e.row && e.row.reviewed && !e.row.deleted),
      edited: !!(e.orig && e.row && e.row.data && !e.row.deleted),
      added: !e.orig,
    }));
  }, [bundled.data, remote.data, groupOf]);

  const counts = useMemo(() => {
    const live = entries.filter(e => !e.deleted);
    return {
      total: live.length,
      adhkar: live.reduce((a, e) => a + ((e.data.items || []).length), 0),
      reviewed: live.filter(e => e.reviewed).length,
      edited: entries.filter(e => e.edited).length,
      added: entries.filter(e => e.added && !e.deleted).length,
      deleted: entries.filter(e => e.deleted).length,
    };
  }, [entries]);

  const shown = useMemo(() => {
    const needle = normalizeArabic(q).toLowerCase();
    return entries.filter(e => {
      if (group && e.group !== group) return false;
      if (status === 'pending' && (e.reviewed || e.deleted)) return false;
      if (status === 'reviewed' && !e.reviewed) return false;
      if (status === 'edited' && !e.edited) return false;
      if (status === 'added' && !(e.added && !e.deleted)) return false;
      if (status === 'deleted' && !e.deleted) return false;
      if (!needle) return true;
      const d = e.data;
      const hay = [e.id, ...Object.values(typeof d.title === 'object' ? d.title : { ar: d.title }),
        ...(d.items || []).flatMap(x => [x.ar, x.source])].filter(Boolean).join(' ');
      return normalizeArabic(hay).toLowerCase().includes(needle);
    });
  }, [entries, q, group, status]);

  const pageItems = shown.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const loading = (bundled.loading && !bundled.data) || (remote.loading && !remote.data && !remote.error);
  const current = editing && (editing.isNew ? editing : entries.find(e => e.id === editing.id));
  const nextId = () => String(Math.max(200, ...entries.map(e => Number(e.id) || 0)) + 1);

  async function act(fn, ok) {
    try { await fn(); showNotice('ok', ok); await remote.reload({ silent: true }); return true; }
    catch (e) { showNotice('err', errMsg(e)); return false; }
  }

  return (
    <div className={styles.tabContent}>
      <TabHeader icon="book" title="الأذكار (حصن المسلم)"
        sub="كتاب «حصن المسلم» كاملاً كما يظهر في صفحة الأذكار: راجع كل باب، صحّح النص أو العدد أو المصدر، أضف أبواباً أو احذف. التعديلات تظهر في الموقع والتطبيق فورًا." />

      <div className={styles.helper}>
        <Ico name="info" />
        <span>النصوص الدينية لازم يراجعها شيخ أو متخصص قبل اعتمادها. افتح كل باب وتأكد من نص كل ذكر وعدد مرّاته ومصدره، ثم اضغط «تمت المراجعة ✓». أي تعديل بعد المراجعة يرجّع الباب إلى «بانتظار المراجعة».</span>
      </div>

      {remote.error && <ErrorLine message={`تعذّر تحميل التعديلات من الخادم (${remote.error}). تظهر النسخة الأصلية فقط، ولن يُحفظ أي تعديل حتى يعمل الاتصال.`} onRetry={() => remote.reload()} />}
      {bundled.error && <ErrorLine message={bundled.error} onRetry={() => bundled.reload()} />}
      {loading && <PageLoader label="جارٍ تحميل الأذكار..." />}

      {!loading && !current && (
        <>
          <div className={styles.kpiGrid}>
            <Kpi icon="list" label="أبواب حصن المسلم" value={counts.total} sub={`${counts.adhkar} ذكرًا · ${counts.added} مضاف · ${counts.edited} معدّل · ${counts.deleted} محذوف`} />
            <Kpi icon="check" label="تمت المراجعة" value={`${counts.reviewed} / ${counts.total}`}
              sub={counts.total ? `${Math.round((100 * counts.reviewed) / counts.total)}٪ من الأبواب` : undefined}
              onClick={() => setStatus('reviewed')} />
            <Kpi icon="timer" label="بانتظار المراجعة" value={counts.total - counts.reviewed} tone="warn" onClick={() => setStatus('pending')} />
          </div>

          <SectionCard icon="list" title="الأبواب"
            action={<button type="button" className="nq-btn gold sm" onClick={() => setEditing({ isNew: true, id: nextId() })}><Icon name="plus" />إضافة باب</button>}>
            <div className={styles.toolbar}>
              <label className={`nq-input ${styles.searchBox}`}>
                <Icon name="search" />
                <input type="search" aria-label="بحث في الأذكار" placeholder="بحث في عنوان الباب أو نص الذكر أو المصدر..."
                  value={search} onChange={e => setSearch(e.target.value)} />
              </label>
              <select className={`${styles.input} ${styles.select} ${qs.sel}`} value={group} onChange={e => setGroup(e.target.value)} aria-label="القسم">
                <option value="">كل الأقسام</option>
                {Object.entries(HISN_GROUPS).map(([k, g]) => <option key={k} value={k}>{g.name}</option>)}
              </select>
            </div>
            <div className={`nq-seg ${styles.seg}`} role="group" aria-label="حالة المراجعة">
              {STATUS.map(([k, l]) => <button key={k} type="button" aria-pressed={status === k} onClick={() => setStatus(k)}>{l}</button>)}
            </div>
            <p className={styles.resultCount}><b className="nq-num">{shown.length}</b> باب</p>
            {shown.length === 0 ? <Empty icon="search" text="لا توجد أبواب بهذه التصفية" /> : (
              <ul className={qs.list}>
                {pageItems.map(e => (
                  <li key={e.id}>
                    <button type="button" className={`${qs.item} ${e.deleted ? qs.itemGone : ''}`} onClick={() => setEditing({ id: e.id })}>
                      <span className={qs.itemTop}>
                        <bdi className={styles.ltrInline}>{e.id}</bdi>
                        <Pill tone="gold">{(HISN_GROUPS[e.group] || HISN_GROUPS.added).name}</Pill>
                        <Pill tone="muted">{(e.data.items || []).length} ذكر</Pill>
                        {e.deleted ? <Pill tone="danger" icon="trash">محذوف</Pill>
                          : e.reviewed ? <Pill tone="ok" icon="check">تمت المراجعة</Pill>
                            : <Pill tone="warn" icon="timer">بانتظار المراجعة</Pill>}
                        {e.edited && <Pill tone="info" icon="pen">معدّل</Pill>}
                        {e.added && <Pill tone="info" icon="plus">مضاف</Pill>}
                      </span>
                      <span className={qs.itemQ}>{titleAr(e.data)}</span>
                      <span className={qs.itemA} lang="ar">{String(((e.data.items || [])[0] || {}).ar || '').slice(0, 140)}…</span>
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
          key={current.id} entry={current.isNew ? null : current} newId={current.isNew ? current.id : null}
          onBack={() => setEditing(null)}
          onSave={(id, data, reviewed) => act(() => saveItem(KIND, id, data, reviewed),
            reviewed ? 'تم الحفظ وتسجيل المراجعة' : 'تم حفظ الباب').then(ok => { if (ok) setEditing({ id }); return ok; })}
          onDelete={id => act(() => deleteItem(KIND, id), 'تم حذف الباب من الموقع')}
          onRestore={id => act(() => restoreItem(KIND, id), 'تم استرجاع النسخة الأصلية').then(ok => { if (ok && current.added) setEditing(null); return ok; })}
        />
      )}
      <Toast notice={notice} onClose={hideNotice} />
    </div>
  );
}

function Editor({ entry, newId, onBack, onSave, onDelete, onRestore }) {
  const isNew = !entry;
  const id = entry ? entry.id : newId;
  const start = () => {
    const d = entry ? clean(entry.data) : { title: { ar: '' }, items: [{ ar: '', count: 1, source: '' }] };
    const title = typeof d.title === 'object' && d.title ? { ...d.title } : { ar: d.title || '' };
    return { ...d, title, items: (d.items || []).map(x => ({ ar: x.ar || '', count: Number(x.count) || 1, source: x.source || '' })) };
  };
  const [d, setD] = useState(start);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [showErr, setShowErr] = useState(false);
  const uid = useId();
  const initial = useMemo(() => JSON.stringify(start()), []); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = JSON.stringify(d) !== initial;

  const errs = useMemo(() => {
    const e = [];
    if (!String(d.title.ar || '').trim()) e.push('عنوان الباب بالعربية مطلوب');
    if (!d.items.length) e.push('أضف ذكرًا واحدًا على الأقل');
    d.items.forEach((x, i) => {
      if (!x.ar.trim()) e.push(`نص الذكر رقم ${i + 1} فارغ`);
      if (!Number.isInteger(x.count) || x.count < 1 || x.count > 1000) e.push(`عدد مرات الذكر رقم ${i + 1} يجب أن يكون من ١ إلى ١٠٠٠`);
      if (x.source.length > 500) e.push(`مصدر الذكر رقم ${i + 1} أطول من ٥٠٠ حرف`);
    });
    return e;
  }, [d]);

  const setTitle = (l, v) => setD(x => ({ ...x, title: { ...x.title, [l]: v } }));
  const setItem = (i, patch) => setD(x => ({ ...x, items: x.items.map((it, k) => (k === i ? { ...it, ...patch } : it)) }));
  const addItem = () => setD(x => ({ ...x, items: [...x.items, { ar: '', count: 1, source: '' }] }));
  const delItem = i => setD(x => ({ ...x, items: x.items.filter((_, k) => k !== i) }));
  const move = (i, by) => setD(x => {
    const items = [...x.items]; const j = i + by;
    if (j < 0 || j >= items.length) return x;
    [items[i], items[j]] = [items[j], items[i]];
    return { ...x, items };
  });

  async function save(reviewed) {
    if (errs.length) { setShowErr(true); return; }
    setBusy(true);
    const title = Object.fromEntries(Object.entries(d.title).map(([k, v]) => [k, String(v || '').trim()]).filter(([, v]) => v));
    const items = d.items.map(x => ({ ar: x.ar.trim(), count: x.count, ...(x.source.trim() ? { source: x.source.trim() } : {}) }));
    await onSave(id, { ...d, n: Number(id) || undefined, title, items }, reviewed);
    setBusy(false);
  }

  const row = entry && entry.row;

  return (
    <div className={qs.editor}>
      <div className={qs.edHead}>
        <button type="button" className="nq-btn ghost sm" onClick={onBack}><Icon name="back" />كل الأبواب</button>
        <h2 className={qs.edTitle}>{isNew ? 'باب جديد' : <>تعديل الباب <bdi className={styles.ltrInline}>{id}</bdi></>}</h2>
        <span className={qs.edPills}>
          {entry && entry.deleted && <Pill tone="danger" icon="trash">محذوف من الموقع</Pill>}
          {entry && entry.reviewed && <Pill tone="ok" icon="check">تمت المراجعة{row.reviewed_by ? ` — ${row.reviewed_by}` : ''}{row.reviewed_at ? ` · ${fmtDate(row.reviewed_at)}` : ''}</Pill>}
          {entry && !entry.reviewed && !entry.deleted && <Pill tone="warn" icon="timer">بانتظار المراجعة</Pill>}
          {entry && entry.edited && <Pill tone="info" icon="pen">معدّل عن الأصل</Pill>}
          {entry && entry.added && <Pill tone="info" icon="plus">باب مضاف</Pill>}
        </span>
      </div>

      <SectionCard icon="pen" title="عنوان الباب" as="div">
        <div className={qs.row3}>
          {LANGS.map(l => (
            <div key={l} className={styles.field}>
              <label className={styles.fieldLabel} htmlFor={`${uid}-t-${l}`}>{LANG_LABEL[l]}{l === 'ar' ? '' : ' '}{l !== 'ar' && <span className={styles.fieldHint}>(اختياري)</span>}</label>
              <input id={`${uid}-t-${l}`} className={styles.input} lang={l} dir={l === 'ar' || l === 'ur' ? 'rtl' : 'ltr'}
                value={d.title[l] || ''} onChange={e => setTitle(l, e.target.value)} />
            </div>
          ))}
        </div>
        <p className={styles.note}>إن لم يُكتب العنوان بلغة ما يظهر بالعربية لقرّاء تلك اللغة.</p>
      </SectionCard>

      <SectionCard icon="list" title={`الأذكار (${d.items.length})`} as="div">
        {d.items.map((x, i) => (
          <fieldset key={i} className={qs.fs}>
            <legend className={styles.fieldLabel}>الذكر رقم {i + 1}</legend>
            <textarea className={styles.input} rows={Math.min(10, Math.max(3, Math.ceil(x.ar.length / 90)))} lang="ar" dir="rtl"
              aria-label={`نص الذكر رقم ${i + 1}`} value={x.ar} onChange={e => setItem(i, { ar: e.target.value })} />
            <div className={qs.row3}>
              <div className={styles.field}>
                <label className={styles.fieldLabel} htmlFor={`${uid}-c-${i}`}>عدد المرات</label>
                <input id={`${uid}-c-${i}`} className={styles.input} type="number" min={1} max={1000} value={x.count}
                  onChange={e => setItem(i, { count: Math.trunc(Number(e.target.value)) || 0 })} />
              </div>
              <div className={styles.field} style={{ gridColumn: 'span 2' }}>
                <label className={styles.fieldLabel} htmlFor={`${uid}-s-${i}`}>المصدر والتخريج <span className={styles.fieldHint}>(اختياري)</span></label>
                <input id={`${uid}-s-${i}`} className={styles.input} lang="ar" dir="rtl" value={x.source}
                  placeholder="مثال: رواه البخاري (٦٣٠٦)" onChange={e => setItem(i, { source: e.target.value })} />
              </div>
            </div>
            <div className={qs.acts}>
              <button type="button" className="nq-ibtn" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`نقل الذكر ${i + 1} لأعلى`} title="لأعلى"><Icon name="chev" className={qs.up} /></button>
              <button type="button" className="nq-ibtn" onClick={() => move(i, 1)} disabled={i === d.items.length - 1} aria-label={`نقل الذكر ${i + 1} لأسفل`} title="لأسفل"><Icon name="chev" /></button>
              <button type="button" className={`nq-ibtn ${styles.ibtnDanger}`} onClick={() => delItem(i)} disabled={d.items.length <= 1}
                aria-label={`حذف الذكر ${i + 1}`} title="حذف الذكر"><Ico name="trash" /></button>
            </div>
          </fieldset>
        ))}
        <button type="button" className="nq-btn ghost sm" onClick={addItem}><Icon name="plus" />إضافة ذكر</button>

        {errs.length > 0 && (showErr || !isNew) && (
          <div className={qs.errs} role="alert">
            <b><Ico name="alert" /> يجب تصحيح ما يلي قبل الحفظ ({errs.length})</b>
            <ul>{errs.slice(0, 12).map((e, i) => <li key={i}>{e}</li>)}</ul>
          </div>
        )}

        <div className={qs.acts}>
          <button type="button" className="nq-btn gold" disabled={busy || (!dirty && !isNew)} onClick={() => save(false)}>
            <Icon name="check" />{isNew ? 'إضافة الباب' : 'حفظ التعديلات'}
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
              title: entry.added ? 'إزالة الباب المضاف' : 'استرجاع الأصل',
              message: entry.added ? 'سيُزال هذا الباب المضاف نهائيًا من الموقع.' : 'تُلغى كل التعديلات على هذا الباب ويعود كما هو في نسخة الموقع الأصلية (ويرجع لقائمة «بانتظار المراجعة»).',
              confirmLabel: entry.added ? 'إزالة' : 'استرجاع الأصل', danger: !!entry.added, icon: 'repeat',
              onConfirm: () => onRestore(entry.id),
            })}><Icon name="repeat" />{entry.added ? 'إزالة نهائيًا' : 'استرجاع الأصل'}</button>
          )}
          {entry && !entry.deleted && (
            <button type="button" className={`nq-btn ${styles.btnOutlineDanger}`} disabled={busy} onClick={() => setConfirm({
              title: 'حذف الباب', danger: true, icon: 'trash', confirmLabel: 'حذف',
              message: 'سيختفي الباب من صفحة الأذكار في الموقع والتطبيق. يمكنك استرجاعه لاحقًا من تصفية «محذوف».',
              onConfirm: () => onDelete(entry.id),
            })}><Ico name="trash" />حذف</button>
          )}
        </div>
        {row && (row.updated_at || row.updated_by) && (
          <p className={styles.note}>آخر تعديل على الخادم: {row.updated_by || '—'} · {fmtDate(row.updated_at)}</p>
        )}
      </SectionCard>
      {confirm && <ConfirmDialog {...confirm} onClose={() => setConfirm(null)} />}
    </div>
  );
}
