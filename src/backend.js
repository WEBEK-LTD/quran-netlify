// ─── Backend: the Noor Al-Quran PHP API (docs/API.md) ────────────────────────
// The single module pages use for server data. Every call goes through apiClient.
// New-style helpers throw ApiError (its .message is Arabic and safe to show).
// A few helpers keep their old "returns true/false" shape so pages change little.

import { api, request, ApiError, API_BASE, CLIENT, setToken } from './apiClient';
import { setAuthUser, getAuthUser, refreshAuth, signOutAuth } from './hooks/useAuth';
import { getToken, localDate } from './apiClient';

export { ApiError, API_BASE };

// The API is always there now (kept for callers that still ask).
export function isConfigured() { return true; }

const enc = encodeURIComponent;

// ─── Friendly Arabic messages for ApiError codes ─────────────────────────────
const CODE_MESSAGES = {
  invalid_credentials: 'البريد الإلكتروني أو كلمة المرور غير صحيحة',
  email_taken:         'هذا البريد مسجّل بالفعل — سجّل الدخول أو استعد كلمة المرور',
  signup_closed:       'التسجيل مغلق حالياً، حاول لاحقاً',
  rate_limited:        'محاولات كثيرة — انتظر قليلاً ثم حاول مجدداً',
  banned:              'تم إيقاف هذا الحساب. تواصل مع الدعم إن كان هذا خطأ',
  network:             'تعذّر الاتصال بالخادم، تحقق من الإنترنت',
  maintenance:         'التطبيق في وضع الصيانة حالياً، عُد بعد قليل',
  unauthenticated:     'يجب تسجيل الدخول أولاً',
  forbidden:           'ليست لديك صلاحية لهذا الإجراء',
  not_found:           'العنصر غير موجود',
  server:              'حدث خطأ في الخادم، حاول لاحقاً',
  ai_not_configured:   'المساعد غير مُفعّل حالياً من الإدارة',
  feature_disabled:    'هذه الميزة متوقفة حالياً',
  ticket_closed:       'هذه التذكرة مغلقة — افتح استفساراً جديداً',
};

// Returns an Arabic message for any error (ApiError or not).
export function errorMessage(err, fallback = 'حدث خطأ غير متوقع، حاول مرة أخرى') {
  if (!err) return fallback;
  if (err instanceof ApiError) {
    if (err.code === 'validation' && err.fields) {
      const first = Object.values(err.fields).find(Boolean);
      if (first) return String(first);
    }
    // Prefer our own wording for codes the UI explains specifically
    if (err.code === 'network' && err.message) return err.message;
    if (err.code === 'rate_limited' || err.code === 'invalid_credentials') return CODE_MESSAGES[err.code];
    if (err.message && /[\u0600-\u06FF]/.test(err.message)) return err.message;   // server messages are Arabic
    return CODE_MESSAGES[err.code] || fallback;
  }
  return fallback;
}

// ─── AUTH ─────────────────────────────────────────────────────────────────────
// The UI language goes with sign-up/login/reset so the server emails the user in it.
const EMAIL_LANGS = ['ar', 'en', 'tr', 'fr', 'ur', 'id'];
function uiLang() {
  try {
    const l = localStorage.getItem('nq_ui_lang');
    return EMAIL_LANGS.includes(l) ? l : 'ar';
  } catch { return 'ar'; }
}

function takeSession(data) {
  if (data && data.token) setToken(data.token);   // native app only (no-op on web)
  if (data && data.user) setAuthUser(data.user);
  return data && data.user;
}

export async function signInWithEmail(email, password) {
  const data = await api.post('/auth/login', { email: String(email).trim(), password, lang: uiLang() });
  return takeSession(data);
}

export async function signUpWithEmail(email, password, name) {
  const data = await api.post('/auth/signup', { name: String(name).trim(), email: String(email).trim(), password, lang: uiLang() });
  return takeSession(data);
}

// Full-page navigation to the API's Google flow.
export function googleStartUrl(next = '/dashboard') {
  return `${API_BASE}/auth/google/start?next=${enc(next)}&client=${CLIENT}&lang=${uiLang()}`;
}
export function signInWithGoogle(next = '/dashboard') {
  const url = googleStartUrl(next);
  // App: Google refuses OAuth in a WebView → system browser sheet; the API sends
  // the app back with nuralquran://auth?token=… (src/native/links.js).
  // Resolves when the sheet closes (signed in or cancelled); undefined on the web.
  if (CLIENT === 'app') {
    return import('./native/browser').then(m => m.openAuthBrowser(url)).catch(() => { window.location.href = url; });
  }
  window.location.href = url;
}

