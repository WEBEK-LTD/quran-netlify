// حِكم ومعلومات: the cards of /wisdom (ayat, hadith, lessons, facts) for the sheikh to review and edit.
// The list ships with the site (src/data/wisdom.json); the server keeps one row per edited, added or
// deleted card (/admin/content/wisdom) and the site and app merge them over it. The Quran text of a
// bundled card is shown here but never edited: it comes from the verified Mushaf text.
import { useId, useMemo, useState } from 'react';
import { Icon } from '../../components/ornaments/Ornaments';
import { WISDOM, WISDOM_KINDS, refLabel } from '../../content/wisdom';
import { listAdmin, saveItem, deleteItem, restoreItem } from '../../content/adminContent';
import qs from './QuizTab.module.css';
import {
  styles, useLoader, useNotice, TabHeader, SectionCard, Pill, Ico, Kpi,
  ConfirmDialog, Toast, ErrorLine, Empty, PageLoader, fmtDate, errMsg,
} from './shared';

const KIND = 'wisdom';
const LANGS = ['ar', 'en', 'tr', 'fr', 'ur', 'id'];
const LANG_LABEL = { ar: 'العربية', en: 'English', tr: 'Türkçe', fr: 'Français', ur: 'اردو', id: 'Indonesia' };
const ONE = Object.fromEntries(WISDOM_KINDS.map(k => [k.id, k.one]));
const STATUS = [['all', 'الكل'], ['pending', 'بانتظار المراجعة'], ['reviewed', 'تمت المراجعة'], ['edited', 'معدّل'], ['added', 'مضاف'], ['deleted', 'محذوف']];
const PAGE = 30;
// field → [label, Arabic only?, hint]
const FIELDS = {
  ayah: [['more', 'معنى الآية (ظهر البطاقة)', false]],
  hadith: [['text', 'نص الحديث', true], ['gloss', 'معنى الحديث باللغات الأخرى', false, true], ['src', 'من أخرجه (يظهر تحت النص)', false], ['more', 'الراوي والتخريج (ظهر البطاقة)', false]],
  lesson: [['text', 'العبرة', false], ['src', 'من أي قصة', false], ['more', 'القصة باختصار (ظهر البطاقة)', false]],
  fact: [['text', 'المعلومة', false], ['src', 'المصدر (يظهر تحت النص)', false], ['more', 'التفصيل أو معنى الآية (ظهر البطاقة)', false]],
};
const clean = o => { const { reviewed, _reviewed, _origin, id, ...rest } = o || {}; return rest; }; // eslint-disable-line no-unused-vars
const bare = s => String(s || '').replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u08F0-\u08FF]/g, '').replace(/[ٱأإآ]/g, 'ا');
const titleOf = d => `${d.big ? `${d.big} ` : ''}${(d.text || [])[0] || '—'}`;

