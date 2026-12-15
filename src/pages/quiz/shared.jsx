// ─── Quiz: shared pieces (text, options, sources, ornaments) ────────────────
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { num, surahName } from '../../l10n';
import { LANGS, BOOKS, REFS, PROPHETS, COMPANIONS } from '../../data/quiz/common';
import { reducedMotion } from '../../quiz/fx';
import { Icon } from '../../components/ornaments/Ornaments';
import styles from '../QuizPage.module.css';

export const li = lang => Math.max(0, LANGS.indexOf(lang));
/** A [ar, en, tr, fr, ur, id] tuple in the reader's language (Arabic when missing). */
export const pickText = (t, lang) => (Array.isArray(t) ? (t[li(lang)] || t[0] || '') : String(t ?? ''));

// Category names (Arabic source strings, translated in src/locales/quiz.js).
export const CAT_LABEL = {
  pillars: 'أركان الإسلام والإيمان', prophets: 'قصص الأنبياء', quran: 'القرآن الكريم', adhkar: 'الأذكار',
  manners: 'الآداب والأخلاق', seerah: 'السيرة النبوية', aqeedah: 'العقيدة', fiqh: 'الفقه والعبادات',
  hadith: 'الحديث الشريف', sahaba: 'الصحابة', history: 'التاريخ الإسلامي',
};
export const CAT_ICON = {
  pillars: 'mosque', prophets: 'scroll', quran: 'book', adhkar: 'beads', manners: 'heart', seerah: 'moon',
  aqeedah: 'star', fiqh: 'compass', hadith: 'doc', sahaba: 'users', history: 'calendar',
};
export const LEVEL_LABEL = { 1: 'سهل', 2: 'متوسط', 3: 'متقدم' };

/** Text with ﴿Quran quotes﴾ kept in Arabic script, right-to-left, in the Quran font. */
export function Rich({ text }) {
  const parts = String(text || '').split(/(﴿[^﴾]*﴾)/);
  return parts.map((p, i) => (p.startsWith('﴿')
    ? <span key={i} className={styles.qq} lang="ar" dir="rtl">{p}</span>
    : <span key={i}>{p}</span>));
}

/** One option in the reader's language. */
export function optionText(o, tr) {
  const lang = tr.lang;
  if (Array.isArray(o)) return pickText(o, lang);
  if (!o || typeof o !== 'object') return '';
  if ('tf' in o) return o.tf ? tr('صح') : tr('خطأ');
  if ('n' in o) return num(o.n, lang);
  if ('s' in o) return tr('سورة {s}', { s: surahName(o.s, lang) });
  if ('p' in o) return pickText(PROPHETS[o.p], lang);
  if ('c' in o) return pickText(COMPANIONS[o.c], lang);
  return '';
}

/** The question prompt (a «pick» question has the generic prompt). */
export function promptText(q, tr) {
  return q.type === 'pick' || !q.q ? tr('اختر العبارة الصحيحة') : pickText(q.q, tr.lang);
}

/** Source line: a Quran reference links to the reader at that ayah. */
export function SourceLine({ src, tr }) {
  if (!src) return null;
  const lang = tr.lang;
  if (src.k === 'q') {
    const label = `${tr('سورة {s}', { s: surahName(src.s, lang) })} ${num(src.a, lang)}${src.b ? '–' + num(src.b, lang) : ''}`;
    return (
      <span className={styles.src}>
        <span className={styles.srcK}>{tr('المصدر')}:</span>{' '}
        <Link to={`/reader?surah=${src.s}&ayah=${src.a}`}>{label}</Link>
        {src.gen ? <> · {tr('بيانات مصحف المدينة')}</> : null}
      </span>
    );
  }
  let label = '';
  if (src.k === 'h') label = `${pickText(BOOKS[src.book], lang)} ${num(src.n, lang)}`;
  else if (src.k === 'r') label = src.ref ? pickText(REFS[src.ref], lang) : pickText(src.t, lang);
  return <span className={styles.src}><span className={styles.srcK}>{tr('المصدر')}:</span> {label}</span>;
}

// The site's 8-point star (as in the sprite), drawn here so it can be filled in gold.
const STAR8 = 'M8.5 8.5h23v23h-23z M20 3.7 36.3 20 20 36.3 3.7 20z';
const Star8 = ({ className }) => <path d={STAR8} transform="translate(-48 -48) scale(2.4)" className={className} />;

/** 1–3 stars, revealed one after another. */
export function Stars({ n, size = 34, reveal = true }) {
  return (
    <span className={`${styles.stars} ${reveal ? styles.starsReveal : ''}`} role="img" aria-label={`${n}/3`}>
      {[0, 1, 2].map(i => (
        <svg key={i} viewBox="-50 -50 100 100" width={size} height={size} className={i < n ? styles.starOn : styles.starOff} style={{ '--i': i }} aria-hidden="true">
          <Star8 />
        </svg>
      ))}
    </span>
  );
}

