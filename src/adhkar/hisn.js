// «حصن المسلم» كاملاً (src/data/hisn.json, scripts/build-hisn.py): 132 chapters, loaded only when the
// visitor opens that tab or searches. The admins (a sheikh) correct it from the dashboard
// (content kind 'hisn', one row per chapter: { title: {ar, en, …}, items: [{ar, count, source}] });
// those rows are merged over the bundled copy, the same as the prophets' stories and the quizzes.
import { useEffect, useMemo, useState } from 'react';
import { useRemoteContent } from '../content/remoteContent';
import { normalizeArabic } from '../arabic';
import { num } from '../l10n';

export const HISN_GROUPS = {
  day: { name: 'الاستيقاظ واللباس والبيت', icon: 'sun' },
  prayer: { name: 'المسجد والأذان والصلاة', icon: 'mosque' },
  night: { name: 'الصباح والمساء والنوم', icon: 'moon' },
  hardship: { name: 'الهم والكرب والشدائد', icon: 'shield' },
  family: { name: 'الأولاد والمرض والعزاء', icon: 'users' },
  nature: { name: 'الريح والمطر والهلال', icon: 'star' },
  food: { name: 'الطعام والصيام', icon: 'home' },
  people: { name: 'المجالس والمعاملات والآداب', icon: 'heart' },
  travel: { name: 'السفر', icon: 'compass' },
  hajj: { name: 'الحج والعمرة', icon: 'pin' },
  virtue: { name: 'فضل الذكر والاستغفار', icon: 'star' },
  added: { name: 'أبواب مضافة', icon: 'plus' },
};

let dataP = null;
export function loadHisn() {
  if (!dataP) dataP = import('../data/hisn.json').then(m => m.default || m).catch((e) => { dataP = null; throw e; });
  return dataP;
}

/** A chapter's title in the reader's language (Arabic when it has none). */
export function hisnTitle(ch, lang) {
  const t = ch && ch.title;
  if (!t) return '';
  if (typeof t === 'string') return t;
  return (lang !== 'ar' && t[lang]) || t.ar || '';
}

/**
 * → null while loading, else { groups: [{ id, chapters: [chapter] }], chapters: [chapter], byId }
 * chapter = { id: '27', n: 27, title, items: [{ ar, count, source }] }
 */
export function useHisn(enabled) {
  const [data, setData] = useState(null);
  useEffect(() => {
    if (!enabled || data) return undefined;
    let alive = true;
    loadHisn().then(d => { if (alive) setData(d); }).catch(() => {});
    return () => { alive = false; };
  }, [enabled, data]);
  const bundled = useMemo(() => (data ? data.chapters.map(c => ({ ...c, id: String(c.n) })) : null), [data]);
  const merged = useRemoteContent('hisn', bundled);
  return useMemo(() => {
    if (!merged || !data) return null;
    const chapters = merged
      .filter(c => c && Array.isArray(c.items) && c.items.some(x => x && x.ar))
      .map(c => ({ ...c, n: Number(c.n) || Number(c.id) || 0 }));
    const byId = new Map(chapters.map(c => [String(c.id), c]));
    const used = new Set();
    const groups = data.groups.map(g => ({
      id: g.id,
      chapters: g.chapters.map(n => { used.add(String(n)); return byId.get(String(n)); }).filter(Boolean),
    }));
    const extra = chapters.filter(c => !used.has(String(c.id)));
    if (extra.length) groups.push({ id: 'added', chapters: extra });
    return { groups: groups.filter(g => g.chapters.length), chapters, byId };
  }, [merged, data]);
}

/** The chapter's adhkar as the cards of the adhkar page expect them. */
export function hisnCards(ch, lang) {
  const title = hisnTitle(ch, lang);
  const many = ch.items.length > 1;
  return ch.items.filter(x => x && x.ar).map((x, i) => ({
    id: `h${ch.id}-${i + 1}`,
    name: many ? `${title} · ${num(i + 1, lang)}` : title,
    count: Number(x.count) > 0 ? Number(x.count) : 1,
    ar: x.ar,
    source: x.source || '',
    hisn: ch.id,
    cat: 'hisn',
  }));
}

/** Search text per chapter (Arabic, without marks) + its titles in every language. */
export function hisnSearchIndex(h) {
  if (!h) return [];
  return h.chapters.map(ch => ({
    ch,
    titles: Object.values(typeof ch.title === 'object' ? ch.title : { ar: ch.title }).join(' ').toLocaleLowerCase(),
    items: ch.items.map(x => normalizeArabic(String((x && x.ar) || '')).replace(/\s+/g, ' ')),
    titleAr: normalizeArabic(hisnTitle(ch, 'ar')),
  }));
}
