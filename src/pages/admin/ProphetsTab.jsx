// Admin tab «قصص الأنبياء»: edit the stories (content kind 'stories') and their audio / video /
// picture links (kind 'story_media') without an app update. The bundled texts stay in the app;
// a server row overrides an item, «حذف» hides it, «استرجاع الأصل» drops the row (bundled version
// returns). Every save of a text clears its review; «تمت المراجعة ✓» records who reviewed it.
import { useEffect, useMemo, useState, useId } from 'react';
import { Icon } from '../../components/ornaments/Ornaments';
import STORIES from '../../data/prophets/stories';
import { BUNDLED_MEDIA, NARRATORS } from '../../data/prophets/media';
import { SURAHS_META } from '../../data';
import { listAdmin, saveItem, deleteItem, restoreItem } from '../../content/adminContent';
import {
  styles, useLoader, useNotice, TabHeader, SectionCard, Pill, Toast, ErrorBox, PageLoader,
  ConfirmDialog, Modal, FormError, Empty, errMsg, fmtDate,
} from './shared';
import s from './ProphetsTab.module.css';

const LANGS = [
  { id: 'ar', label: 'العربية' }, { id: 'en', label: 'English' }, { id: 'tr', label: 'Türkçe' },
  { id: 'fr', label: 'Français' }, { id: 'ur', label: 'اردو' }, { id: 'id', label: 'Indonesia' },
];
const BODY_LANGS = ['ar', 'en'];
const FILTERS = [
  { id: 'all', label: 'الكل' },
  { id: 'pending', label: 'بانتظار المراجعة' },
  { id: 'reviewed', label: 'تمت المراجعة' },
  { id: 'edited', label: 'معدّل' },
  { id: 'added', label: 'مضاف' },
  { id: 'deleted', label: 'محذوف' },
];
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const clone = (v) => JSON.parse(JSON.stringify(v == null ? null : v));
const strip = (o) => { const out = { ...o }; Object.keys(out).forEach((k) => { if (k.startsWith('_') || k === 'media' || k === 'reviewed') delete out[k]; }); return out; };
const tx = (v, l) => (v && typeof v === 'object' ? v[l] || '' : l === 'ar' ? v || '' : '');
const setTx = (v, l, val) => ({ ...(v && typeof v === 'object' ? v : { ar: v || '' }), [l]: val });
const who = (u) => (u && (u.name || u.email)) || '';
const youtubeId = (v) => {
  const m = String(v || '').trim().match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([A-Za-z0-9_-]{11})/) || String(v || '').trim().match(/^([A-Za-z0-9_-]{11})$/);
  return m ? m[1] : String(v || '').trim();
};

// ── one row of the merged list ─────────────────────────────────────────────────
function buildRows(storyRows, mediaRows) {
  const sRow = new Map((storyRows || []).map((r) => [String(r.id), r]));
  const mRow = new Map((mediaRows || []).map((r) => [String(r.id), r]));
  const bMedia = new Map(BUNDLED_MEDIA.map((m) => [m.id, m]));
  const out = [];
  const seen = new Set();
  const push = (id, bundled, row) => {
    const mrow = mRow.get(id);
    const data = row && !row.deleted ? { ...(bundled || {}), ...(row.data || {}), id } : bundled ? { ...bundled } : { id };
    const media = mrow && !mrow.deleted ? { ...(bMedia.get(id) || {}), ...(mrow.data || {}), id } : clone(bMedia.get(id) || { id, audio: {}, videos: [], image: null });
    out.push({
      id, data: strip(data), media: strip(media), row, mrow,
      origin: row ? (row.deleted ? 'deleted' : bundled ? 'edited' : 'added') : 'bundled',
      reviewed: !!(row && !row.deleted && row.reviewed),
    });
  };
  for (const b of STORIES) { seen.add(b.id); push(b.id, b, sRow.get(b.id)); }
  for (const r of storyRows || []) if (!seen.has(String(r.id))) { seen.add(String(r.id)); push(String(r.id), null, r); }
  return out.sort((a, b) => (Number(a.data.order) || 999) - (Number(b.data.order) || 999));
}

const ORIGIN = { bundled: ['muted', 'الأصل'], edited: ['info', 'معدّل'], added: ['gold', 'مضاف'], deleted: ['danger', 'محذوف'] };