// iOS app: Apple's native sheet → the API verifies the identity token and answers like a
// login ({ user, token }), stored the same way (Bearer token + native mirror in tokenStore.js).
// Throws { code: 'cancelled' | 'unavailable' | 'failed' } from the sheet, or an ApiError.
export async function signInWithApple() {
  const { appleSignIn } = await import('./native/appleSignIn');
  const a = await appleSignIn();
  const body = { identity_token: a.identityToken, lang: uiLang() };
  if (a.authorizationCode) body.authorization_code = a.authorizationCode;
  if (a.nonce) body.nonce = a.nonce;
  if (a.givenName) body.given_name = a.givenName;      // Apple shares the name on the first sign-in only
  if (a.familyName) body.family_name = a.familyName;
  const data = await api.post('/auth/apple', body);
  return takeSession(data);
}

export async function signOut() { return signOutAuth(); }

export async function getMe() {
  const d = await api.get('/auth/me');
  return d && d.user ? d.user : null;
}
export { refreshAuth };

export async function verifyEmail(token) {
  const d = await api.post('/auth/verify-email', { token });
  if (d && d.user) setAuthUser(d.user);
  return d && d.user;
}
export async function resendVerification() { return api.post('/auth/resend-verification'); }
export async function forgotPassword(email) { return api.post('/auth/forgot-password', { email: String(email).trim(), lang: uiLang() }); }
// kept name
export const resetPasswordEmail = forgotPassword;
export async function resetPassword(token, password) { return api.post('/auth/reset-password', { token, password }); }

export async function changePassword(currentPassword, newPassword) {
  const body = { new_password: newPassword };
  if (currentPassword) body.current_password = currentPassword;
  return api.post('/auth/change-password', body);
}

export async function updateProfile(fields) {
  const d = await api.patch('/auth/profile', fields);
  if (d && d.user) setAuthUser(d.user);
  return d && d.user;
}
export async function updateUserName(name) { return updateProfile({ name: String(name).trim() }); }

// When a signed-in user switches the UI language (i18n setLang fires 'nq-lang-change'),
// store it on the account so future emails use it.
if (typeof window !== 'undefined') {
  window.addEventListener('nq-lang-change', (e) => {
    const lang = e && e.detail;
    const user = getAuthUser();
    if (!user || !EMAIL_LANGS.includes(lang) || user.lang === lang) return;
    updateProfile({ lang }).catch(() => {});
  });
}

export async function deleteAccount({ password, confirm } = {}) {
  const body = password ? { password } : { confirm: confirm || 'DELETE' };
  await api.del('/auth/account', body);
  setToken(null);
  setAuthUser(null);
  return true;
}

export async function exportMyData() { return api.get('/auth/export'); }

// ─── PROFILE PHOTO ────────────────────────────────────────────────────────────
// POST /me/avatar is multipart (field `photo`), so it can't go through request()
// (JSON only). Same base URL, cookie/Bearer and X-NQ-Client; the browser sets the
// multipart Content-Type with its boundary. The server re-encodes to 512×512.
export async function uploadAvatar(blob, { timeout = 60000 } = {}) {
  const ext = blob && blob.type === 'image/webp' ? 'webp' : blob && blob.type === 'image/png' ? 'png' : 'jpg';
  const form = new FormData();
  form.append('photo', blob, `avatar.${ext}`);
  const headers = { 'Accept': 'application/json', 'X-NQ-Client': CLIENT, 'X-NQ-Date': localDate() };
  const token = getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  let res;
  try {
    res = await fetch(API_BASE + '/me/avatar', { method: 'POST', headers, body: form, credentials: 'include', signal: ctrl.signal });
  } catch (e) {
    throw new ApiError(0, 'network', e && e.name === 'AbortError'
      ? 'انتهت مهلة الاتصال، حاول مرة أخرى'
      : 'تعذّر الاتصال بالخادم، تحقق من الإنترنت');
  } finally {
    clearTimeout(timer);
  }
  let json = null;
  try { json = await res.json(); } catch {}
  if (!res.ok || !json || json.ok === false) {
    const err = json && json.error;
    if (res.status === 401) window.dispatchEvent(new CustomEvent('nq-auth-expired'));
    // 413 from a proxy/host limit may come without our JSON body
    const code = (err && err.code) || (res.status === 413 ? 'avatar_too_large' : undefined);
    throw new ApiError(res.status, code, err && err.message, err && err.fields);
  }
  const user = json.data && json.data.user;
  if (user) setAuthUser(user); else await refreshAuth();
  return user || getAuthUser();
}

