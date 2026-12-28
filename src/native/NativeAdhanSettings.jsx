// ─── App-only adhan & reminder settings ─────────────────────────────────────
// Mounted in the prayer page's «تنبيه الأذان» row (with the page's own toggles as
// props) and in the settings page (standalone: the toggles come from src/prayerPrefs.js).
// Adds the style per prayer (adhan / notification / silent), muezzins, the reminder
// before the adhan, the daily ayah, the daily-ward reminder, Do-Not-Disturb opt-in,
// a real test notification and the OS permissions. The adhan is on by default
// (first run: src/native/adhan/firstRun.js); «إيقاف الأذان» stores the choice.
// Recording sources are listed on the privacy page. Every change re-plans the notifications (adhan/notifications.js).
import { useEffect, useState, useCallback } from 'react';
import { useTr, num } from '../l10n';
import { Icon } from '../components/ornaments/Ornaments';
import { isIOS, isAndroid } from './platform';
import { readSettings, writeSettings, onSettings, readAlarms } from './adhan/settings';
import { PRAYERS, REMINDER_CHOICES, SUHOOR_CHOICES, wirdOn } from './adhan/schedule';
import {
  reschedule, notificationPermission, requestNotificationPermission, exactAlarmStatus, openExactAlarmSettings,
  sendTestNotification,
} from './adhan/notifications';
import { regularRecordings, fajrRecordings, recordingName, recordingFor, channelIdFor } from './adhan/muezzins';
import { playAdhan, stopAdhan } from './adhan/player';
import { showAdhanMoment } from './adhan/moment';
import { fmtPrayerTime } from './adhan/format';
import { NQNative } from './nqNative';
import { confirmDialog } from './ui';
import { liveActivityEnabled, setLiveActivityEnabled } from './widgets';
import { writeAlarms, onPrayChange, readPlace } from '../prayerPrefs';
import styles from './NativeAdhanSettings.module.css';

const PRAYER_AR = { Fajr: 'الفجر', Dhuhr: 'الظهر', Asr: 'العصر', Maghrib: 'المغرب', Isha: 'العشاء' };

function openAppSettings() {
  if (isAndroid()) NQNative.openChannelSettings({}).catch(() => {});
  else window.location.href = 'app-settings:';
}

const wardIsSet = () => { try { return !!((JSON.parse(localStorage.getItem('nq_hifz') || 'null') || {}).dailyWard); } catch { return false; } };

// Standalone (settings page): the per-prayer toggles and the city come from the shared store
function useSharedPrayer() {
  const [alarms, setAlarms] = useState(readAlarms);
  const [place, setPlace] = useState(readPlace);
  useEffect(() => onPrayChange(() => { setAlarms(readAlarms()); setPlace(readPlace()); }), []);
  const onToggle = useCallback((p) => { writeAlarms({ ...readAlarms(), [p]: !readAlarms()[p] }); }, []);
  return { alarms, onToggle, city: place ? place.name : '', key: place ? `${place.lat},${place.lon},${place.tz}` : '' };
}

