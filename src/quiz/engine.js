// ─── Quiz engine: rounds, scoring, progress and badges ──────────────────────
// Pure functions (tested in scripts/test-quiz.mjs) plus the progress kept on the
// device. Points stay local: the site's leaderboard only ranks reading, hifz and
// khatma, so quiz scores are not sent anywhere.

// ── dates ──
export function localDay(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function dayNumber(s) {
  const [y, m, d] = String(s).split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

// ── deterministic randomness ──
export function hash32(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffle(arr, rand = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** The daily challenge: the same n questions for everyone on that date, whatever the bank order. */
export function dailySet(bank, dateStr, n = 5) {
  const ranked = bank.filter(q => q && q.id)
    .map(q => ({ q, h: hash32(`${dateStr}|${q.id}`) }))
    .sort((x, y) => x.h - y.h || (x.q.id < y.q.id ? -1 : 1));
  // easier questions first, so the day's set ramps up
  return ranked.slice(0, n).map(r => r.q).sort((a, b) => (a.level - b.level) || (hash32(dateStr + a.id) - hash32(dateStr + b.id)));
}

// ── scoring ──
export const BASE_POINTS = 100;
export const SPEED_POINTS = 50;
/** ×1 → ×3 in steps of ½ for every two correct answers in a row. */
export function comboMultiplier(combo) {
  return 1 + Math.min(4, Math.floor(Math.max(0, combo) / 2)) * 0.5;
}
/** Points for one answer: wrong → 0; level adds a quarter per step; a timed answer earns up to +50 for speed. */
export function pointsFor({ correct, combo = 0, timeFrac = 0, timed = false, level = 1 }) {
  if (!correct) return 0;
  const base = BASE_POINTS * (1 + (Math.max(1, level) - 1) * 0.25);
  const speed = timed ? Math.round(SPEED_POINTS * Math.max(0, Math.min(1, timeFrac))) : 0;
  return Math.round((base + speed) * comboMultiplier(combo));
}
/** 0–3 stars from the share of right answers. */
export function starsFor(correct, total) {
  if (!total || correct <= 0) return 0;
  const r = correct / total;
  return r >= 0.9 ? 3 : r >= 0.6 ? 2 : 1;
}
/** The daily streak after playing on `today`: consecutive days add one, a gap starts again at 1. */
export function nextStreak(prev, today) {
  const p = prev || {};
  if (p.last === today) return { last: today, n: p.n || 1 };
  const gap = p.last ? dayNumber(today) - dayNumber(p.last) : NaN;
  return { last: today, n: gap === 1 ? (p.n || 0) + 1 : 1 };
}

// ── rounds ──
export const MODES = {
  time: { n: 10, seconds: { kids: 25, adults: 20 } },
  survival: { lives: 3 },
  category: { n: 10 },
  daily: { n: 5 },
};

/** Options in a fresh order (true/false keeps true first). → array of option indexes. */
export function optionOrder(q, rand = Math.random) {
  const idx = q.o.map((_, i) => i);
  return q.type === 'tf' ? idx : shuffle(idx, rand);
}

/** n questions for a round: optional category / max level, easier first. Questions in `seen`
 *  (ids asked before on this device) come only once every other question of the pool has been asked. */
export function pickRound(bank, { n = 10, cat = null, level = null, maxLevel = null, rand = Math.random, seen = null } = {}) {
  let pool = bank.filter(q => (!cat || q.cat === cat) && (level == null || q.level === level) && (maxLevel == null || q.level <= maxLevel));
  if (pool.length < n && level != null) pool = bank.filter(q => (!cat || q.cat === cat) && q.level <= level);
  const fresh = seen ? shuffle(pool.filter(q => !seen.has(q.id)), rand) : shuffle(pool, rand);
  const again = seen ? shuffle(pool.filter(q => seen.has(q.id)), rand) : [];
  return [...fresh, ...again].slice(0, n).sort((a, b) => a.level - b.level);
}

// ── questions already asked on this device (so a round brings new ones) ──
const SEEN_KEY = 'nq_quiz_seen_v1';
const SEEN_MAX = 4000;
/** → Set of question ids asked before for an audience. */
export function loadSeen(aud) {
  try { return new Set((JSON.parse(localStorage.getItem(SEEN_KEY) || '{}')[aud]) || []); } catch { return new Set(); }
}
/** Remember the questions of a round. When every question of a pool has been asked, that pool starts
 *  over: the ids of the pool are forgotten (pool = the questions the round could have drawn from). */
export function markSeen(aud, ids, pool = null) {
  try {
    const all = JSON.parse(localStorage.getItem(SEEN_KEY) || '{}');
    let list = (all[aud] || []).filter(id => !ids.includes(id));
    list.push(...ids);
    if (pool && pool.length && pool.every(id => list.includes(id))) {
      const drop = new Set(pool);
      list = list.filter(id => !drop.has(id));
    }
    all[aud] = list.slice(-SEEN_MAX);
    localStorage.setItem(SEEN_KEY, JSON.stringify(all));
  } catch {}
}
/** Survival: the whole bank, easy levels first, shuffled within each level. */
export function survivalQueue(bank, rand = Math.random) {
  const levels = [...new Set(bank.map(q => q.level))].sort();
  return levels.flatMap(l => shuffle(bank.filter(q => q.level === l), rand));
}

// ── progress on the device ──
const KEY = 'nq_quiz_v1';
const EMPTY = () => ({ rounds: 0, points: 0, answered: 0, correct: 0, bestCombo: 0, best: {}, mastery: {}, unlocked: {}, daily: { last: null, n: 0, played: {} }, stories: 0, badges: {}, perfect: 0, survivalBest: 0 });

export function loadProgress() {
  try { return { ...EMPTY(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return EMPTY(); }
}
export function saveProgress(p) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch {}
}
export function resetProgress() {
  try { localStorage.removeItem(KEY); } catch {}
  return EMPTY();
}

/** Highest level unlocked for a category (level 1 is always open). */
export function unlockedLevel(p, aud, cat) {
  return Math.max(1, ((p.unlocked || {})[aud] || {})[cat] || 1);
}
/** Share of right answers in a category, 0–100 (null before any answer). */
export function masteryOf(p, aud, cat) {
  const m = ((p.mastery || {})[aud] || {})[cat];
  return m && m.seen ? Math.round((100 * m.right) / m.seen) : null;
}

/**
 * Record a finished round. answers: [{ q, ok }]. Returns { progress, newBadges, unlocked }.
 * Category mode: 2 stars or more on a level opens the next one.
 */
export function recordRound(prev, { aud, mode, cat = null, level = null, answers = [], score = 0, stars = 0, bestCombo = 0, maxLevel = 3, story = false, today = localDay() }) {
  const p = JSON.parse(JSON.stringify(prev || EMPTY()));
  p.rounds += 1;
  p.points += score;
  p.bestCombo = Math.max(p.bestCombo || 0, bestCombo);
  for (const { q, ok } of answers) {
    if (!q || !q.cat) continue;
    p.answered += 1; if (ok) p.correct += 1;
    const m = ((p.mastery[aud] ||= {})[q.cat] ||= { seen: 0, right: 0 });
    m.seen += 1; if (ok) m.right += 1;
  }
  const bestKey = `${aud}:${mode}${cat ? ':' + cat : ''}${level ? ':' + level : ''}`;
  p.best[bestKey] = Math.max(p.best[bestKey] || 0, score);
  let unlocked = null;
  if (mode === 'category' && cat && level && stars >= 2 && level < maxLevel) {
    const cur = unlockedLevel(p, aud, cat);
    if (level + 1 > cur) { (p.unlocked[aud] ||= {})[cat] = level + 1; unlocked = level + 1; }
  }
  if (mode === 'daily') {
    p.daily = { ...nextStreak(p.daily, today), played: { ...(p.daily.played || {}), [`${aud}:${today}`]: score } };
  }
  if (mode === 'survival') p.survivalBest = Math.max(p.survivalBest || 0, answers.filter(a => a.ok).length);
  if (answers.length >= 10 && answers.every(a => a.ok)) p.perfect = (p.perfect || 0) + 1;
  if (story) p.stories = (p.stories || 0) + 1;
  const newBadges = [];
  for (const b of BADGES) {
    if (!p.badges[b.id] && b.test(p)) { p.badges[b.id] = today; newBadges.push(b); }
  }
  return { progress: p, newBadges, unlocked };
}

const mast = (p, cat, min = 15, pct = 80) => ['kids', 'adults'].some(a => {
  const m = ((p.mastery || {})[a] || {})[cat];
  return m && m.seen >= min && (100 * m.right) / m.seen >= pct;
});

// Badges: drawn in CSS/SVG on the page; titles are Arabic source strings (src/locales/quiz.js).
export const BADGES = [
  { id: 'first', icon: 'star', title: 'البداية المباركة', desc: 'أنهيت أول جولة', test: p => p.rounds >= 1 },
  { id: 'hafiz', icon: 'book', title: 'حافظ السور', desc: 'إتقان ٨٠٪ في أسئلة القرآن', test: p => mast(p, 'quran') },
  { id: 'seerah', icon: 'mosque', title: 'عالم السيرة', desc: 'إتقان ٨٠٪ في أسئلة السيرة', test: p => mast(p, 'seerah') },
  { id: 'prophets', icon: 'scroll', title: 'راوي قصص الأنبياء', desc: 'إتقان ٨٠٪ في قصص الأنبياء', test: p => mast(p, 'prophets') },
  { id: 'perfect', icon: 'check', title: 'العلامة الكاملة', desc: 'عشر إجابات صحيحة في جولة', test: p => (p.perfect || 0) >= 1 },
  { id: 'flame', icon: 'live', title: 'الشعلة المتقدة', desc: 'ثماني إجابات صحيحة متتالية', test: p => (p.bestCombo || 0) >= 8 },
  { id: 'streak', icon: 'calendar', title: 'المواظب', desc: 'سبعة أيام متتالية في التحدي اليومي', test: p => (p.daily?.n || 0) >= 7 },
  { id: 'survivor', icon: 'heart', title: 'الصامد', desc: 'خمس عشرة إجابة في وضع البقاء', test: p => (p.survivalBest || 0) >= 15 },
  { id: 'stories', icon: 'list', title: 'الحكّاء', desc: 'رتّبت خمس قصص', test: p => (p.stories || 0) >= 5 },
  { id: 'thousand', icon: 'trophy', title: 'جامع النقاط', desc: 'خمسة آلاف نقطة', test: p => (p.points || 0) >= 5000 },
];