// ── small editors ──────────────────────────────────────────────────────────────
function Field({ label, hint, children }) {
  const id = useId();
  return (
    <div className={styles.field}>
      <label className={styles.fieldLabel} htmlFor={id}>{label}{hint && <span className={styles.fieldHint}> {hint}</span>}</label>
      {children(id)}
    </div>
  );
}

function SectionsEditor({ sections, lang, onChange }) {
  const set = (i, part, val) => onChange(sections.map((x, k) => (k === i ? { ...x, [part]: setTx(x[part], lang, val) } : x)));
  const move = (i, d) => { const a = sections.slice(); const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; onChange(a); };
  return (
    <div className={s.stack}>
      {!BODY_LANGS.includes(lang) && <p className={styles.note}>نص الأقسام بالعربية والإنجليزية فقط؛ اللغات الأخرى تعرض النص الإنجليزي. اختر العربية أو English لتعديله.</p>}
      {sections.map((sec, i) => (
        <div key={i} className={s.secBox}>
          <div className={s.secHead}>
            <b className="nq-num">{i + 1}</b>
            <span className={s.grow} />
            <button type="button" className="nq-ibtn" onClick={() => move(i, -1)} disabled={i === 0} aria-label="تحريك لأعلى"><Icon name="chev" className={s.up} /></button>
            <button type="button" className="nq-ibtn" onClick={() => move(i, 1)} disabled={i === sections.length - 1} aria-label="تحريك لأسفل"><Icon name="chev" /></button>
            <button type="button" className="nq-ibtn" onClick={() => onChange(sections.filter((_, k) => k !== i))} aria-label="حذف القسم"><Icon name="x" /></button>
          </div>
          <input className={styles.input} dir={lang === 'ar' || lang === 'ur' ? 'rtl' : 'ltr'} placeholder="عنوان القسم"
            value={tx(sec.h, lang)} disabled={!BODY_LANGS.includes(lang)} onChange={(e) => set(i, 'h', e.target.value)} />
          <textarea className={styles.input} rows={6} dir={lang === 'ar' || lang === 'ur' ? 'rtl' : 'ltr'} placeholder="نص القسم (سطر فارغ = فقرة جديدة)"
            value={tx(sec.b, lang)} disabled={!BODY_LANGS.includes(lang)} onChange={(e) => set(i, 'b', e.target.value)} />
        </div>
      ))}
      <button type="button" className="nq-btn ghost sm" onClick={() => onChange([...sections, { h: { ar: '', en: '' }, b: { ar: '', en: '' } }])}><Icon name="plus" />إضافة قسم</button>
    </div>
  );
}

function RefsEditor({ refs, onChange }) {
  const set = (i, k, v) => onChange(refs.map((r, j) => (j === i ? { ...r, [k]: Number(v) || 0 } : r)));
  return (
    <div className={s.stack}>
      {refs.map((r, i) => {
        const max = (SURAHS_META[r.s - 1] || [])[2] || 286;
        const bad = !(r.s >= 1 && r.s <= 114 && r.a >= 1 && r.a <= max && (r.b || r.a) >= r.a && (r.b || r.a) <= max);
        return (
          <div key={i} className={`${s.refRow} ${bad ? s.bad : ''}`}>
            <select className={`${styles.input} ${styles.select}`} value={r.s} onChange={(e) => set(i, 's', e.target.value)} aria-label="السورة">
              {SURAHS_META.map((m, k) => <option key={k} value={k + 1}>{k + 1}. {m[0]}</option>)}
            </select>
            <input className={styles.input} type="number" min="1" max={max} value={r.a || ''} onChange={(e) => set(i, 'a', e.target.value)} aria-label="من الآية" placeholder="من" />
            <input className={styles.input} type="number" min="1" max={max} value={r.b || ''} onChange={(e) => set(i, 'b', e.target.value)} aria-label="إلى الآية" placeholder="إلى" />
            <button type="button" className="nq-ibtn" onClick={() => onChange(refs.filter((_, j) => j !== i))} aria-label="حذف المرجع"><Icon name="x" /></button>
          </div>
        );
      })}
      <button type="button" className="nq-btn ghost sm" onClick={() => onChange([...refs, { s: 1, a: 1, b: 1 }])}><Icon name="plus" />إضافة آيات</button>
    </div>
  );
}