export async function removeAvatar() {
  const d = await api.del('/me/avatar');
  if (d && d.user) setAuthUser(d.user); else await refreshAuth();
  return (d && d.user) || getAuthUser();
}

// ─── BOOKMARKS ────────────────────────────────────────────────────────────────
const cleanBookmarks = list => (Array.isArray(list) ? list : [])
  .filter(b => b && b.surah && b.ayah)
  .map(b => ({ surah: Number(b.surah), ayah: Number(b.ayah) }));

export async function loadBookmarks() { return cleanBookmarks(await api.get('/me/bookmarks')); }
export async function addBookmark(surah, ayah) { return cleanBookmarks(await api.post('/me/bookmarks', { surah, ayah })); }
export async function removeBookmark(surah, ayah) { return cleanBookmarks(await api.del(`/me/bookmarks/${surah}/${ayah}`)); }
// Replace all — returns true/false (old shape)
export async function syncBookmarks(_userId, bookmarks) {
  try { await api.put('/me/bookmarks', { items: cleanBookmarks(bookmarks).slice(0, 2000) }); return true; }
  catch { return false; }
}

// ─── PROGRESS + READING LOG ───────────────────────────────────────────────────
export async function saveProgress(_userId, surah, ayah) {
  try { await api.put('/me/progress', { surah, ayah }); return true; } catch { return false; }
}
export async function loadProgress() { return (await api.get('/me/progress')) || null; }

// Fire-and-forget: one distinct ayah read today. Never rejects.
export function logReading(surah, ayah) {
  return api.post('/me/reading', { surah, ayah }).catch(() => null);
}

// ─── STATS ────────────────────────────────────────────────────────────────────
export async function getStats(days = 365) { return api.get(`/me/stats?days=${days}`); }
// Old shape: [{date, ayah_count}]
export async function loadStats(_userId, days = 365) {
  const s = await getStats(days);
  return (s && Array.isArray(s.days) ? s.days : []).map(d => ({ date: d.date, ayah_count: d.ayahs || 0 }));
}

// ─── NOTES ────────────────────────────────────────────────────────────────────
export async function loadNotes() {
  const list = await api.get('/me/notes');
  return Array.isArray(list) ? list : [];
}
export async function saveNote(_userId, surah, ayah, text) {
  try { await api.put(`/me/notes/${surah}/${ayah}`, { text }); return true; } catch { return false; }
}
export async function deleteNote(_userId, surah, ayah) {
  try { await api.del(`/me/notes/${surah}/${ayah}`); return true; } catch { return false; }
}

// ─── HIFZ ─────────────────────────────────────────────────────────────────────
export async function loadHifzFromCloud() { return (await api.get('/me/hifz')) || null; }
export async function syncHifzToCloud(_userId, data, updatedAt) {
  return api.put('/me/hifz', { data, updated_at: updatedAt || data?.updatedAt || new Date().toISOString() });
}

// ─── PERSONAL KHATMAT ─────────────────────────────────────────────────────────
export async function listKhatmat() { const l = await api.get('/me/khatmat'); return Array.isArray(l) ? l : []; }
export async function createKhatma(k) { return api.post('/me/khatmat', k); }
export async function updateKhatma(id, k) { return api.patch(`/me/khatmat/${enc(id)}`, k); }
export async function deleteKhatma(id) { return api.del(`/me/khatmat/${enc(id)}`); }

