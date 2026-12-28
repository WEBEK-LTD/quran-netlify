// المناسبات: the occasions of the Islamic calendar, the greetings shown on their day (bar on the
// site and in the app + a notification) and the fasting reminders sent the evening before.
// The list ships with the site (src/data/occasions.js); the server keeps one row per edited,
// added or deleted occasion (/admin/content/occasions) and the site and app merge them over it.
// «تمت المراجعة» records who checked an occasion and when; a later edit needs a new review.
import { useId, useMemo, useState } from 'react';
import { Icon } from '../../components/ornaments/Ornaments';
import { OCCASIONS } from '../../data/occasions';
import { HIJRI_MONTHS } from '../../hijri';
import { listAdmin, saveItem, deleteItem, restoreItem } from '../../content/adminContent';
import { api } from '../../apiClient';
import qs from './QuizTab.module.css';
import {
  styles, useLoader, useNotice, TabHeader, SectionCard, Pill, Ico, Kpi,
  ConfirmDialog, Toast, ErrorLine, Empty, PageLoader, fmtDate, errMsg,
} from './shared';

const KIND = 'occasions';
const LANGS = ['ar', 'en', 'tr', 'fr', 'ur', 'id'];
const LANG_LABEL = { ar: 'العربية', en: 'English', tr: 'Türkçe', fr: 'Français', ur: 'اردو', id: 'Indonesia' };
const KINDS = { eid: 'عيد', season: 'موسم / شهر', fast: 'يوم صيام', memory: 'ذكرى', reminder: 'تذكير', recurring: 'تذكير صيام متكرر' };
const FIELDS = [
  ['name', 'الاسم في التقويم', false],
  ['note', 'نبذة ومصدرها (تظهر في التقويم)', true],
  ['title', 'عنوان التهنئة (يوم المناسبة)', false],
  ['body', 'نص التهنئة — يمكن كتابة {year} للسنة الهجرية', true],
  ['eveTitle', 'عنوان تذكير الصيام (مساء اليوم السابق)', false],
  ['eveBody', 'نص تذكير الصيام ومصدره', true],
];
const RECURRING_NAMES = { 'fast-monday': 'تذكير صيام الإثنين', 'fast-thursday': 'تذكير صيام الخميس', 'fast-white': 'تذكير الأيام البيض' };
const STATUS = [['all', 'الكل'], ['pending', 'بانتظار المراجعة'], ['reviewed', 'تمت المراجعة'], ['edited', 'معدّل'], ['added', 'مضاف'], ['deleted', 'محذوف']];
const toAr = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
const nameOf = (id, d) => RECURRING_NAMES[id] || (Array.isArray(d.name) && d.name[0]) || id;
const whenOf = d => (d.kind === 'recurring' || !d.m ? 'كل أسبوع / كل شهر' : `${toAr(d.d)} ${HIJRI_MONTHS.ar[d.m - 1]}`);
const clean = o => { const { reviewed, _reviewed, _origin, id, ...rest } = o || {}; return rest; }; // eslint-disable-line no-unused-vars

