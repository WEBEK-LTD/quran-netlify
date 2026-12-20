// Broadcasts (الإشعارات): compose with type/expiry, list, delete. Each one shows on the app's home
// screen and «لوحتي», and (unless unticked) goes out as a phone notification to every phone that
// allowed notifications, with or without an account (Push::broadcast on the server).
import { useState, useId } from 'react';
import { listBroadcasts, createBroadcast, deleteBroadcast, broadcastReach } from '../../adminApi';
import { Icon } from '../../components/ornaments/Ornaments';
import {
  styles, errMsg, useLoader, useTimers, TabHeader, SectionCard, Pill, Ico,
  ConfirmDialog, FormError, ErrorLine, Empty, PageLoader, fmtDate, timeAgo,
} from './shared';

const BROADCAST_TYPES = {
  info:    { label: 'معلومة', tone: 'info', icon: 'info' },
  warning: { label: 'تنبيه',  tone: 'warn', icon: 'alert' },
  success: { label: 'خبر سار', tone: 'ok',  icon: 'check' },
};

export default function BroadcastsTab() {
  const list = useLoader(() => listBroadcasts(), []);
  const reach = useLoader(() => broadcastReach(), []);
  const [push,    setPush]    = useState(true);
  const [lastPush, setLastPush] = useState(null);
  const [title,   setTitle]   = useState('');
  const [body,    setBody]    = useState('');
  const [type,    setType]    = useState('info');
  const [expires, setExpires] = useState('');
  const [sending, setSending] = useState(false);
  const [sent,    setSent]    = useState(false);
  const [error,   setError]   = useState(null);
  const [confirm, setConfirm] = useState(null);
  const later = useTimers();
  const tid = useId(), bid = useId(), eid = useId();

  async function send(e) {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setSending(true); setError(null);
    try {
      const created = await createBroadcast({
        title: title.trim(), body: body.trim(), type, push,
        expires_at: expires ? new Date(expires).toISOString() : undefined,
      });
      setLastPush(push ? (created && created.push_count != null ? created.push_count : 0) : null);
      setTitle(''); setBody(''); setType('info'); setExpires('');
      setSent(true); later(() => setSent(false), 2500);
      if (created && created.id != null) list.setData(d => [created, ...(Array.isArray(d) ? d.filter(b => b.id !== created.id) : [])]);
      list.reload({ silent: true });
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSending(false);
    }
  }

  function askDelete(b) {
    setConfirm({
      title: 'حذف الإشعار',
      message: `هل تريد حذف الإشعار «${b.title}»؟ سيختفي من لوحة جميع الأعضاء.`,
      confirmLabel: 'حذف',
      danger: true,
      icon: 'bell',
      onConfirm: async () => {
        await deleteBroadcast(b.id);
        list.setData(d => (Array.isArray(d) ? d.filter(x => x.id !== b.id) : d));
      },
    });
  }

  const items = Array.isArray(list.data) ? list.data : (list.data?.items || []);
  const now = Date.now();

  return (
    <div className={styles.tabContent}>
      <TabHeader icon="bell" title="الإشعارات" sub="إعلان يصل كإشعار على هواتف المستخدمين، ويظهر في الصفحة الرئيسية للتطبيق وصفحة «لوحتي» حتى يُحذف أو ينتهي وقته"/>
      <div className={styles.broadcastGrid}>
        <SectionCard icon="pen" title="إشعار جديد" as="div" className={styles.composeCard}>
          <form onSubmit={send} className={styles.form}>
            <div className={styles.field}>
              <span className={styles.fieldLabel} id={`${tid}-t`}>نوع الإشعار</span>
              <div className={styles.typeRow} role="radiogroup" aria-labelledby={`${tid}-t`}>
                {Object.entries(BROADCAST_TYPES).map(([k, v]) => (
                  <button key={k} type="button" role="radio" aria-checked={type === k}
                    className={`${styles.typeBtn} ${styles['tone_' + v.tone]}`}
                    onClick={() => setType(k)}><Ico name={v.icon}/>{v.label}</button>
                ))}
              </div>
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor={tid}>عنوان الإشعار</label>
              <input id={tid} className={styles.input} placeholder="مثال: تحديث جديد في المصحف" maxLength={200}
                value={title} onChange={e => setTitle(e.target.value)}/>
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor={bid}>نص الإشعار</label>
              <textarea id={bid} className={styles.input} rows={4} maxLength={2000}
                placeholder="اكتب نص الإشعار..."
                value={body} onChange={e => setBody(e.target.value)}/>
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor={eid}>ينتهي في <span className={styles.fieldHint}>(اختياري)</span></label>
              <input id={eid} type="datetime-local" className={styles.input}
                value={expires} onChange={e => setExpires(e.target.value)}/>
            </div>
            <label className={styles.pushRow}>
              <input type="checkbox" checked={push} onChange={e => setPush(e.target.checked)}/>
              <span>
                <b>أرسله إشعاراً على الهواتف</b>
                <span className={styles.fieldHint}>
                  {reach.data
                    ? <>سيصل إلى <b className="nq-num">{reach.data.total}</b> جهاز سمح بالإشعارات
                        (أندرويد <span className="nq-num">{reach.data.android}</span>، آيفون <span className="nq-num">{reach.data.ios}</span>
                        · بحساب <span className="nq-num">{reach.data.members}</span>، بدون حساب <span className="nq-num">{reach.data.visitors}</span>)</>
                    : reach.error ? 'تعذّر معرفة عدد الأجهزة الآن.' : '…'}
                </span>
                {reach.data && (!reach.data.fcm || !reach.data.apns) && (
                  <span className={styles.fieldHint}>
                    ⚠ {!reach.data.fcm && 'إشعارات أندرويد غير مضبوطة (Firebase)'}{!reach.data.fcm && !reach.data.apns && '، و'}{!reach.data.apns && 'إشعارات آيفون غير مضبوطة (Apple)'} — من «التكاملات».
                  </span>
                )}
              </span>
            </label>
            {error && <FormError text={error}/>}
            <button type="submit" className={`nq-btn gold ${styles.wide}`}
              disabled={sending || !title.trim() || !body.trim()}>
              {sending ? 'جارٍ الإرسال...' : sent ? <><Icon name="check"/>تم الإرسال</> : <><Ico name="send"/>إرسال للجميع</>}
            </button>
            {lastPush != null && (
              <p className={styles.note} role="status">أُرسل إلى قائمة الإرسال لـ <b className="nq-num">{lastPush}</b> جهاز؛ يصل خلال دقائق.</p>
            )}
            <p className={styles.note}>يظهر الإعلان في الصفحة الرئيسية للتطبيق وصفحة «لوحتي» للجميع حتى يُحذف أو ينتهي. الإشعار يصل لمن سمح بالإشعارات على هاتفه، وفي إصدار التطبيق 1.0.4 وما بعده يصل أيضاً لمن يستخدم التطبيق بدون حساب.</p>
          </form>
        </SectionCard>

        <SectionCard icon="list" title="كل الإشعارات"
          action={list.data ? <span className={styles.chartTotal}><b className="nq-num">{items.length}</b> إشعاراً</span> : null}>
          {list.loading && !list.data && <PageLoader/>}
          {list.error && <ErrorLine message={list.error} onRetry={() => list.reload()}/>}
          {list.data && items.length === 0 && <Empty icon="bell" text="لا توجد إشعارات بعد"/>}
          <ul className={styles.bList}>
            {items.map(b => {
              const tm = BROADCAST_TYPES[b.type] || BROADCAST_TYPES.info;
              const expired = b.expires_at && new Date(b.expires_at).getTime() < now;
              return (
                <li key={b.id} className={`${styles.bItem} ${styles['tone_' + tm.tone]} ${expired ? styles.bExpired : ''}`}>
                  <div className={styles.bTop}>
                    <span className={styles.bIco}><Ico name={tm.icon}/></span>
                    <span className={styles.bTitle}>{b.title}</span>
                    <Pill tone={tm.tone}>{tm.label}</Pill>
                    {expired && <Pill tone="muted">منتهٍ</Pill>}
                    <button type="button" className={`nq-ibtn ${styles.ibtnDanger}`}
                      aria-label={`حذف الإشعار ${b.title}`} title="حذف"
                      onClick={() => askDelete(b)}><Ico name="trash"/></button>
                  </div>
                  <p className={styles.bBody}>{b.body}</p>
                  <span className={styles.bDate}>
                    <Icon name="timer"/>{timeAgo(b.created_at)}
                    {b.expires_at && !expired && ` · ينتهي ${fmtDate(b.expires_at)}`}
                    {b.push_count != null && <> · <Icon name="phone"/> <span className="nq-num">{b.push_count}</span> جهاز</>}
                  </span>
                </li>
              );
            })}
          </ul>
        </SectionCard>
      </div>
      {confirm && <ConfirmDialog {...confirm} onClose={() => setConfirm(null)}/>}
    </div>
  );
}