/** A number that counts up to its value (jumps when motion is reduced). */
export function CountUp({ value, className }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value || reducedMotion()) { setShown(value); from.current = value; return undefined; }
    let raf = 0; const t0 = performance.now(); const dur = 600;
    const step = t => {
      const k = Math.min(1, (t - t0) / dur);
      const e = 1 - Math.pow(1 - k, 3);
      setShown(Math.round(start + (value - start) * e));
      if (k < 1) raf = requestAnimationFrame(step); else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); from.current = value; };
  }, [value]);
  return <span className={className}>{num(shown)}</span>;
}

/** Countdown ring (fraction 1 → 0). */
export function Ring({ frac, label, warn }) {
  const R = 22, C = 2 * Math.PI * R;
  return (
    <span className={`${styles.ring} ${warn ? styles.ringWarn : ''}`}>
      <svg viewBox="0 0 52 52" aria-hidden="true">
        <circle cx="26" cy="26" r={R} className={styles.ringTrack} />
        <circle cx="26" cy="26" r={R} className={styles.ringFill} strokeDasharray={C} strokeDashoffset={C * (1 - Math.max(0, Math.min(1, frac)))} />
      </svg>
      <b>{label}</b>
    </span>
  );
}

/** Hearts for survival mode. */
export function Hearts({ left, total = 3, tr }) {
  return (
    <span className={styles.hearts} role="img" aria-label={tr('المحاولات المتبقية: {n}', { n: num(left) })}>
      {Array.from({ length: total }, (_, i) => (
        <svg key={i} viewBox="0 0 24 24" className={i < left ? styles.heartOn : styles.heartOff} aria-hidden="true">
          <path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2.1 0 3.5 1.1 4.3 2.4.8-1.3 2.2-2.4 4.3-2.4 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21z" />
        </svg>
      ))}
    </span>
  );
}

/** A hanging lantern drawn in SVG, swaying gently (a still image when motion is reduced). */
export function Lantern({ className = '' }) {
  return (
    <svg className={`${styles.lantern} ${className}`} viewBox="0 0 120 220" aria-hidden="true">
      <defs>
        <radialGradient id="qzGlow" cx="50%" cy="60%" r="50%">
          <stop offset="0" stopColor="var(--gold2)" stopOpacity=".9" />
          <stop offset="1" stopColor="var(--gold)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g className={styles.lanternSway}>
        <line x1="60" y1="0" x2="60" y2="34" stroke="var(--gold)" strokeWidth="1.5" />
        <circle cx="60" cy="38" r="5" fill="none" stroke="var(--gold)" strokeWidth="2" />
        <path d="M38 52 L60 42 L82 52 Z" fill="var(--gold)" opacity=".85" />
        <rect x="36" y="52" width="48" height="6" rx="2" fill="var(--gold-deep)" />
        <ellipse cx="60" cy="112" rx="40" ry="46" fill="url(#qzGlow)" className={styles.lanternLight} />
        <path d="M40 58 L80 58 L88 120 L80 160 L40 160 L32 120 Z" fill="var(--surface)" stroke="var(--gold)" strokeWidth="2" />
        <path d="M60 58 L60 160 M40 58 L32 120 L40 160 M80 58 L88 120 L80 160 M32 120 L88 120" stroke="var(--gold)" strokeWidth="1" opacity=".6" fill="none" />
        <use href="#nq-star8" x="46" y="94" width="28" height="28" className={styles.lanternStar} />
        <rect x="40" y="160" width="40" height="7" rx="2" fill="var(--gold-deep)" />
        <path d="M46 167 L74 167 L60 186 Z" fill="var(--gold)" opacity=".85" />
        <line x1="60" y1="186" x2="60" y2="200" stroke="var(--gold)" strokeWidth="1.5" />
        <circle cx="60" cy="204" r="3" fill="var(--gold)" />
      </g>
    </svg>
  );
}

/** A badge medal (8-point star with an icon). */
export function Medal({ icon, on, size = 64 }) {
  return (
    <svg className={`${styles.medal} ${on ? styles.medalOn : ''}`} viewBox="-50 -50 100 100" width={size} height={size} aria-hidden="true">
      <Star8 className={styles.medalBack} />
      <circle r="25" className={styles.medalDisc} />
      <use href={`#nq-i-${icon}`} x="-15" y="-15" width="30" height="30" className={styles.medalIco} />
    </svg>
  );
}

/** A chevron pointing the way the text reads (right in LTR, left in RTL). */
export function Fwd({ tr }) {
  return <Icon name="back" style={tr.dir === 'rtl' ? { transform: 'scaleX(-1)' } : undefined} />;
}