export default function WisdomTab() {
  const remote = useLoader(() => listAdmin(KIND), []);
  const [notice, showNotice, hideNotice] = useNotice();
  const [status, setStatus] = useState('all');
  const [kind, setKind] = useState('');
  const [find, setFind] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [editing, setEditing] = useState(null); // { id, isNew }

  const entries = useMemo(() => {
    const rows = new Map();
    for (const r of (remote.data && remote.data.items) || []) if (r && r.id != null) rows.set(String(r.id), r);
    const bundled = new Set(WISDOM.map(b => b.id)), out = [];
    for (const [id, row] of rows) if (!bundled.has(id) && row.data) out.push({ id, orig: null, row, data: row.data });
    for (const b of WISDOM) { const row = rows.get(b.id); out.push({ id: b.id, orig: b, row, data: row && row.data ? { ...clean(b), ...row.data } : clean(b) }); }
    return out.map(e => ({
      ...e, deleted: !!(e.row && e.row.deleted), reviewed: !!(e.row && e.row.reviewed && !e.row.deleted),
      edited: !!(e.orig && e.row && e.row.data && !e.row.deleted && JSON.stringify({ ...clean(e.orig), ...e.row.data }) !== JSON.stringify(clean(e.orig))), added: !e.orig,
    }));
  }, [remote.data]);

  const live = entries.filter(e => !e.deleted), reviewed = live.filter(e => e.reviewed).length, want = bare(find.trim());
  const shown = entries.filter(e => (!kind || e.data.kind === kind)
    && (status === 'pending' ? !e.reviewed && !e.deleted : status === 'reviewed' ? e.reviewed : status === 'edited' ? e.edited : status === 'added' ? e.added && !e.deleted : status === 'deleted' ? e.deleted : true)
    && (!want || bare(`${titleOf(e.data)} ${(e.data.src || [])[0] || ''} ${e.data.ref || ''} ${refLabel(e.data.ref, 'ar')}`).includes(want)));
  const loading = remote.loading && !remote.data && !remote.error;
  const current = editing && (editing.isNew ? editing : entries.find(e => e.id === editing.id));
  const filter = fn => v => { fn(v); setLimit(PAGE); };

  async function act(fn, ok) {
    try { await fn(); showNotice('ok', ok); await remote.reload({ silent: true }); return true; }
    catch (e) { showNotice('err', errMsg(e)); return false; }
  }
  // after a review the next card waiting opens by itself
  const nextOf = id => { const i = shown.findIndex(e => e.id === id), rest = [...shown.slice(i + 1), ...shown.slice(0, Math.max(0, i))]; return rest.find(e => !e.reviewed && !e.deleted && e.id !== id); };

  return (
    <div className={styles.tabContent}>
      <TabHeader icon="heart" title="حِكم ومعلومات" sub="بطاقات صفحة «حِكم ومعلومات إسلامية» في الموقع والتطبيق: آيات وأحاديث وعِبر من قصص الأنبياء ومعلومات." />
      <div className={styles.helper}>
        <Ico name="info" />
        <span>هذه نصوص دينية: يراجعها شيخ أو متخصص. تأكد من النص ومصدره ومعناه، ثم اضغط «تمت المراجعة ✓». الآيات مأخوذة من نص المصحف المعتمد ولا تُعدَّل هنا، والترجمات القصيرة للأحاديث تحتاج مراجعة من يتقن اللغة. النص المكتوب بالعربية فقط يظهر بها لقرّاء اللغات الأخرى.</span>
      </div>

      {remote.error && <ErrorLine message={`تعذّر تحميل التعديلات من الخادم (${remote.error}). تظهر النسخة الأصلية فقط، ولن يُحفظ أي تعديل حتى يعمل الاتصال.`} onRetry={() => remote.reload()} />}
      {loading && <PageLoader label="جارٍ تحميل البطاقات..." />}

      {!loading && !current && (
        <>
          <div className={styles.kpiGrid}>
            <Kpi icon="heart" label="البطاقات" value={live.length} />
            <Kpi icon="check" label="تمت المراجعة" value={`${reviewed} / ${live.length}`} onClick={() => filter(setStatus)('reviewed')} />
            <Kpi icon="timer" label="بانتظار المراجعة" value={live.length - reviewed} tone="warn" onClick={() => filter(setStatus)('pending')} />
          </div>
          <SectionCard icon="list" title="البطاقات"
            action={<button type="button" className="nq-btn gold sm" onClick={() => setEditing({ isNew: true, id: `w-${Date.now().toString(36)}` })}><Icon name="plus" />إضافة بطاقة</button>}>
            <div className={`nq-seg ${styles.seg}`} role="group" aria-label="نوع البطاقة">
              {[['', 'كل الأنواع'], ...WISDOM_KINDS.map(k => [k.id, k.label])].map(([k, l]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => filter(setKind)(k)}>{l}</button>)}
            </div>
            <div className={`nq-seg ${styles.seg}`} role="group" aria-label="حالة المراجعة">
              {STATUS.map(([k, l]) => <button key={k} type="button" aria-pressed={status === k} onClick={() => filter(setStatus)(k)}>{l}</button>)}
            </div>
            <input className={styles.input} type="search" value={find} onChange={e => filter(setFind)(e.target.value)} placeholder="ابحث في النصوص أو باسم السورة" aria-label="بحث في البطاقات" />
            {shown.length === 0 ? <Empty icon="search" text="لا توجد بطاقات بهذه التصفية" /> : (
              <ul className={qs.list}>
                {shown.slice(0, limit).map(e => (
                  <li key={e.id}>
                    <button type="button" className={`${qs.item} ${e.deleted ? qs.itemGone : ''}`} onClick={() => setEditing({ id: e.id })}>
                      <span className={qs.itemTop}>
                        <Pill tone="gold">{ONE[e.data.kind] || '—'}</Pill>
                        {(e.data.ref || e.data.src) && <Pill tone="muted">{e.data.kind === 'ayah' || !e.data.src ? refLabel(e.data.ref, 'ar') : e.data.src[0]}</Pill>}
                        {e.deleted ? <Pill tone="danger" icon="trash">محذوف</Pill>
                          : e.reviewed ? <Pill tone="ok" icon="check">تمت المراجعة</Pill>
                            : <Pill tone="warn" icon="timer">بانتظار المراجعة</Pill>}
                        {e.edited && <Pill tone="info" icon="pen">معدّل</Pill>}
                        {e.added && <Pill tone="info" icon="plus">مضاف</Pill>}
                      </span>
                      <span className={qs.itemQ} style={e.data.kind === 'ayah' ? { fontFamily: 'var(--f-quran)', fontWeight: 400, lineHeight: 2.1 } : undefined}>{titleOf(e.data)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {limit < shown.length && <button type="button" className="nq-btn ghost" onClick={() => setLimit(limit + PAGE)}>اعرض المزيد ({shown.length - limit})</button>}
          </SectionCard>
        </>
      )}

      {!loading && current && (
        <Editor key={current.id} entry={current.isNew ? null : current} newId={current.isNew ? current.id : null}
          onBack={() => setEditing(null)}
          onSave={(id, data, rev) => { const n = rev ? nextOf(id) : null; return act(() => saveItem(KIND, id, data, rev), rev ? 'تم الحفظ وتسجيل المراجعة' : 'تم الحفظ').then(ok => { if (ok) { setEditing({ id: n ? n.id : id }); if (n) window.scrollTo({ top: 0 }); } return ok; }); }}
          onDelete={id => act(() => deleteItem(KIND, id), 'تم حذف البطاقة من الموقع والتطبيق')}
          onRestore={id => act(() => restoreItem(KIND, id), 'تم استرجاع النسخة الأصلية').then(ok => { if (ok && current.added) setEditing(null); return ok; })} />
      )}
      <Toast notice={notice} onClose={hideNotice} />
    </div>
  );
}

function Editor({ entry, newId, onBack, onSave, onDelete, onRestore }) {
  const isNew = !entry, id = entry ? entry.id : newId, uid = useId();
  const [d, setD] = useState(() => (entry ? { ...entry.data } : { kind: 'hadith', text: [''], src: LANGS.map(() => '') }));
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const initial = useMemo(() => JSON.stringify(d), []); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = JSON.stringify(d) !== initial;
  const set = patch => setD(x => ({ ...x, ...patch }));
  const setText = (f, i, v) => setD(x => ({ ...x, [f]: LANGS.map((_, k) => (k === i ? v : ((x[f] || [])[k] || ''))) }));

  const errs = [];
  const arabic = ((d.text || [])[0] || '').trim();
  if (!arabic) errs.push('النص العربي مطلوب');
  if (d.kind === 'ayah' && !/^\d{1,3}:\d{1,3}(-\d{1,3})?$/.test(d.ref || '')) errs.push('اكتب موضع الآية هكذا: 94:5 أو 94:5-6');
  if (d.kind === 'hadith' && !((d.src || [])[0] || '').trim()) errs.push('اكتب من أخرج الحديث');
  if (isNew && d.kind === 'fact' && !((d.src || [])[0] || '').trim() && !d.ref) errs.push('اكتب مصدر المعلومة');

  async function save(rev) {
    if (errs.length) return;
    setBusy(true);
    const out = { ...d };
    for (const f of ['text', 'gloss', 'src', 'more']) {
      if (!Array.isArray(out[f])) continue;
      let arr = out[f].map(s => String(s || '').trim());
      if (!arr.some(Boolean)) { delete out[f]; continue; }
      if (arr.slice(1).every(t => !t)) arr = arr.slice(0, 1);
      out[f] = arr;
    }
    if (!out.ref) delete out.ref;
    if (!out.big) delete out.big;
    await onSave(id, out, rev);
    setBusy(false);
  }

  const row = entry && entry.row;
  return (
    <div className={qs.editor}>
      <div className={qs.edHead}>
        <button type="button" className="nq-btn ghost sm" onClick={onBack}><Icon name="back" />كل البطاقات</button>
        <h2 className={qs.edTitle}>{isNew ? 'بطاقة جديدة' : `${ONE[d.kind]}${d.ref ? ` · ${refLabel(d.ref, 'ar')}` : ''}`}</h2>
        <span className={qs.edPills}>
          {entry && entry.deleted && <Pill tone="danger" icon="trash">محذوفة</Pill>}
          {entry && entry.reviewed && <Pill tone="ok" icon="check">تمت المراجعة{row.reviewed_by ? ` — ${row.reviewed_by}` : ''}{row.reviewed_at ? ` · ${fmtDate(row.reviewed_at)}` : ''}</Pill>}
          {entry && !entry.reviewed && !entry.deleted && <Pill tone="warn" icon="timer">بانتظار المراجعة</Pill>}
        </span>
      </div>

      {isNew && (
        <SectionCard icon="list" title="نوع البطاقة" as="div">
          <div className="nq-seg" role="group" aria-label="نوع البطاقة">
            {WISDOM_KINDS.map(k => <button key={k.id} type="button" aria-pressed={d.kind === k.id} onClick={() => set({ kind: k.id })}>{k.one}</button>)}
          </div>
        </SectionCard>
      )}

      {(d.kind === 'ayah' || d.ayah || (isNew && d.kind === 'fact')) && (
        <SectionCard icon="book" title="الآية" as="div">
          {(d.kind === 'ayah' ? !isNew && arabic : d.ayah) && <p lang="ar" dir="rtl" style={{ fontFamily: 'var(--f-quran)', lineHeight: 2.1, fontSize: '1.5rem', margin: 0 }}>{d.kind === 'ayah' ? arabic : d.ayah}</p>}
          {isNew && (
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor={`${uid}-ref`}>موضع الآية (سورة:آية)</label>
              <input id={`${uid}-ref`} className={styles.input} dir="ltr" placeholder="94:5-6" value={d.ref || ''} onChange={e => set({ ref: e.target.value.trim() })} />
            </div>
          )}
          {isNew && d.kind === 'ayah' && (
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor={`${uid}-ay`}>نص الآية منسوخًا من المصحف بالرسم العثماني</label>
              <textarea id={`${uid}-ay`} className={styles.input} rows={3} value={(d.text || [])[0] || ''} onChange={e => set({ text: [e.target.value] })} />
            </div>
          )}
        </SectionCard>
      )}

      {d.kind === 'fact' && (
        <SectionCard icon="star" title="الرقم الكبير" as="div">
          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor={`${uid}-big`}>رقم يظهر كبيرًا فوق المعلومة (اختياري)</label>
            <input id={`${uid}-big`} className={styles.input} type="number" min={1} max={9999999} value={d.big || ''} onChange={e => set({ big: e.target.value ? Math.max(1, Math.trunc(+e.target.value)) : undefined })} />
          </div>
        </SectionCard>
      )}

      {(FIELDS[d.kind] || []).map(([f, label, arOnly, noAr]) => (
        <SectionCard key={f} icon="pen" title={label} as="div">
          <div className={qs.row3}>
            {LANGS.map((l, i) => ((arOnly && i) || (noAr && !i) ? null : (
              <div key={l} className={styles.field}>
                <label className={styles.fieldLabel} htmlFor={`${uid}-${f}-${l}`}>{LANG_LABEL[l]}</label>
                <textarea id={`${uid}-${f}-${l}`} className={styles.input} rows={f === 'src' ? 1 : 4} lang={l} dir={l === 'ar' || l === 'ur' ? 'rtl' : 'ltr'} value={(d[f] || [])[i] || ''} onChange={e => setText(f, i, e.target.value)} />
              </div>
            )))}
          </div>
        </SectionCard>
      ))}

      {errs.length > 0 && <div className={qs.errs} role="alert"><b><Ico name="alert" /> يجب تصحيح ما يلي قبل الحفظ</b><ul>{errs.map(e => <li key={e}>{e}</li>)}</ul></div>}

      <div className={qs.acts}>
        <button type="button" className="nq-btn gold" disabled={busy || errs.length > 0 || (!dirty && !isNew)} onClick={() => save(false)}><Icon name="check" />{isNew ? 'إضافة البطاقة' : 'حفظ التعديلات'}</button>
        <button type="button" className={`nq-btn ${styles.btnOutlineOk}`} disabled={busy || errs.length > 0} onClick={() => save(true)}>تمت المراجعة ✓</button>
        <span className={qs.grow} />
        {entry && entry.row && (
          <button type="button" className="nq-btn ghost" disabled={busy} onClick={() => setConfirm({
            title: entry.added ? 'إزالة البطاقة المضافة' : 'استرجاع الأصل', icon: 'repeat', danger: !!entry.added,
            message: entry.added ? 'ستُزال هذه البطاقة نهائيًا.' : 'تُلغى التعديلات والمراجعة وتعود البطاقة كما في النسخة الأصلية.',
            confirmLabel: entry.added ? 'إزالة' : 'استرجاع الأصل', onConfirm: () => onRestore(entry.id),
          })}><Icon name="repeat" />{entry.added ? 'إزالة نهائيًا' : 'استرجاع الأصل'}</button>
        )}
        {entry && !entry.deleted && (
          <button type="button" className={`nq-btn ${styles.btnOutlineDanger}`} disabled={busy} onClick={() => setConfirm({
            title: 'حذف البطاقة', danger: true, icon: 'trash', confirmLabel: 'حذف',
            message: 'تختفي من صفحة الحِكم في الموقع والتطبيق. يمكنك استرجاعها من تصفية «محذوف».', onConfirm: () => onDelete(entry.id),
          })}><Ico name="trash" />حذف</button>
        )}
      </div>
      {row && (row.updated_at || row.updated_by) && <p className={styles.note}>آخر تعديل: {row.updated_by || '—'} · {fmtDate(row.updated_at)}</p>}
      {confirm && <ConfirmDialog {...confirm} onClose={() => setConfirm(null)} />}
    </div>
  );
}