// ─── PUBLIC ───────────────────────────────────────────────────────────────────
export const DEFAULT_PUBLIC_SETTINGS = {
  app_name: 'نور القرآن', description: '', announcement: '', maintenance_mode: false, allow_signup: true,
  features: { hifz: true, khatma: true, khatma_group: true, leaderboard: true, ijaza: true, ai_assistant: true, notes: true, search: true, quiz: true },
  google_login: false,
};
// The admin's switches (Settings tab): fetched at start, kept on the device so they hold
// from the first frame and offline, and fetched again whenever the app or the tab comes
// back to the foreground after a few minutes — the app can stay open in the background
// for days, and a change in the dashboard has to reach it. Never rejects.
// Maintenance mode is not kept on the device: offline, the Mushaf must always open.
const PUB_LS = 'nq_public_settings';
const PUB_FRESH_MS = 3 * 60 * 1000;
let _settingsPromise = null;
let _settingsAt = 0;
const _settingsSubs = new Set();
function shapeSettings(s, loaded) {
  return {
    ...DEFAULT_PUBLIC_SETTINGS, ...(s || {}),
    features: { ...DEFAULT_PUBLIC_SETTINGS.features, ...((s && s.features) || {}) },
    loaded,
  };
}
let _settingsCache = (() => {
  try {
    const s = JSON.parse(localStorage.getItem(PUB_LS) || 'null');
    return s && typeof s === 'object' ? shapeSettings({ ...s, maintenance_mode: false }, false) : null;
  } catch { return null; }
})();
export function getPublicSettings() {
  if (_settingsPromise) return _settingsPromise;
  _settingsPromise = api.get('/settings/public')
    .then(s => {
      _settingsCache = shapeSettings(s, true);
      _settingsAt = Date.now();
      try {
        const { loaded, maintenance_mode, ...keep } = _settingsCache;   // eslint-disable-line no-unused-vars
        localStorage.setItem(PUB_LS, JSON.stringify(keep));
      } catch {}
      _settingsSubs.forEach(fn => { try { fn(_settingsCache); } catch {} });
      return _settingsCache;
    })
    .catch(() => { _settingsPromise = null; return _settingsCache || shapeSettings(null, false); });
  return _settingsPromise;
}
export function getCachedPublicSettings() { return _settingsCache; }
/** Called with the new settings each time they are fetched again. Returns the unsubscribe. */
export function onPublicSettings(fn) { _settingsSubs.add(fn); return () => _settingsSubs.delete(fn); }
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - _settingsAt < PUB_FRESH_MS) return;
    // a request already on its way (it clears itself on failure) is enough
    if (_settingsPromise && !_settingsAt) return;
    if (_settingsAt) _settingsPromise = null;
    getPublicSettings();
  });
}

export async function getBroadcasts() { const l = await api.get('/broadcasts'); return Array.isArray(l) ? l : []; }

export async function getLeaderboard(type = 'reading', period = 'all') {
  const l = await api.get(`/leaderboard?type=${enc(type)}&period=${enc(period)}`);
  return Array.isArray(l) ? l : [];
}

const VISITOR_KEY = 'nq_visitor_id';
export function getVisitorId() {
  let id = null;
  try { id = localStorage.getItem(VISITOR_KEY); } catch {}
  if (!id) {
    const buf = new Uint8Array(16);
    try { window.crypto.getRandomValues(buf); } catch { for (let i = 0; i < 16; i++) buf[i] = Math.floor(Math.random() * 256); }
    id = 'v_' + Array.from(buf, b => b.toString(16).padStart(2, '0')).join('');
    try { localStorage.setItem(VISITOR_KEY, id); } catch {}
  }
  return id;
}
// Never rejects. Throttled to one request per 8 s (the server allows 10/min):
// quick page-to-page navigation sends only the latest path, a moment later.
const PRESENCE_GAP_MS = 8000;
// Kept in sessionStorage too, so reloading pages quickly doesn't reset the throttle.
let _presenceLast = (() => { try { return Number(sessionStorage.getItem('nq_presence_at')) || 0; } catch { return 0; } })();
let _presenceTimer = null;
let _presencePath = '/';
// Where this visit came from (the dashboard's «source»): a campaign name (?utm_source=…) or the other site's
// address; nothing when typed, from a bookmark or inside the app. The server keeps it only for a new visit.
const _presenceRef = (() => {
  try {
    const utm = new URLSearchParams(window.location.search).get('utm_source');
    if (utm) return utm.slice(0, 60);
    if (document.referrer) {
      const h = new URL(document.referrer).hostname;
      if (h && h !== window.location.hostname) return h;
    }
  } catch {}
  return '';
})();
function presencePlatform() {
  try { return (window.Capacitor && window.Capacitor.getPlatform && window.Capacitor.getPlatform()) || 'web'; } catch { return 'web'; }
}
function sendPresence() {
  _presenceTimer = null;
  _presenceLast = Date.now();
  try { sessionStorage.setItem('nq_presence_at', String(_presenceLast)); } catch {}
  return api.post('/presence', { visitor_id: getVisitorId(), path: _presencePath, platform: presencePlatform(), ref: _presenceRef }).catch(() => null);
}
export function pingPresence(path) {
  _presencePath = String(path || '/').slice(0, 200);
  const wait = _presenceLast + PRESENCE_GAP_MS - Date.now();
  if (wait <= 0 && !_presenceTimer) return sendPresence();
  if (!_presenceTimer) _presenceTimer = setTimeout(sendPresence, Math.max(wait, 0));
  return Promise.resolve(null);
}