function MediaEditor({ media, onChange }) {
  const audio = media.audio || {};
  const setEps = (n, eps) => onChange({ ...media, audio: { ...audio, [n]: eps } });
  const videos = Array.isArray(media.videos) ? media.videos : [];
  const img = media.image || null;
  return (
    <div className={s.stack}>
      {NARRATORS.map((n) => {
        const eps = Array.isArray(audio[n.id]) ? audio[n.id] : [];
        const set = (i, k, v) => setEps(n.id, eps.map((e, j) => (j === i ? { ...e, [k]: k === 'duration' ? Number(v) || 0 : v } : e)));
        return (
          <fieldset key={n.id} className={s.fset}>
            <legend>الصوت — {n.name}</legend>
            {eps.length === 0 && <p className={styles.note}>لا توجد حلقات.</p>}
            {eps.map((e, i) => (
              <div key={i} className={s.epRow}>
                <input className={styles.input} placeholder="عنوان الحلقة" value={e.title || ''} onChange={(ev) => set(i, 'title', ev.target.value)} />
                <input className={styles.input} dir="ltr" placeholder="https://… رابط ملف الصوت" value={e.url || ''} onChange={(ev) => set(i, 'url', ev.target.value.trim())} />
                <input className={styles.input} dir="ltr" placeholder="https://… صفحة المصدر" value={e.page || ''} onChange={(ev) => set(i, 'page', ev.target.value.trim())} />
                <input className={styles.input} type="number" min="0" placeholder="المدة (ثانية)" value={e.duration || ''} onChange={(ev) => set(i, 'duration', ev.target.value)} />
                <button type="button" className="nq-ibtn" onClick={() => setEps(n.id, eps.filter((_, j) => j !== i))} aria-label="حذف الحلقة"><Icon name="x" /></button>
              </div>
            ))}
            <button type="button" className="nq-btn ghost sm" onClick={() => setEps(n.id, [...eps, { title: '', url: '', page: '', duration: 0, src: '' }])}><Icon name="plus" />إضافة حلقة</button>
          </fieldset>
        );
      })}
      <fieldset className={s.fset}>
        <legend>فيديوهات يوتيوب</legend>
        {videos.map((v, i) => (
          <div key={i} className={s.vRow}>
            <input className={styles.input} dir="ltr" placeholder="رابط يوتيوب أو المعرّف" value={v.id || ''}
              onChange={(e) => onChange({ ...media, videos: videos.map((x, j) => (j === i ? { ...x, id: youtubeId(e.target.value) } : x)) })} />
            <select className={`${styles.input} ${styles.select}`} value={v.narrator || ''} onChange={(e) => onChange({ ...media, videos: videos.map((x, j) => (j === i ? { ...x, narrator: e.target.value } : x)) })}>
              <option value="">—</option>
              {NARRATORS.map((n) => <option key={n.id} value={n.id}>{n.short}</option>)}
            </select>
            <input className={styles.input} placeholder="عنوان الفيديو" value={v.title || ''} onChange={(e) => onChange({ ...media, videos: videos.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} />
            <button type="button" className="nq-ibtn" onClick={() => onChange({ ...media, videos: videos.filter((_, j) => j !== i) })} aria-label="حذف الفيديو"><Icon name="x" /></button>
          </div>
        ))}
        <button type="button" className="nq-btn ghost sm" onClick={() => onChange({ ...media, videos: [...videos, { id: '', narrator: 'awadi', title: '' }] })}><Icon name="plus" />إضافة فيديو</button>
      </fieldset>
      <fieldset className={s.fset}>
        <legend>الصورة (أماكن ومناظر فقط — بلا وجوه أو أشخاص)</legend>
        {img ? (
          <div className={s.imgGrid}>
            {[['thumb', 'رابط الصورة (upload.wikimedia.org)'], ['page', 'صفحة الملف على ويكيميديا'], ['title', 'وصف الصورة'], ['author', 'المصوّر'], ['license', 'الرخصة'], ['licenseUrl', 'رابط الرخصة']].map(([k, ph]) => (
              <input key={k} className={styles.input} dir={k === 'title' || k === 'author' ? 'auto' : 'ltr'} placeholder={ph} value={img[k] || ''}
                onChange={(e) => onChange({ ...media, image: { ...img, [k]: e.target.value } })} />
            ))}
            {img.thumb && img.thumb.startsWith('https://') && <img className={s.thumb} src={img.thumb} alt="" loading="lazy" />}
            <button type="button" className="nq-btn ghost sm" onClick={() => onChange({ ...media, image: null })}><Icon name="x" />بلا صورة</button>
          </div>
        ) : (
          <button type="button" className="nq-btn ghost sm" onClick={() => onChange({ ...media, image: { thumb: '', page: '', title: '', author: '', license: '', licenseUrl: '' } })}><Icon name="plus" />إضافة صورة</button>
        )}
      </fieldset>
    </div>
  );
}

function Preview({ data, lang }) {
  const bl = BODY_LANGS.includes(lang) ? lang : 'en';
  const lessons = (data.lessons && (data.lessons[lang] || data.lessons.en || data.lessons.ar)) || [];
  return (
    <article className={s.preview} dir={lang === 'ar' || lang === 'ur' ? 'rtl' : 'ltr'}>
      <h2>{tx(data.name, lang) || tx(data.name, 'ar')}</h2>
      <p className={s.pvEpithet}>{tx(data.epithet, lang)}</p>
      <p className={s.pvLead}>{tx(data.summary, lang)}</p>
      <p className={s.pvFacts}>{tx(data.place, lang)} · {tx(data.people, lang)}</p>
      {(data.sections || []).map((sec, i) => (
        <section key={i} dir={bl === 'ar' ? 'rtl' : 'ltr'}>
          <h3>{i + 1}. {tx(sec.h, bl)}</h3>
          {String(tx(sec.b, bl)).split(/\n+/).filter(Boolean).map((p, k) => <p key={k}>{p}</p>)}
        </section>
      ))}
      {lessons.length > 0 && (<><h3>دروس وعبر</h3><ul>{lessons.map((l, i) => <li key={i}>{l}</li>)}</ul></>)}
      <p className={s.pvRefs}>{(data.refs || []).map((r) => `${(SURAHS_META[r.s - 1] || [''])[0]} ${r.a}${r.b && r.b !== r.a ? '–' + r.b : ''}`).join(' · ')}</p>
    </article>
  );
}

// ── the tab ────────────────────────────────────────────────────────────────────
export default function ProphetsTab() {
  const stories = useLoader(() => listAdmin('stories'), []);
  const media = useLoader(() => listAdmin('story_media'), []);
  const [notice, show, hide] = useNotice();
  const [filter, setFilter] = useState('all');
  const [sel, setSel] = useState('');
  const [draft, setDraft] = useState(null);       // { id, data, media }
  const [dirty, setDirty] = useState({ text: false, media: false });
  const [lang, setLang] = useState('ar');
  const [view, setView] = useState('text');        // text | media | preview
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(null);
  const [adding, setAdding] = useState(false);
  const [newId, setNewId] = useState('');
  const [newName, setNewName] = useState('');

  const loaded = stories.data && media.data;
  const rows = useMemo(() => (loaded ? buildRows(stories.data.items, media.data.items) : []), [loaded, stories.data, media.data]);
  const counts = useMemo(() => ({
    all: rows.length,
    pending: rows.filter((r) => r.origin !== 'deleted' && !r.reviewed).length,
    reviewed: rows.filter((r) => r.reviewed).length,
    edited: rows.filter((r) => r.origin === 'edited').length,
    added: rows.filter((r) => r.origin === 'added').length,
    deleted: rows.filter((r) => r.origin === 'deleted').length,
  }), [rows]);
  const shown = rows.filter((r) => filter === 'all' || (filter === 'pending' ? r.origin !== 'deleted' && !r.reviewed
    : filter === 'reviewed' ? r.reviewed : r.origin === filter));
  const cur = rows.find((r) => r.id === sel) || null;

  const open = (r) => {
    if ((dirty.text || dirty.media) && !window.confirm('توجد تعديلات غير محفوظة. هل تريد تركها؟')) return;
    setSel(r.id); setDraft({ id: r.id, data: clone(r.data), media: clone(r.media) }); setDirty({ text: false, media: false }); setError('');
  };
  useEffect(() => { if (!sel && rows.length) { const r = rows[0]; setSel(r.id); setDraft({ id: r.id, data: clone(r.data), media: clone(r.media) }); } }, [rows, sel]);

  const reload = () => { stories.reload({ silent: true }); media.reload({ silent: true }); };
  const editText = (patch) => { setDraft((d) => ({ ...d, data: { ...d.data, ...patch } })); setDirty((x) => ({ ...x, text: true })); };
  const editMedia = (m) => { setDraft((d) => ({ ...d, media: m })); setDirty((x) => ({ ...x, media: true })); };

  const cleanMedia = (m) => {
    const out = { audio: {}, videos: [], image: null };
    for (const n of NARRATORS) out.audio[n.id] = (m.audio && m.audio[n.id] || []).filter((e) => e.url).map((e) => ({ ...e, src: e.src || (/archive\.org/.test(e.url) ? 'archive' : /islamweb\.net/.test(e.url) ? 'islamweb' : '') }));
    out.videos = (m.videos || []).filter((v) => v.id);
    out.image = m.image && m.image.thumb ? m.image : null;
    return out;
  };

  async function save(reviewed) {
    if (!draft) return;
    setBusy(true); setError('');
    try {
      if (dirty.media) await saveItem('story_media', draft.id, cleanMedia(draft.media));
      if (dirty.text || reviewed) await saveItem('stories', draft.id, draft.data, reviewed ? true : undefined);
      setDirty({ text: false, media: false });
      show('ok', reviewed ? 'تم الحفظ وتسجيل المراجعة' : 'تم الحفظ — يظهر في الموقع والتطبيق خلال دقائق');
      reload();
    } catch (e) { setError(errMsg(e)); }
    setBusy(false);
  }

  function addStory(e) {
    e.preventDefault();
    const id = newId.trim();
    if (!ID_RE.test(id)) { setError('المعرّف بالحروف الإنجليزية والأرقام فقط، مثل: luqman'); return; }
    if (rows.some((r) => r.id === id)) { setError('هذا المعرّف مستخدم من قبل'); return; }
    if (!newName.trim()) { setError('اكتب اسم النبي أو القصة'); return; }
    const order = Math.max(0, ...rows.map((r) => Number(r.data.order) || 0)) + 1;
    const data = { id, order, name: { ar: newName.trim() }, epithet: { ar: '' }, place: { ar: '' }, people: { ar: '' }, summary: { ar: '' }, sections: [{ h: { ar: '', en: '' }, b: { ar: '', en: '' } }], refs: [], lessons: { ar: [] } };
    setSel(id); setDraft({ id, data, media: { audio: {}, videos: [], image: null } }); setDirty({ text: true, media: false });
    setAdding(false); setNewId(''); setNewName(''); setError(''); setView('text');
  }

  if ((stories.loading && !stories.data) || (media.loading && !media.data)) return <div className={styles.tabContent}><PageLoader /></div>;
  if (stories.error || media.error) {
    return (
      <div className={styles.tabContent}>
        <TabHeader icon="scroll" title="قصص الأنبياء" />
        <ErrorBox message={`${stories.error || media.error} — تأكد من رفع آخر نسخة من الـ API (جدول content_items). بدونها يعرض التطبيق النصوص والروابط المضمّنة فيه.`} onRetry={reload} />
      </div>
    );
  }

  const d = draft && draft.data;
  const isNew = draft && !cur;
  const row = cur && cur.row;
  return (
    <div className={styles.tabContent}>
      <TabHeader icon="scroll" title="قصص الأنبياء" sub="عدّل النصوص وروابط الصوت والفيديو والصور. يظهر التعديل في الموقع والتطبيق خلال دقائق دون تحديث التطبيق. النصوص الدينية تحتاج مراجعة مختص قبل النشر.">
        <button type="button" className="nq-btn gold sm" onClick={() => { setAdding(true); setError(''); }}><Icon name="plus" />إضافة نبي/قصة</button>
      </TabHeader>

      <div className={`nq-seg ${styles.seg} ${s.filters}`} role="group" aria-label="تصفية">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
            {f.label} <small className="nq-num">{counts[f.id]}</small>
          </button>
        ))}
      </div>

      <div className={s.layout}>
        <SectionCard icon="list" title="القصص" className={s.listCard}>
          {shown.length === 0 && <Empty icon="scroll" text="لا شيء هنا" />}
          <ul className={s.list}>
            {shown.map((r) => (
              <li key={r.id}>
                <button type="button" className={`${s.item} ${r.id === sel ? s.itemOn : ''}`} onClick={() => open(r)} aria-current={r.id === sel ? 'true' : undefined}>
                  <span className={`${s.num} nq-num`}>{r.data.order || '—'}</span>
                  <span className={s.itemText}>
                    <b>{tx(r.data.name, 'ar') || r.id}</b>
                    <span className={s.itemMeta}>
                      <Pill tone={ORIGIN[r.origin][0]}>{ORIGIN[r.origin][1]}</Pill>
                      {r.origin !== 'deleted' && (r.reviewed ? <Pill tone="ok" icon="check">تمت المراجعة</Pill> : <Pill tone="warn">بانتظار المراجعة</Pill>)}
                      {r.mrow && !r.mrow.deleted && <Pill tone="info">روابط معدّلة</Pill>}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </SectionCard>

        {d && (
          <SectionCard icon="pen" title={`${tx(d.name, 'ar') || draft.id}${isNew ? ' (جديدة)' : ''}`} className={s.editor}
            action={<span className={s.idTag} dir="ltr">{draft.id}</span>}>
            {cur && cur.origin === 'deleted' ? (
              <div className={s.stack}>
                <p className={styles.note}>هذه القصة محذوفة ولا تظهر للزوار.</p>
                <button type="button" className="nq-btn gold sm" disabled={busy} onClick={() => setConfirm('restore')}>استرجاع الأصل</button>
              </div>
            ) : (
              <>
                <div className={s.reviewLine}>
                  {row && row.reviewed ? (
                    <span className={s.reviewed}><Icon name="check" />راجعها {who(row.reviewed_by) || 'مشرف'} — {fmtDate(row.reviewed_at)}</span>
                  ) : <span className={s.pending}>لم تُراجع بعد{cur && cur.origin === 'bundled' ? ' (النص المضمّن في التطبيق)' : ''}</span>}
                  {row && row.updated_at && <span className={s.muted}>آخر تعديل: {who(row.updated_by) || '—'} — {fmtDate(row.updated_at)}</span>}
                </div>

                <div className={s.bar}>
                  <div className={`nq-seg ${styles.seg}`} role="group" aria-label="القسم">
                    <button type="button" aria-pressed={view === 'text'} onClick={() => setView('text')}>النص</button>
                    <button type="button" aria-pressed={view === 'media'} onClick={() => setView('media')}>الصوت والفيديو والصورة</button>
                    <button type="button" aria-pressed={view === 'preview'} onClick={() => setView('preview')}>معاينة</button>
                  </div>
                  {view !== 'media' && (
                    <select className={`${styles.input} ${styles.select} ${s.langSel}`} value={lang} onChange={(e) => setLang(e.target.value)} aria-label="اللغة">
                      {LANGS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                    </select>
                  )}
                </div>

                {view === 'text' && (
                  <div className={s.stack}>
                    <div className={s.grid2}>
                      {[['name', 'الاسم'], ['epithet', 'اللقب'], ['place', 'المكان'], ['people', 'القوم']].map(([k, label]) => (
                        <Field key={k} label={label}>{(id) => (
                          <input id={id} className={styles.input} dir={lang === 'ar' || lang === 'ur' ? 'rtl' : 'ltr'} value={tx(d[k], lang)} onChange={(e) => editText({ [k]: setTx(d[k], lang, e.target.value) })} />
                        )}</Field>
                      ))}
                      <Field label="الترتيب" hint="(الزمني في القائمة)">{(id) => (
                        <input id={id} className={styles.input} type="number" min="1" value={d.order || ''} onChange={(e) => editText({ order: Number(e.target.value) || 0 })} />
                      )}</Field>
                    </div>
                    <Field label="الملخص">{(id) => (
                      <textarea id={id} className={styles.input} rows={3} dir={lang === 'ar' || lang === 'ur' ? 'rtl' : 'ltr'} value={tx(d.summary, lang)} onChange={(e) => editText({ summary: setTx(d.summary, lang, e.target.value) })} />
                    )}</Field>
                    <h3 className={s.h3}>الأقسام</h3>
                    <SectionsEditor sections={Array.isArray(d.sections) ? d.sections : []} lang={lang} onChange={(v) => editText({ sections: v })} />
                    <h3 className={s.h3}>الآيات</h3>
                    <RefsEditor refs={Array.isArray(d.refs) ? d.refs : []} onChange={(v) => editText({ refs: v })} />
                    <Field label="دروس وعبر" hint="(درس في كل سطر)">{(id) => (
                      <textarea id={id} className={styles.input} rows={5} dir={lang === 'ar' || lang === 'ur' ? 'rtl' : 'ltr'}
                        value={((d.lessons && d.lessons[lang]) || []).join('\n')}
                        onChange={(e) => editText({ lessons: { ...(d.lessons || {}), [lang]: e.target.value.split('\n') } })}
                        onBlur={(e) => editText({ lessons: { ...(d.lessons || {}), [lang]: e.target.value.split('\n').map((x) => x.trim()).filter(Boolean) } })} />
                    )}</Field>
                  </div>
                )}
                {view === 'media' && <MediaEditor media={draft.media} onChange={editMedia} />}
                {view === 'preview' && <Preview data={d} lang={lang} />}

                {error && <FormError text={error} />}
                <div className={s.actions}>
                  <button type="button" className="nq-btn gold" disabled={busy || !(dirty.text || dirty.media)} onClick={() => save(false)}>
                    {busy ? 'جارٍ الحفظ…' : 'حفظ'}
                  </button>
                  <button type="button" className="nq-btn ghost" disabled={busy} onClick={() => save(true)} title="يحفظ النص ويسجّل اسمك ووقت المراجعة">
                    <Icon name="check" />تمت المراجعة ✓
                  </button>
                  <span className={s.grow} />
                  {(row || (cur && cur.mrow)) && cur.origin !== 'added' && (
                    <button type="button" className="nq-btn ghost sm" disabled={busy} onClick={() => setConfirm('restore')}>استرجاع الأصل</button>
                  )}
                  {!isNew && <button type="button" className={`nq-btn sm ${styles.btnDanger}`} disabled={busy} onClick={() => setConfirm('delete')}>حذف</button>}
                </div>
                {(dirty.text || dirty.media) && <p className={styles.note}>تعديلات غير محفوظة. أي حفظ للنص يجعله «بانتظار المراجعة» حتى يراجعه مختص.</p>}
              </>
            )}
          </SectionCard>
        )}
      </div>

      {adding && (
        <Modal title="إضافة نبي/قصة" icon="plus" onClose={() => setAdding(false)}>
          <form onSubmit={addStory} className={s.stack}>
            <Field label="المعرّف" hint="(إنجليزي، يظهر في الرابط /prophets/…)">{(id) => (
              <input id={id} className={styles.input} dir="ltr" value={newId} onChange={(e) => setNewId(e.target.value)} placeholder="luqman" data-autofocus />
            )}</Field>
            <Field label="الاسم بالعربية">{(id) => (
              <input id={id} className={styles.input} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="لقمان" />
            )}</Field>
            {error && <FormError text={error} />}
            <div className={styles.modalActions}>
              <button type="submit" className="nq-btn gold">متابعة</button>
              <button type="button" className="nq-btn ghost" onClick={() => setAdding(false)}>إلغاء</button>
            </div>
          </form>
        </Modal>
      )}

      {confirm === 'delete' && (
        <ConfirmDialog danger title="حذف القصة" confirmLabel="حذف"
          message={cur && cur.origin === 'added' ? 'ستُحذف هذه القصة المضافة.' : 'ستختفي هذه القصة من الموقع والتطبيق. يمكنك استرجاع الأصل لاحقًا.'}
          onConfirm={async () => { await deleteItem('stories', draft.id); show('ok', 'تم الحذف'); reload(); }}
          onClose={() => setConfirm(null)} />
      )}
      {confirm === 'restore' && (
        <ConfirmDialog title="استرجاع الأصل" confirmLabel="استرجاع"
          message="ستُلغى كل تعديلات هذه القصة (النص والروابط) ويعود النص المضمّن في التطبيق."
          onConfirm={async () => {
            await restoreItem('stories', draft.id);
            if (cur && cur.mrow) await restoreItem('story_media', draft.id);
            setSel(''); show('ok', 'عاد النص الأصلي'); reload();
          }}
          onClose={() => setConfirm(null)} />
      )}
      <Toast notice={notice} onClose={hide} />
    </div>
  );
}
