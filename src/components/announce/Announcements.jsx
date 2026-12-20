// Announcements from the Nur Al-Quran team (admin → «الإشعارات»), on the app's home screen.
// The same list as «لوحتي» (GET /v1/broadcasts) and the same «dismissed»
// memory (localStorage nq_dismissed_bc), so a closed announcement stays closed in both places.
// A phone notification about an announcement opens the home screen, where it is shown.
import { useEffect, useState } from 'react';
import { getBroadcasts } from '../../backend';
import { Icon } from '../ornaments/Ornaments';
import { useTr } from '../../l10n';
import styles from './Announcements.module.css';

const TONE = { info: 'info', warning: 'warn', success: 'ok' };
const ICON = { info: 'bell', warning: 'bell', success: 'check' };
const KEY = 'nq_dismissed_bc';

function readDismissed() {
  try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}

export default function Announcements() {
  const tr = useTr();
  const [list, setList] = useState([]);
  const [dismissed, setDismissed] = useState(readDismissed);
  useEffect(() => {
    let alive = true;
    let at = 0;
    const load = () => { at = Date.now(); getBroadcasts().then((l) => { if (alive) setList(Array.isArray(l) ? l : []); }).catch(() => {}); };
    load();
    // a notification about a new announcement while the app is open
    const onPush = (e) => { if (e && e.detail && e.detail.type === 'news') load(); };
    // back to the app after a while (it can stay open in the background for days)
    const onVisible = () => { if (document.visibilityState === 'visible' && Date.now() - at > 3 * 60 * 1000) load(); };
    window.addEventListener('nq-community-push', onPush);
    document.addEventListener('visibilitychange', onVisible);
    return () => { alive = false; window.removeEventListener('nq-community-push', onPush); document.removeEventListener('visibilitychange', onVisible); };
  }, []);
  const shown = list.filter((b) => !dismissed.includes(b.id)).slice(0, 3);
  if (!shown.length) return null;
  const close = (id) => {
    const next = [...dismissed, id].slice(-100);
    setDismissed(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
  };
  return (
    <div className={styles.list} aria-label={tr('إعلانات')}>
      {shown.map((b) => (
        <div key={b.id} className={`${styles.item} ${styles[TONE[b.type] || 'info']}`} role="status">
          <Icon name={ICON[b.type] || 'bell'} className={styles.icon} />
          <div className={styles.text}>
            <b>{b.title}</b>
            {b.body && <span>{b.body}</span>}
          </div>
          <button type="button" className={styles.x} onClick={() => close(b.id)} aria-label={tr('إغلاق التنبيه')}><Icon name="x" /></button>
        </div>
      ))}
    </div>
  );
}
