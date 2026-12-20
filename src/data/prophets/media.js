// ─── Stories of the prophets — audio, videos and pictures (bundled links) ─────
// media.json was built from verified sources (each audio URL answered 200/206 with an audio
// content type; YouTube ids checked with oEmbed; Wikimedia Commons file pages read for author and
// licence). The app streams / embeds / hotlinks them from where they are hosted; nothing is copied.
// The admin dashboard (content kind 'story_media') overrides any item without an app update, and
// api/tools/check-stories.php re-checks every audio link.
//
// Item: { id, audio: { awadi: [ep], suwaidan: [ep] }, videos: [{ id, narrator, title }],
//         image: { thumb, page, author, license, licenseUrl, title } | null }
// ep:   { title, url, duration (s), src: 'archive' | 'islamweb' | other, page }
import raw from './media.json';

// Narration used with written permission from both narrators (the owner holds it).
export const NARRATORS = [
  { id: 'awadi', name: 'الشيخ نبيل العوضي', short: 'نبيل العوضي', credit: 'بإذن من الشيخ نبيل العوضي' },
  { id: 'suwaidan', name: 'الدكتور طارق السويدان', short: 'طارق السويدان', credit: 'بإذن من الدكتور طارق السويدان' },
];

export const SOURCES = {
  archive: 'أرشيف الإنترنت (archive.org)',
  islamweb: 'إسلام ويب',
};

/** Hostname of a link, for a source shown that is not one of SOURCES. */
export function sourceName(ep) {
  if (!ep) return '';
  if (SOURCES[ep.src]) return SOURCES[ep.src];
  try { return new URL(ep.page || ep.url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

export const BUNDLED_MEDIA = raw.items.map((m) => ({ ...m, reviewed: false }));

const list = (v) => (Array.isArray(v) ? v.filter((e) => e && typeof e.url === 'string' && e.url.startsWith('https://')) : []);

/** Episodes of one narrator (only https links). */
export function episodes(media, narrator) {
  return list(media && media.audio && media.audio[narrator]);
}

export function hasAudio(media) {
  return !!media && NARRATORS.some((n) => episodes(media, n.id).length > 0);
}

export function videosOf(media) {
  return media && Array.isArray(media.videos) ? media.videos.filter((v) => v && /^[A-Za-z0-9_-]{11}$/.test(v.id || '')) : [];
}