export default function OccasionsTab() {
  const remote = useLoader(() => listAdmin(KIND), []);
  const [notice, showNotice, hideNotice] = useNotice();
  const [status, setStatus] = useState('all');
  const [editing, setEditing] = useState(null); // { id, isNew }

  const entries = useMemo(() => {
    const rows = new Map();
    for (const r of (remote.data && remote.data.items) || []) if (r && r.id != null) rows.set(String(r.id), r);
    const out = [];
    for (const b of OCCASIONS) {
      const row = rows.get(b.id);
      out.push({ id: b.id, orig: b, row, data: row && row.data ? { ...clean(b), ...row.data } : clean(b) });
    }
    for (const [id, row] of rows) if (!OCCASIONS.some(b => b.id === id) && row.data) out.push({ id, orig: null, row, data: row.data });
    return out.map(e => ({
      ...e,
      deleted: !!(e.row && e.row.deleted),
      reviewed: !!(e.row && e.row.reviewed && !e.row.deleted),
      edited: !!(e.orig && e.row && e.row.data && !e.row.deleted),
      added: !e.orig,
    })).sort((a, b) => (a.data.kind === 'recurring') - (b.data.kind === 'recurring') || (a.data.m || 99) - (b.data.m || 99) || (a.data.d || 0) - (b.data.d || 0));
  }, [remote.data]);

  const live = entries.filter(e => !e.deleted);
  const reviewed = live.filter(e => e.reviewed).length;
  const shown = entries.filter(e => {
    if (status === 'pending') return !e.reviewed && !e.deleted;
    if (status === 'reviewed') return e.reviewed;
    if (status === 'edited') return e.edited;
    if (status === 'added') return e.added && !e.deleted;
    if (status === 'deleted') return e.deleted;
    return true;
  });
  const loading = remote.loading && !remote.data && !remote.error;
  const current = editing && (editing.isNew ? editing : entries.find(e => e.id === editing.id));

  async function act(fn, ok) {
    try { await fn(); showNotice('ok', ok); await remote.reload({ silent: true }); return true; }
    catch (e) { showNotice('err', errMsg(e)); return false; }
  }

  return (
    <div className={styles.tabContent}>
      <TabHeader icon="calendar" title="المناسبات والتهاني"
        sub="مناسبات التقويم الهجري، والتهنئة التي تظهر يوم المناسبة في الموقع والتطبيق وتصل إشعارًا، وتذكيرات الصيام التي تصل مساء اليوم السابق." />

      <div className={styles.helper}>
        <Ico name="info" />
        <span>هذه نصوص دينية: يراجعها شيخ أو متخصص قبل اعتمادها. تأكد من التاريخ ونص كل حديث ومصدره، ثم اضغط «تمت المراجعة ✓». النص المكتوب بلغة واحدة فقط يظهر بالعربية لقرّاء اللغات الأخرى.</span>
      </div>

      {remote.error && <ErrorLine message={`تعذّر تحميل التعديلات من الخادم (${remote.error}). تظهر النسخة الأصلية فقط، ولن يُحفظ أي تعديل حتى يعمل الاتصال.`} onRetry={() => remote.reload()} />}
      {loading && <PageLoader label="جارٍ تحميل المناسبات..." />}

      {!loading && !current && (
        <>
          <div className={styles.kpiGrid}>
            <Kpi icon="calendar" label="المناسبات والتذكيرات" value={live.length} />
            <Kpi icon="check" label="تمت المراجعة" value={`${reviewed} / ${live.length}`} onClick={() => setStatus('reviewed')} />
            <Kpi icon="timer" label="بانتظار المراجعة" value={live.length - reviewed} tone="warn" onClick={() => setStatus('pending')} />
          </div>
          <AutoPush onError={m => showNotice('err', m)} onSaved={m => showNotice('ok', m)} />
          <SectionCard icon="list" title="المناسبات"
            action={<button type="button" className="nq-btn gold sm" onClick={() => setEditing({ isNew: true, id: `occ-${Date.now().toString(36)}` })}><Icon name="plus" />إضافة مناسبة</button>}>
            <div className={`nq-seg ${styles.seg}`} role="group" aria-label="حالة المراجعة">
              {STATUS.map(([k, l]) => <button key={k} type="button" aria-pressed={status === k} onClick={() => setStatus(k)}>{l}</button>)}
            </div>
            {shown.length === 0 ? <Empty icon="search" text="لا توجد مناسبات بهذه التصفية" /> : (
              <ul className={qs.list}>
                {shown.map(e => (
                  <li key={e.id}>
                    <button type="button" className={`${qs.item} ${e.deleted ? qs.itemGone : ''}`} onClick={() => setEditing({ id: e.id })}>
                      <span className={qs.itemTop}>
                        <Pill tone="gold">{whenOf(e.data)}</Pill>
                        <Pill tone="muted">{KINDS[e.data.kind] || '—'}</Pill>
                        {e.data.greet && <Pill tone="info" icon="bell">تهنئة</Pill>}
                        {e.data.fast === 'sunnah' && <Pill tone="ok">صيام مستحب</Pill>}
                        {e.data.fast === 'forbidden' && <Pill tone="danger">لا يُصام</Pill>}
                        {e.deleted ? <Pill tone="danger" icon="trash">محذوف</Pill>
                          : e.reviewed ? <Pill tone="ok" icon="check">تمت المراجعة</Pill>
                            : <Pill tone="warn" icon="timer">بانتظار المراجعة</Pill>}
                        {e.edited && <Pill tone="info" icon="pen">معدّل</Pill>}
                        {e.added && <Pill tone="info" icon="plus">مضاف</Pill>}
                      </span>
                      <span className={qs.itemQ}>{nameOf(e.id, e.data)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </>
      )}

      {!loading && current && (
        <Editor key={current.id} entry={current.isNew ? null : current} newId={current.isNew ? current.id : null}
          onBack={() => setEditing(null)}
          onSave={(id, data, rev) => act(() => saveItem(KIND, id, data, rev), rev ? 'تم الحفظ وتسجيل المراجعة' : 'تم الحفظ').then(ok => { if (ok) setEditing({ id }); return ok; })}
          onDelete={id => act(() => deleteItem(KIND, id), 'تم حذف المناسبة من الموقع والتطبيق')}
          onRestore={id => act(() => restoreItem(KIND, id), 'تم استرجاع النسخة الأصلية').then(ok => { if (ok && current.added) setEditing(null); return ok; })} />
      )}
      <Toast notice={notice} onClose={hideNotice} />
    </div>
  );
}

function Editor({ entry, newId, onBack, onSave, onDelete, onRestore }) {
  const isNew = !entry;
  const id = entry ? entry.id : newId;
  const start = () => {
    const d = entry ? { ...entry.data } : { m: 1, d: 1, kind: 'memory', name: ['', '', '', '', '', ''], note: ['', '', '', '', '', ''] };
    for (const [f] of FIELDS) if (Array.isArray(d[f])) d[f] = LANGS.map((_, i) => d[f][i] || '');
    return d;
  };
  const [d, setD] = useState(start);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const uid = useId();
  const initial = useMemo(() => JSON.stringify(start()), []); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = JSON.stringify(d) !== initial;
  const recurring = d.kind === 'recurring';

  const errs = [];
  if (!recurring && !(Array.isArray(d.name) && d.name[0].trim())) errs.push('اسم المناسبة بالعربية مطلوب');
  if (d.greet && !(Array.isArray(d.title) && d.title[0].trim() && Array.isArray(d.body) && d.body[0].trim())) errs.push('التهنئة مفعّلة: اكتب عنوانها ونصها بالعربية');
  if (recurring && !(Array.isArray(d.eveTitle) && d.eveTitle[0].trim())) errs.push('عنوان التذكير بالعربية مطلوب');

  const set = patch => setD(x => ({ ...x, ...patch }));
  const setText = (f, i, v) => setD(x => ({ ...x, [f]: LANGS.map((_, k) => (k === i ? v : ((x[f] || [])[k] || ''))) }));
  const hasField = f => Array.isArray(d[f]) || (f === 'title' || f === 'body' ? d.greet : false);

  async function save(rev) {
    if (errs.length) return;
    setBusy(true);
    const out = { ...d };
    for (const [f] of FIELDS) {
      if (!Array.isArray(out[f])) continue;
      const arr = out[f].map(s => String(s || '').trim());
      if (!arr.some(Boolean)) delete out[f]; else out[f] = arr;
    }
    if (recurring) { delete out.m; delete out.d; delete out.len; delete out.greet; delete out.greetDays; }
    await onSave(id, out, rev);
    setBusy(false);
  }

  const row = entry && entry.row;
  return (
    <div className={qs.editor}>
      <div className={qs.edHead}>
        <button type="button" className="nq-btn ghost sm" onClick={onBack}><Icon name="back" />كل المناسبات</button>
        <h2 className={qs.edTitle}>{isNew ? 'مناسبة جديدة' : nameOf(id, d)}</h2>
        <span className={qs.edPills}>
          {entry && entry.deleted && <Pill tone="danger" icon="trash">محذوفة</Pill>}
          {entry && entry.reviewed && <Pill tone="ok" icon="check">تمت المراجعة{row.reviewed_by ? ` — ${row.reviewed_by}` : ''}{row.reviewed_at ? ` · ${fmtDate(row.reviewed_at)}` : ''}</Pill>}
          {entry && !entry.reviewed && !entry.deleted && <Pill tone="warn" icon="timer">بانتظار المراجعة</Pill>}
        </span>
      </div>

      {!recurring && (
        <SectionCard icon="calendar" title="التاريخ والنوع" as="div">
          <div className={qs.row3}>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor={`${uid}-m`}>الشهر الهجري</label>
              <select id={`${uid}-m`} className={`${styles.input} ${styles.select}`} value={d.m} onChange={e => set({ m: +e.target.value })}>
                {HIJRI_MONTHS.ar.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}
              </select>
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor={`${uid}-d`}>اليوم</label>
              <input id={`${uid}-d`} className={styles.input} type="number" min={1} max={30} value={d.d} onChange={e => set({ d: Math.min(30, Math.max(1, Math.trunc(+e.target.value) || 1)) })} />
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor={`${uid}-len`}>المدة في التقويم (أيام)</label>
              <input id={`${uid}-len`} className={styles.input} type="number" min={1} max={30} disabled={d.len === 'month'}
                value={d.len === 'month' ? '' : (d.len || 1)} onChange={e => set({ len: Math.min(30, Math.max(1, Math.trunc(+e.target.value) || 1)) })} />
              <label className={styles.fieldHint}><input type="checkbox" checked={d.len === 'month'} onChange={e => set({ len: e.target.checked ? 'month' : 1 })} /> حتى آخر الشهر</label>
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor={`${uid}-k`}>النوع</label>
              <select id={`${uid}-k`} className={`${styles.input} ${styles.select}`} value={d.kind || 'memory'} onChange={e => set({ kind: e.target.value })}>
                {Object.entries(KINDS).filter(([k]) => k !== 'recurring').map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor={`${uid}-f`}>الصيام في هذا اليوم</label>
              <select id={`${uid}-f`} className={`${styles.input} ${styles.select}`} value={d.fast || ''} onChange={e => set({ fast: e.target.value || null })}>
                <option value="">— لا شيء —</option><option value="sunnah">صيام مستحب</option><option value="forbidden">لا يجوز صيامه</option>
              </select>
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor={`${uid}-g`}>التهنئة</label>
              <label className={styles.fieldHint}><input id={`${uid}-g`} type="checkbox" checked={!!d.greet} onChange={e => set({ greet: e.target.checked, title: d.title || LANGS.map(() => ''), body: d.body || LANGS.map(() => '') })} /> تظهر يوم المناسبة وتصل إشعارًا</label>
              {d.greet && <input className={styles.input} type="number" min={1} max={10} aria-label="عدد أيام ظهور التهنئة" value={d.greetDays || 1}
                onChange={e => set({ greetDays: Math.min(10, Math.max(1, Math.trunc(+e.target.value) || 1)) })} />}
            </div>
          </div>
        </SectionCard>
      )}

      {FIELDS.filter(([f]) => hasField(f)).map(([f, label, long]) => (
        <SectionCard key={f} icon="pen" title={label} as="div">
          <div className={qs.row3}>
            {LANGS.map((l, i) => (
              <div key={l} className={styles.field}>
                <label className={styles.fieldLabel} htmlFor={`${uid}-${f}-${l}`}>{LANG_LABEL[l]}</label>
                {long
                  ? <textarea id={`${uid}-${f}-${l}`} className={styles.input} rows={3} lang={l} dir={l === 'ar' || l === 'ur' ? 'rtl' : 'ltr'} value={(d[f] || [])[i] || ''} onChange={e => setText(f, i, e.target.value)} />
                  : <input id={`${uid}-${f}-${l}`} className={styles.input} lang={l} dir={l === 'ar' || l === 'ur' ? 'rtl' : 'ltr'} value={(d[f] || [])[i] || ''} onChange={e => setText(f, i, e.target.value)} />}
              </div>
            ))}
          </div>
        </SectionCard>
      ))}

      {!recurring && !Array.isArray(d.eveTitle) && d.fast === 'sunnah' && (
        <button type="button" className="nq-btn ghost sm" onClick={() => set({ eveTitle: LANGS.map(() => ''), eveBody: LANGS.map(() => '') })}>
          <Icon name="plus" />إضافة تذكير صيام في مساء اليوم السابق
        </button>
      )}

      {errs.length > 0 && <div className={qs.errs} role="alert"><b><Ico name="alert" /> يجب تصحيح ما يلي قبل الحفظ</b><ul>{errs.map(e => <li key={e}>{e}</li>)}</ul></div>}

      <div className={qs.acts}>
        <button type="button" className="nq-btn gold" disabled={busy || errs.length > 0 || (!dirty && !isNew)} onClick={() => save(false)}><Icon name="check" />{isNew ? 'إضافة المناسبة' : 'حفظ التعديلات'}</button>
        <button type="button" className={`nq-btn ${styles.btnOutlineOk}`} disabled={busy || errs.length > 0} onClick={() => save(true)}>تمت المراجعة ✓</button>
        <span className={qs.grow} />
        {entry && (entry.edited || entry.deleted || entry.added) && entry.row && (
          <button type="button" className="nq-btn ghost" disabled={busy} onClick={() => setConfirm({
            title: entry.added ? 'إزالة المناسبة المضافة' : 'استرجاع الأصل', icon: 'repeat', danger: !!entry.added,
            message: entry.added ? 'ستُزال هذه المناسبة نهائيًا.' : 'تُلغى كل التعديلات وتعود المناسبة كما في النسخة الأصلية.',
            confirmLabel: entry.added ? 'إزالة' : 'استرجاع الأصل', onConfirm: () => onRestore(entry.id),
          })}><Icon name="repeat" />{entry.added ? 'إزالة نهائيًا' : 'استرجاع الأصل'}</button>
        )}
        {entry && !entry.deleted && (
          <button type="button" className={`nq-btn ${styles.btnOutlineDanger}`} disabled={busy} onClick={() => setConfirm({
            title: 'حذف المناسبة', danger: true, icon: 'trash', confirmLabel: 'حذف',
            message: 'تختفي من التقويم وتتوقف تهنئتها وتذكيرها في الموقع والتطبيق. يمكنك استرجاعها من تصفية «محذوف».',
            onConfirm: () => onDelete(entry.id),
          })}><Ico name="trash" />حذف</button>
        )}
      </div>
      {row && (row.updated_at || row.updated_by) && <p className={styles.note}>آخر تعديل: {row.updated_by || '—'} · {fmtDate(row.updated_at)}</p>}
      {confirm && <ConfirmDialog {...confirm} onClose={() => setConfirm(null)} />}
    </div>
  );
}

// ── the automatic greeting sent by the server on the morning of an occasion (api/app/Core/OccasionPush.php) ──
const NAMES_AR = { 'hijri-new-year': 'رأس السنة الهجرية', ramadan: 'أول رمضان', 'eid-fitr': 'عيد الفطر', arafah: 'يوم عرفة', 'eid-adha': 'عيد الأضحى' };
const AR_D = '٠١٢٣٤٥٦٧٨٩';
const arNum = n => String(n).replace(/\d/g, d => AR_D[d]);
const dayLabel = iso => { try { return new Date(`${iso}T12:00:00Z`).toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); } catch { return iso; } };
function AutoPush({ onError, onSaved }) {
  const st = useLoader(() => api.get('/admin/occasion-push'), []);
  const [busy, setBusy] = useState(false);
  const d = st.data;
  async function save(patch, msg) {
    setBusy(true);
    try { await api.put('/admin/occasion-push', patch); onSaved(msg); await st.reload({ silent: true }); }
    catch (e) { onError(errMsg(e)); } finally { setBusy(false); }
  }
  if (st.error) return <ErrorLine message={`تعذّر تحميل إعداد التهنئة التلقائية (${st.error}). ارفع ملفات الخادم الجديدة أولًا.`} onRetry={() => st.reload()} />;
  if (!d) return null;
  const cfg = d.config;
  return (
    <SectionCard icon="bell" title="التهنئة التلقائية على الهواتف"
      action={<button type="button" role="switch" aria-checked={cfg.on} className={`nq-btn ${cfg.on ? 'gold' : 'ghost'} sm`} disabled={busy}
        onClick={() => save({ on: !cfg.on }, cfg.on ? 'أُوقفت التهنئة التلقائية' : 'شُغّلت التهنئة التلقائية')}>{cfg.on ? 'مفعّلة' : 'متوقفة'}</button>}>
      <p className={qs.apMuted} style={{ marginTop: 0 }}>
        صباح أول رمضان والعيدين ويوم عرفة ورأس السنة الهجرية يُرسل إشعار التهنئة (بنصّ المناسبة المعتمد هنا وبلغة كل جهاز) إلى الهواتف
        المسجّلة على نسخ التطبيق الأقدم من {d.local_since} — النسخ الأحدث ترسل التهنئة من الهاتف نفسه في الوقت الذي يختاره صاحبه.
        الهواتف التي يصلها الآن: <b>{arNum(d.reach)}</b>.
      </p>
      <label className={qs.apMuted} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        وقت الإرسال (بتوقيت مكة):
        <select value={cfg.hour} disabled={busy} onChange={e => save({ hour: +e.target.value }, 'حُفظ وقت الإرسال')}>
          {Array.from({ length: 18 }, (_, i) => i + 5).map(h => <option key={h} value={h}>{arNum(h > 12 ? h - 12 : h)}:٠٠ {h < 12 ? 'ص' : 'م'}</option>)}
        </select>
      </label>
      <ul className={qs.list} style={{ marginTop: 12 }}>
        {d.upcoming.map(u => (
          <li key={u.key} className={qs.item} style={{ cursor: 'default' }}>
            <span className={qs.itemTop}>
              <Pill tone="gold">{NAMES_AR[u.id] || u.id} {arNum(u.hy)}هـ</Pill>
              {u.sent_at ? <Pill tone="ok" icon="check">أُرسلت</Pill> : u.skip ? <Pill tone="danger">لن تُرسل</Pill> : <Pill tone="info" icon="timer">ستُرسل</Pill>}
              {u.shift !== 0 && <Pill tone="warn">{u.shift > 0 ? 'مؤجّلة يومًا' : 'مقدّمة يومًا'}</Pill>}
            </span>
            <span className={qs.itemQ}>{dayLabel(u.send_day)} — {u.title}</span>
            {!u.sent_at && (
              <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                {[[-1, 'قبلها بيوم'], [0, 'في موعدها'], [1, 'بعدها بيوم']].map(([n, l]) => (
                  <button key={n} type="button" className={`nq-btn ${u.shift === n ? 'gold' : 'ghost'} sm`} disabled={busy}
                    onClick={() => { const shift = { ...cfg.shift }; if (n) shift[u.key] = n; else delete shift[u.key]; save({ shift }, 'حُفظ الموعد'); }}>{l}</button>
                ))}
                <button type="button" className="nq-btn ghost sm" disabled={busy}
                  onClick={() => { const skip = { ...cfg.skip }; if (u.skip) delete skip[u.key]; else skip[u.key] = true; save({ skip }, u.skip ? 'ستُرسل التهنئة' : 'لن تُرسل هذه التهنئة'); }}>{u.skip ? 'إرسالها' : 'عدم إرسالها'}</button>
              </span>
            )}
          </li>
        ))}
      </ul>
      <p className={qs.apMuted}>التاريخ بحسب تقويم أم القرى؛ إن أُعلن العيد أو رمضان بعد الموعد أو قبله بيوم غيّره من هنا قبل الإرسال.</p>
    </SectionCard>
  );
}

