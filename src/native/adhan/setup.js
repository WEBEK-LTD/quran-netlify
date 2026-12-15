// ─── First-run adhan setup: what to ask, and when (pure, unit-tested) ───────
// The adhan is on by default in the app (schedule.js DEFAULT_SETTINGS, prayerPrefs
// readAlarms(true)). What the app cannot decide alone is the OS notification
// permission and the exact location, so the first launch asks once, in one
// explained step (firstRun.js). If the visitor says «ليس الآن» we ask the
// notification question once more, a few days later — never more than that;
// the prayer page and the settings keep their own buttons.
// Tested by scripts/test-adhan-defaults.mjs.

export const SETUP_KEY = 'nq_adhan_setup';      // { count, at, done }
export const RETRY_AFTER_MS = 3 * 86400000;
export const MAX_ASKS = 2;

const undecided = (p) => p === 'prompt' || p === 'prompt-with-rationale';

/**
 * @param {object} o
 * @param {string} o.notif      LocalNotifications display permission
 * @param {boolean} o.hasCity   a city is saved
 * @param {boolean} o.approx    the saved city is the time-zone guess
 * @param {object|null} o.state SETUP_KEY contents
 * @param {number} o.now
 * @returns {{ show: boolean, askNotif?: boolean, askPlace?: boolean, done?: boolean }}
 */
export function setupDecision({ notif, hasCity, approx, state, now }) {
  const st = state && typeof state === 'object' ? state : {};
  if (st.done) return { show: false, done: true };
  const needNotif = undecided(notif);
  const needPlace = !hasCity || !!approx;
  if (!needNotif && !needPlace) return { show: false, done: true };
  const count = Math.max(0, +st.count || 0);
  if (count === 0) return { show: true, askNotif: needNotif, askPlace: needPlace };
  // second (last) time: only the notification question, a few days later
  if (count < MAX_ASKS && needNotif && now - (+st.at || 0) >= RETRY_AFTER_MS) {
    return { show: true, askNotif: true, askPlace: false };
  }
  // nothing left we ask by ourselves: the place is refined from the prayer page, and a
  // denied permission can only be changed in the system settings
  return { show: false, done: count >= MAX_ASKS || !needNotif };
}