export default function NativeAdhanSettings(props) {
  const tr = useTr();
  const shared = useSharedPrayer();
  const standalone = !props.onToggle;
  const alarms = standalone ? shared.alarms : props.alarms;
  const onToggle = standalone ? shared.onToggle : props.onToggle;
  const city = standalone ? shared.city : props.city;
  const { coords, method, tz } = props;
  const [s, setS] = useState(readSettings);
  const [liveOn, setLiveOn] = useState(liveActivityEnabled);
  const [perm, setPerm] = useState('');
  const [exact, setExact] = useState('granted');
  const [status, setStatus] = useState(null);
  const [preview, setPreview] = useState('');
  const [testMsg, setTestMsg] = useState('');
  const [wardSet, setWardSet] = useState(wardIsSet);

  useEffect(() => onSettings(setS), []);
  useEffect(() => {
    const f = () => setWardSet(wardIsSet());
    window.addEventListener('nq-hifz-change', f);
    return () => window.removeEventListener('nq-hifz-change', f);
  }, []);

  const refresh = useCallback(async () => {
    setPerm(await notificationPermission());
    setExact(await exactAlarmStatus());
    const r = await reschedule('settings-ui');
    if (r) setStatus(r);
  }, []);

  // City, method, zone or the toggles changed → re-plan (and the permission may have changed in the OS)
  const alarmKey = PRAYERS.map(p => (alarms && alarms[p] ? 1 : 0)).join('');
  useEffect(() => { refresh(); }, [alarmKey, coords && coords.lat, coords && coords.lon, method, tz, city, shared.key, s, refresh]);
  useEffect(() => () => stopAdhan(), []);
  // back from the system settings (permission, exact alarms) → read them again
  useEffect(() => {
    const f = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, [refresh]);

  async function askPermission() {
    let p = await notificationPermission();
    if (p === 'granted') return p;
    const ok = await confirmDialog({
      title: tr('تنبيه الأذان'),
      body: tr('ليصلك الأذان في وقته حتى والتطبيق مغلق، نحتاج إذنك بالإشعارات. تُحسب المواقيت على جهازك، ولا يُرسل موقعك إلى خادمنا.'),
      confirm: tr('متابعة'), cancel: tr('ليس الآن'),
    });
    if (!ok) return p;
    p = await requestNotificationPermission();
    setPerm(p);
    return p;
  }

  async function enable() {
    const p = await askPermission();
    if (p !== 'granted') { refresh(); return; }
    writeSettings({ enabled: true });
    if (!PRAYERS.some(k => alarms && alarms[k])) {
      if (standalone) writeAlarms(Object.fromEntries(PRAYERS.map(k => [k, true])));
      else PRAYERS.forEach(k => onToggle(k));   // all five on
    }
    if (isAndroid() && (await exactAlarmStatus()) !== 'granted') {
      const ok = await confirmDialog({
        title: tr('الأذان في وقته بالدقيقة'),
        body: tr('يحتاج Android إذن «المنبّهات والتذكيرات» ليُرفع الأذان في وقته تماماً وليس متأخراً بضع دقائق. سنفتح لك صفحة الإذن، فعّله ثم عُد إلى التطبيق.'),
        confirm: tr('فتح الإعدادات'), cancel: tr('لاحقاً'),
      });
      if (ok) await openExactAlarmSettings();
    }
    refresh();
  }

  async function disable() {
    const ok = await confirmDialog({
      title: tr('إيقاف الأذان على هذا الجهاز'),
      body: tr('لن يُرفع الأذان ولن تصلك تنبيهات الصلاة حتى تعيد تفعيله. آية اليوم وتذكير الورد يبقيان كما اخترت.'),
      confirm: tr('إيقاف الأذان'), cancel: tr('إلغاء'),
    });
    if (ok) writeSettings({ enabled: false });
  }

  function setMode(prayer, mode) {
    const on = !!(alarms && alarms[prayer]);
    if (mode === 'silent') { if (on) onToggle(prayer); return; }
    if (!on) onToggle(prayer);
    writeSettings({ modes: { ...s.modes, [prayer]: mode } });
  }

  function togglePreview(id) {
    if (preview === id) { stopAdhan(); setPreview(''); return; }
    const el = playAdhan(id, 0);
    setPreview(id);
    if (el) el.addEventListener('ended', () => setPreview(p => (p === id ? '' : p)), { once: true });
  }

  function testNow() {
    stopAdhan(); setPreview('');
    const rec = recordingFor(s, 'Dhuhr');
    showAdhanMoment({ id: null, prayer: 'Dhuhr', time: '', city: city || '', recording: rec && rec.id, play: !!rec, offset: 0 });
  }

  async function testNotification() {
    setTestMsg('');
    const r = await sendTestNotification();
    setPerm(await notificationPermission());
    setTestMsg(r === 'granted' ? tr('سيصلك إشعار تجريبي خلال ثوانٍ.') : r === 'error' ? tr('تعذّر إرسال الإشعار التجريبي.') : tr('الإشعارات متوقفة لهذا التطبيق. فعّلها من إعدادات الجهاز ليصلك الأذان في وقته.'));
  }

  const regular = regularRecordings();
  const fajr = fajrRecordings();
  const curReg = recordingFor(s, 'Dhuhr');
  const curFajr = recordingFor(s, 'Fajr');
  const denied = perm === 'denied';
  const granted = perm === 'granted';
  const active = s.enabled && granted;
  const next = status && status.next;
  const wird = wirdOn(s, wardSet);
  const noCity = !city && !(coords && coords.lat);

  if (!perm) return null;   // first read of the permission

  if (!granted) {
    return (
      <div className={styles.box}>
        <div className={styles.intro}>
          <Icon name="bell" />
          <p>{denied
            ? tr('الإشعارات متوقفة لهذا التطبيق. فعّلها من إعدادات الجهاز ليصلك الأذان في وقته.')
            : tr('فعّل الأذان ليُرفع في وقت كل صلاة حتى والتطبيق مغلق، مع تذكير اختياري قبله وآية كل صباح.')}</p>
        </div>
        {denied
          ? <button type="button" className="nq-btn gold sm" onClick={openAppSettings}><Icon name="gear" />{tr('فتح إعدادات الجهاز')}</button>
          : <button type="button" className="nq-btn gold sm" onClick={enable}><Icon name="bell" />{tr('تفعيل الأذان')}</button>}
      </div>
    );
  }

  // daily ayah + daily-ward reminder: independent of the adhan switch
  const daily = (
    <>
      <div className={styles.field}>
        <span>{tr('آية اليوم كل صباح')}</span>
        <span className={styles.inline}>
          <button type="button" role="switch" className={styles.tog} aria-checked={s.dailyAyah}
            aria-label={tr('آية اليوم كل صباح')} onClick={() => writeSettings({ dailyAyah: !s.dailyAyah })} />
          <input type="time" value={s.dailyAyahTime} disabled={!s.dailyAyah} aria-label={tr('وقت آية اليوم')}
            onChange={e => e.target.value && writeSettings({ dailyAyahTime: e.target.value })} />
        </span>
      </div>
      <div className={styles.field}>
        <span>{tr('تذكير الورد اليومي')}
          <small className={styles.small}>{wardSet ? tr('لا يصلك في يوم أتممت فيه وردك.') : tr('حدّد وردك من صفحة الحفظ ليظهر في التذكير.')}</small>
        </span>
        <span className={styles.inline}>
          <button type="button" role="switch" className={styles.tog} aria-checked={wird}
            aria-label={tr('تذكير الورد اليومي')} onClick={() => writeSettings({ wird: !wird })} />
          <input type="time" value={s.wirdTime} disabled={!wird} aria-label={tr('وقت تذكير الورد')}
            onChange={e => e.target.value && writeSettings({ wirdTime: e.target.value })} />
        </span>
      </div>
      {/* occasions and fasting days (src/calendar.js) */}
      <div className={styles.field}>
        <span>{tr('تهنئة المناسبات')}
          <small className={styles.small}>{tr('رمضان والعيدان ويوم عرفة ورأس السنة الهجرية، صباح يوم المناسبة.')}</small>
        </span>
        <span className={styles.inline}>
          <button type="button" role="switch" className={styles.tog} aria-checked={s.occasions}
            aria-label={tr('تهنئة المناسبات')} onClick={() => writeSettings({ occasions: !s.occasions })} />
          <input type="time" value={s.occasionTime} disabled={!s.occasions} aria-label={tr('وقت تهنئة المناسبات')}
            onChange={e => e.target.value && writeSettings({ occasionTime: e.target.value })} />
        </span>
      </div>
      <div className={styles.field}>
        <span>{tr('تذكير بالصيام')}
          <small className={styles.small}>{tr('يصلك مساء اليوم السابق للصيام.')}</small>
        </span>
        <input type="time" value={s.fastTime} disabled={!(s.fastMonThu || s.fastWhite || s.fastSpecial)} aria-label={tr('وقت تذكير الصيام')}
          onChange={e => e.target.value && writeSettings({ fastTime: e.target.value })} />
      </div>
      {[['fastMonThu', 'صيام الإثنين والخميس'], ['fastWhite', 'الأيام البيض (١٣ و١٤ و١٥ من كل شهر هجري)'], ['fastSpecial', 'يوم عرفة وعاشوراء وتاسوعاء والستّ من شوال وأول رمضان']].map(([k, label]) => (
        <div key={k} className={`${styles.field} ${styles.sub}`}>
          <span>{tr(label)}</span>
          <button type="button" role="switch" className={styles.tog} aria-checked={s[k]}
            aria-label={tr(label)} onClick={() => writeSettings({ [k]: !s[k] })} />
        </div>
      ))}
      {/* Friday and Ramadan */}
      <div className={styles.field}>
        <span>{tr('تذكير بسورة الكهف يوم الجمعة')}</span>
        <span className={styles.inline}>
          <button type="button" role="switch" className={styles.tog} aria-checked={s.kahf}
            aria-label={tr('تذكير بسورة الكهف يوم الجمعة')} onClick={() => writeSettings({ kahf: !s.kahf })} />
          <input type="time" value={s.kahfTime} disabled={!s.kahf} aria-label={tr('وقت تذكير سورة الكهف')}
            onChange={e => e.target.value && writeSettings({ kahfTime: e.target.value })} />
        </span>
      </div>
      <div className={styles.field}>
        <span>{tr('تذكير السحور في رمضان')}
          <small className={styles.small}>{noCity ? tr('حدّد مدينتك ليُحسب وقت الفجر والمغرب.') : tr('بحسب وقت الفجر في مدينتك.')}</small>
        </span>
        <span className={styles.inline}>
          <button type="button" role="switch" className={styles.tog} aria-checked={s.suhoor}
            aria-label={tr('تذكير السحور في رمضان')} onClick={() => writeSettings({ suhoor: !s.suhoor })} />
          <select value={s.suhoorBefore} disabled={!s.suhoor} aria-label={tr('وقت تذكير السحور')} onChange={e => writeSettings({ suhoorBefore: +e.target.value })}>
            {SUHOOR_CHOICES.map(m => <option key={m} value={m}>{tr('قبل الفجر بـ{n} دقيقة', { n: num(m) })}</option>)}
          </select>
        </span>
      </div>
      <div className={`${styles.field} ${styles.sub}`}>
        <span>{tr('دعاء الإفطار عند أذان المغرب في رمضان')}</span>
        <button type="button" role="switch" className={styles.tog} aria-checked={s.iftar}
          aria-label={tr('دعاء الإفطار عند أذان المغرب في رمضان')} onClick={() => writeSettings({ iftar: !s.iftar })} />
      </div>
      <div className={styles.field}>
        <span>{tr('تذكير بليالي الوتر في العشر الأواخر')}
          <small className={styles.small}>{tr('ليالي ٢١ و٢٣ و٢٥ و٢٧ و٢٩ من رمضان، تحرّيًا لليلة القدر.')}</small>
        </span>
        <span className={styles.inline}>
          <button type="button" role="switch" className={styles.tog} aria-checked={s.qadr}
            aria-label={tr('تذكير بليالي الوتر في العشر الأواخر')} onClick={() => writeSettings({ qadr: !s.qadr })} />
          <input type="time" value={s.qadrTime} disabled={!s.qadr} aria-label={tr('وقت تذكير ليالي الوتر')}
            onChange={e => e.target.value && writeSettings({ qadrTime: e.target.value })} />
        </span>
      </div>
    </>
  );

  const testButtons = (
    <>
      <button type="button" className="nq-btn ghost sm" onClick={testNotification}><Icon name="bell" />{tr('إرسال إشعار تجريبي')}</button>
      {active && <button type="button" className="nq-btn ghost sm" onClick={testNow}><Icon name="mosque" />{tr('جرّب شاشة الأذان')}</button>}
    </>
  );

  if (!active) {
    return (
      <div className={styles.box}>
        <div className={styles.warn} role="status">
          <Icon name="bell" />
          <span>{tr('الأذان متوقف على هذا الجهاز.')}</span>
          <button type="button" className="nq-btn gold sm" onClick={enable}><Icon name="bell" />{tr('تفعيل الأذان')}</button>
        </div>
        <div className={styles.grid}>{daily}</div>
        <div className={styles.foot}>
          {testMsg && <p className={styles.status} role="status"><Icon name="check" />{testMsg}</p>}
          <div className={styles.inline}>{testButtons}</div>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.box}>
      {isAndroid() && exact !== 'granted' && (
        <div className={styles.warn} role="status">
          <Icon name="timer" />
          <span>{tr('قد يتأخر الأذان بضع دقائق لأن إذن «المنبّهات والتذكيرات» غير مفعّل.')}</span>
          <button type="button" className="nq-btn ghost sm" onClick={async () => { await openExactAlarmSettings(); refresh(); }}>{tr('تفعيل')}</button>
        </div>
      )}
      {noCity && (
        <div className={styles.warn} role="status">
          <Icon name="pin" />
          <span>{tr('اختر مدينتك ليُرفع الأذان في مواقيتها.')}</span>
        </div>
      )}

      <div className={styles.rows} role="group" aria-label={tr('طريقة التنبيه لكل صلاة')}>
        {PRAYERS.map(p => {
          const mode = alarms && alarms[p] ? (s.modes[p] === 'notify' ? 'notify' : 'adhan') : 'silent';
          return (
            <div key={p} className={styles.row}>
              <span className={styles.pname}>{tr(PRAYER_AR[p])}</span>
              <div className="nq-seg" role="group" aria-label={tr('تنبيه صلاة {p}', { p: tr(PRAYER_AR[p]) })}>
                <button type="button" aria-pressed={mode === 'adhan'} onClick={() => setMode(p, 'adhan')}>{tr('أذان كامل')}</button>
                <button type="button" aria-pressed={mode === 'notify'} onClick={() => setMode(p, 'notify')}>{tr('إشعار فقط')}</button>
                <button type="button" aria-pressed={mode === 'silent'} onClick={() => setMode(p, 'silent')}>{tr('صامت')}</button>
              </div>
            </div>
          );
        })}
      </div>

      <div className={styles.grid}>
        <label className={styles.field}>
          <span>{tr('المؤذّن')}</span>
          <span className={styles.inline}>
            <select value={curReg ? curReg.id : ''} onChange={e => writeSettings({ muezzin: e.target.value })}>
              {regular.map(r => <option key={r.id} value={r.id}>{recordingName(r, tr.lang)}</option>)}
            </select>
            {curReg && <button type="button" className="nq-btn ghost sm" onClick={() => togglePreview(curReg.id)} aria-pressed={preview === curReg.id}>
              <Icon name={preview === curReg.id ? 'pause' : 'play'} />{preview === curReg.id ? tr('إيقاف') : tr('استماع')}
            </button>}
          </span>
        </label>
        <label className={styles.field}>
          <span>{tr('مؤذّن الفجر')}</span>
          <span className={styles.inline}>
            <select value={curFajr ? curFajr.id : ''} onChange={e => writeSettings({ fajrMuezzin: e.target.value })}>
              {(fajr.length ? fajr : regular).map(r => <option key={r.id} value={r.id}>{recordingName(r, tr.lang)}</option>)}
            </select>
            {curFajr && <button type="button" className="nq-btn ghost sm" onClick={() => togglePreview(curFajr.id)} aria-pressed={preview === curFajr.id}>
              <Icon name={preview === curFajr.id ? 'pause' : 'play'} />{preview === curFajr.id ? tr('إيقاف') : tr('استماع')}
            </button>}
          </span>
        </label>
        <label className={styles.field}>
          <span>{tr('تذكير قبل الأذان')}</span>
          <select value={s.reminder} onChange={e => writeSettings({ reminder: +e.target.value })}>
            {REMINDER_CHOICES.map(m => <option key={m} value={m}>{m ? tr('قبل {n} دقيقة', { n: num(m) }) : tr('بدون تذكير')}</option>)}
          </select>
        </label>
        {daily}
        {isIOS() && (
          <div className={styles.field}>
            <span>{tr('عدّاد الأذان على شاشة القفل')}<small style={{ display: 'block', color: 'var(--muted)', fontSize: '.8rem', marginTop: 4 }}>{tr('يظهر قبل الأذان بساعة ونصف على الأكثر وفي الجزيرة الديناميكية، لما تكون فتحت التطبيق قبلها.')}</small></span>
            <button type="button" role="switch" className={styles.tog} aria-checked={liveOn}
              aria-label={tr('عدّاد الأذان على شاشة القفل')} onClick={() => { setLiveActivityEnabled(!liveOn); setLiveOn(!liveOn); }} />
          </div>
        )}
      </div>
      <p className={styles.dnd} style={{ display: 'block' }}>{isIOS()
        ? tr('أضف الويدجت من الشاشة الرئيسية: اضغط مطوّلًا على مكان فاضي ثم «+» وابحث عن «نور القرآن».')
        : tr('أضف الويدجت من الشاشة الرئيسية: اضغط مطوّلًا على مكان فاضي ثم «التطبيقات المصغّرة» واختر «نور القرآن».')}</p>

      <div className={styles.dnd}>
        <Icon name="moon" />
        {isAndroid() ? (
          <>
            <span>{tr('يحترم الأذان وضع «عدم الإزعاج». إن أردت أن يُرفع رغم ذلك، فعّل «تجاوز عدم الإزعاج» لقناة الأذان من إعدادات الجهاز.')}</span>
            <button type="button" className="nq-btn ghost sm" onClick={() => NQNative.openChannelSettings({ channelId: curReg ? channelIdFor(curReg.id) : undefined }).catch(() => {})}>{tr('إعدادات القناة')}</button>
          </>
        ) : (
          <>
            <span>{tr('يحترم الأذان وضع التركيز «عدم الإزعاج». فعّل هذا الخيار ليصل تنبيه الأذان كتنبيه حسّاس للوقت، ثم اسمح بذلك للتطبيق من إعدادات التركيز.')}</span>
            <button type="button" role="switch" className={styles.tog} aria-checked={s.breakthrough}
              aria-label={tr('تنبيه حسّاس للوقت')} onClick={() => writeSettings({ breakthrough: !s.breakthrough })} />
          </>
        )}
      </div>

      <div className={styles.foot}>
        <p className={styles.status} role="status">
          <Icon name="check" />
          {next
            ? tr('جُدول {n} تنبيهاً على هذا الجهاز. التالي: صلاة {p} عند {t}.', { n: num(status.scheduled), p: tr(PRAYER_AR[next.prayer]), t: fmtPrayerTime(next.time, tr.lang) })
            : status ? tr('جُدول {n} تنبيهاً على هذا الجهاز.', { n: num(status.scheduled) }) : tr('جارٍ جدولة التنبيهات…')}
          {isIOS() && status && status.scheduled >= 60 ? ` ${tr('يُجدَّد الجدول تلقائياً كلما فتحت التطبيق.')}` : ''}
        </p>
        {testMsg && <p className={styles.status} role="status"><Icon name="bell" />{testMsg}</p>}
        <div className={styles.inline}>
          {testButtons}
          <button type="button" className="nq-btn ghost sm" onClick={disable}>{tr('إيقاف الأذان على هذا الجهاز')}</button>
        </div>
      </div>

    </div>
  );
}
