// ─── Home screen: the adhan cannot sound — say so, with the one button that fixes it ──
// Shown only in the app, only while the adhan is on (the default) and the phone blocks it:
// notifications denied, or (Android 12+) «Alarms & reminders» off so the adhan would be late.
// Re-checked whenever the app returns to the foreground; «إغلاق» hides it for 3 days.
import { useEffect, useState } from 'react';
import { App } from '@capacitor/app';
import { useTr } from '../../l10n';
import { Icon } from '../../components/ornaments/Ornaments';
import { isAndroid } from '../platform';
import { NQNative } from '../nqNative';
import { readSettings } from './settings';
import { notificationPermission, exactAlarmStatus, openExactAlarmSettings, reschedule } from './notifications';

const HIDE_KEY = 'nq_adhan_banner_hidden';
const HIDE_MS = 3 * 86400000;

async function problem() {
  if (!readSettings().enabled) return null;
  try { if (Date.now() - (+localStorage.getItem(HIDE_KEY) || 0) < HIDE_MS) return null; } catch {}
  const p = await notificationPermission();
  if (p === 'denied') return 'denied';
  if (p === 'granted' && isAndroid() && (await exactAlarmStatus()) !== 'granted') return 'exact';
  return null;   // 'prompt': the first-run prompt asks by itself
}

function openAppSettings() {
  if (isAndroid()) NQNative.openChannelSettings({}).catch(() => {});
  else window.location.href = 'app-settings:';
}

export default function AdhanOffBanner() {
  const tr = useTr();
  const [kind, setKind] = useState(null);

  useEffect(() => {
    let alive = true;
    const check = () => problem().then(k => { if (alive) setKind(k); }).catch(() => {});
    check();
    const sub = App.addListener('appStateChange', ({ isActive }) => { if (isActive) { reschedule('banner'); setTimeout(check, 400); } });
    return () => { alive = false; Promise.resolve(sub).then(s => s && s.remove()).catch(() => {}); };
  }, []);

  if (!kind) return null;
  const hide = () => { try { localStorage.setItem(HIDE_KEY, String(Date.now())); } catch {} setKind(null); };
  return (
    <div className="nq-card" role="alert" style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '14px 16px', borderColor: 'var(--gold, #c9a24a)' }}>
      <span aria-hidden="true" style={{ flex: 'none', fontSize: 20, lineHeight: 1, marginTop: 2, color: 'var(--gold, #c9a24a)' }}><Icon name="bell" /></span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ margin: '0 0 10px', lineHeight: 1.7 }}>
          {kind === 'denied'
            ? tr('الإشعارات متوقفة لهذا التطبيق. فعّلها من إعدادات الجهاز ليصلك الأذان في وقته.')
            : tr('يحتاج Android إذن «المنبّهات والتذكيرات» ليُرفع الأذان في وقته تماماً وليس متأخراً بضع دقائق. سنفتح لك صفحة الإذن، فعّله ثم عُد إلى التطبيق.')}
        </p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="nq-btn gold sm" onClick={kind === 'denied' ? openAppSettings : openExactAlarmSettings}>
            <Icon name="gear" />{kind === 'denied' ? tr('فتح إعدادات الجهاز') : tr('فتح الإعدادات')}
          </button>
          <button type="button" className="nq-btn ghost sm" onClick={hide}>{tr('لاحقاً')}</button>
        </div>
      </div>
    </div>
  );
}
