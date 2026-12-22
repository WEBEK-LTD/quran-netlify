// ─── Quiz banks: lazy loaders ────────────────────────────────────────────────
// Each file is its own chunk, so the main bundle never carries the questions; a game
// loads only its audience's bank (and the stories/pairs for the kids' games).
// للمراجعة: see common.js — the bank must be reviewed before it is published.
import { generatedAdults, generatedKids } from './generated.js';

const FILES = {
  kids: [
    () => import('./kids-1.js'), () => import('./kids-2.js'),
    () => import('./kids-x-pillars.js'), () => import('./kids-x-prophets.js'), () => import('./kids-x-quran.js'),
    () => import('./kids-x-adhkar.js'), () => import('./kids-x-manners.js'), () => import('./kids-x-seerah.js'),
  ],
  adults: [
    () => import('./adults-quran.js'), () => import('./adults-seerah.js'), () => import('./adults-prophets.js'),
    () => import('./adults-aqeedah.js'), () => import('./adults-fiqh.js'), () => import('./adults-hadith.js'),
    () => import('./adults-sahaba.js'), () => import('./adults-history.js'),
    () => import('./adults-x-quran-hadith.js'), () => import('./adults-x-seerah-sahaba.js'),
    () => import('./adults-x-prophets-history.js'), () => import('./adults-x-aqeedah-fiqh.js'),
  ],
};

const cache = {};

/** The questions bundled with the site/app for an audience ('kids' | 'adults'). */
export function loadBundled(audience) {
  if (!cache[audience]) {
    cache[audience] = Promise.all((FILES[audience] || []).map(f => f()))
      .then(mods => {
        const list = mods.flatMap(m => m.default || []);
        if (audience === 'adults') list.push(...generatedAdults());
        if (audience === 'kids') list.push(...generatedKids());
        return list.map(q => ({ ...q, reviewed: false }));
      })
      .catch(e => { delete cache[audience]; throw e; });
  }
  return cache[audience];
}

/** «رتّب القصة» stories and «وصّل» pairs (kids). */
export function loadKidsGames() {
  return import('./stories.js');
}
