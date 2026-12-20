// Shared by the list and the story page: the merged data (bundled texts and links, overridden by
// the admins' edits from /v1/content/stories and /v1/content/story_media) and small text helpers.
import { useMemo } from 'react';
import STORIES from '../../data/prophets/stories';
import { BUNDLED_MEDIA } from '../../data/prophets/media';
import { useRemoteContent } from '../../content/remoteContent';

export const SITE = 'https://nuralquran.net';
export const storyPath = (id) => `/prophets/${encodeURIComponent(id)}`;

/** Text of a field in the UI language: the language → English → Arabic. Plain strings pass through. */
export function pick(v, lang) {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  return v[lang] || v.en || v.ar || '';
}

/** Lessons list in the UI language (same fallback as pick). */
export function pickList(v, lang) {
  if (!v) return [];
  if (Array.isArray(v)) return v.filter(Boolean);
  const l = (Array.isArray(v[lang]) && v[lang].length ? v[lang] : null) || (Array.isArray(v.en) && v.en.length ? v.en : null) || v.ar || [];
  return Array.isArray(l) ? l.filter((x) => typeof x === 'string' && x.trim()) : [];
}

/** The full story body exists in Arabic and English; other languages read the English text. */
export const bodyLang = (lang) => (lang === 'ar' ? 'ar' : 'en');

/** «عليه السلام» / «ﷺ» after a prophet's name. */
export function honorific(id, tr) {
  if (id === 'muhammad') return 'ﷺ';
  return tr('عليه السلام');
}

const valid = (s) => s && s.id && s.name && (typeof s.name === 'string' || s.name.ar || s.name.en);

/** Stories in chronological order, each with its media ({ audio, videos, image } or null). */
export function useProphets() {
  const stories = useRemoteContent('stories', STORIES);
  const media = useRemoteContent('story_media', BUNDLED_MEDIA);
  return useMemo(() => {
    const byId = new Map(media.map((m) => [String(m.id), m]));
    return stories
      .filter(valid)
      .map((s, i) => ({ ...s, _i: i, media: byId.get(String(s.id)) || null }))
      .sort((a, b) => (Number(a.order) || 999) - (Number(b.order) || 999) || a._i - b._i);
  }, [stories, media]);
}

/** mm:ss or h:mm:ss with the language's digits. */
export function clock(sec, num) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const t = h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
  return num ? num(t) : t;
}

/** Leaving the section (not moving between stories) stops the story audio. */
export function stopWhenLeaving(player) {
  setTimeout(() => {
    try { if (!window.location.pathname.startsWith('/prophets')) player.stop(); } catch {}
  }, 0);
}