// ─── GROUP KHATMA ─────────────────────────────────────────────────────────────
export async function createGroupKhatma({ deceased_name, mode, is_public, parts }) {
  return api.post('/groups', {
    deceased_name, mode, is_public: !!is_public,
    parts: (parts || []).map(p => ({ part_index: p.part_index, label: p.label || '', assignee: p.assignee || '' })),
  });
}
export async function getMyGroupKhatmat() { const l = await api.get('/groups/mine'); return Array.isArray(l) ? l : []; }
export async function getPublicGroupKhatmat(page = 1) {
  const d = await api.get(`/groups/public?page=${page}`);
  if (Array.isArray(d)) return { items: d, page: 1, per_page: d.length, total: d.length };
  return { items: (d && d.items) || [], page: d?.page || page, per_page: d?.per_page || 50, total: d?.total || 0 };
}
export async function getGroupKhatmaByCode(code) { return api.get(`/groups/${enc(String(code).trim().toUpperCase())}`); }
export async function updateKhatmaVisibility(code, isPublic) { return api.patch(`/groups/${enc(code)}`, { is_public: !!isPublic }); }
export async function startNewRound(code) { return api.post(`/groups/${enc(code)}/new-round`); }
export async function deleteGroupKhatma(code) { return api.del(`/groups/${enc(code)}`); }
export async function leaveGroupKhatma(code) { return api.del(`/groups/${enc(code)}/membership`); }
export async function claimPart(code, partIndex, name) { return api.post(`/groups/${enc(code)}/parts/${partIndex}/claim`, { name }); }
export async function releasePart(code, partIndex) { return api.del(`/groups/${enc(code)}/parts/${partIndex}/claim`); }
export async function setPartDone(code, partIndex, done) { return api.post(`/groups/${enc(code)}/parts/${partIndex}/done`, { done: !!done }); }

// ─── SUPPORT ──────────────────────────────────────────────────────────────────
export async function listMyTickets() { const l = await api.get('/support/tickets'); return Array.isArray(l) ? l : []; }
export async function createSupportTicket({ subject, topic, body }) {
  return api.post('/support/tickets', { subject, topic: topic || subject, body: body || subject });
}
export async function listTicketMessages(ticketId, afterId) {
  const q = afterId ? `?after_id=${enc(afterId)}` : '';
  const l = await api.get(`/support/tickets/${enc(ticketId)}/messages${q}`);
  return Array.isArray(l) ? l : [];
}
export async function sendTicketMessage(ticketId, body) {
  return api.post(`/support/tickets/${enc(ticketId)}/messages`, { body });
}

// Polls messages after the last seen id. Returns a stop() function.
export function pollTicketMessages(ticketId, lastIdRef, onNew, { admin = false, intervalMs = 5000, onError } = {}) {
  let stopped = false;
  const base = admin ? '/admin/tickets' : '/support/tickets';
  async function tick() {
    if (stopped || (typeof document !== 'undefined' && document.hidden)) return;
    try {
      const after = lastIdRef.current;
      const q = after ? `?after_id=${enc(after)}` : '';
      const list = await api.get(`${base}/${enc(ticketId)}/messages${q}`);
      if (!stopped && Array.isArray(list) && list.length) onNew(list);
    } catch (e) { if (!stopped && onError) onError(e); }
  }
  const t = setInterval(tick, intervalMs);
  return () => { stopped = true; clearInterval(t); };
}

// ─── AI ───────────────────────────────────────────────────────────────────────
export async function aiChat(messages, context) {
  const msgs = (messages || [])
    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && m.content)
    .slice(-12)
    .map(m => ({ role: m.role, content: String(m.content).slice(0, 2000) }));
  const body = { messages: msgs };
  if (context) body.context = context;
  // AI replies can take longer than the default 20 s timeout.
  const d = await request('POST', '/ai/chat', body, { timeout: 60000 });
  return (d && d.reply) || '';
}
