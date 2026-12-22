// «من أين، وبأي جهاز»: country / city, web · iPhone · Android, device and the page — shared by the members
// and visitors tabs. Country and city come from the server's own database (DB-IP), never from the person's address.
import { Icon } from '../../components/ornaments/Ornaments';
import { styles } from './shared';

let _regions = null;
export function countryName(code) {
  if (!code) return '';
  try {
    if (!_regions) _regions = new Intl.DisplayNames(['ar'], { type: 'region' });
    return _regions.of(code) || code;
  } catch { return code; }
}

/** 🇪🇬 from 'EG'. */
export function flag(code) {
  if (!/^[A-Z]{2}$/.test(code || '')) return '';
  return String.fromCodePoint(...[...code].map(c => 0x1F1E6 + c.charCodeAt(0) - 65));
}

export const PLATFORMS = {
  web:     { label: 'الموقع',  icon: 'globe' },
  ios:     { label: 'آيفون',   icon: 'phone' },
  android: { label: 'أندرويد', icon: 'phone' },
};

export function Place({ country, city, empty = '—' }) {
  if (!country) return <span className={styles.faint}>{empty}</span>;
  return (
    <span className={styles.place} title={[city, countryName(country)].filter(Boolean).join('، ')}>
      <span aria-hidden="true">{flag(country)}</span>
      <span>{city ? <><bdi>{city}</bdi>، </> : null}{countryName(country)}</span>
    </span>
  );
}

export function Platform({ platform, device }) {
  const p = PLATFORMS[platform];
  if (!p && !device) return <span className={styles.faint}>—</span>;
  return (
    <span className={styles.platform}>
      {p && <span className={`${styles.platTag} ${styles['plat_' + platform] || ''}`}><Icon name={p.icon}/>{p.label}</span>}
      {device && <bdi className={styles.faint}>{device}</bdi>}
    </span>
  );
}

const PAGE_NAMES = {
  '': 'الرئيسية', reader: 'المصحف', listen: 'الاستماع', adhkar: 'الأذكار', hifz: 'الحفظ', khatma: 'الختمة',
  'khatma-group': 'الختمة الجماعية', 'prayer-times': 'مواقيت الصلاة', qibla: 'القبلة', radio: 'الإذاعة', tafsir: 'التفسير',
  search: 'البحث', hadith: 'الحديث', prophets: 'قصص الأنبياء', quiz: 'المسابقات', tasbih: 'السبحة', recite: 'سمّع لنفسك',
  dashboard: 'لوحتي', report: 'التقرير الشهري', favorites: 'المفضلة', notes: 'الملاحظات', settings: 'الإعدادات',
  login: 'الدخول', signup: 'إنشاء حساب', support: 'الدعم', help: 'المساعدة', docs: 'الدليل', privacy: 'الخصوصية',
  terms: 'الشروط', 'daily-ayah': 'آية اليوم', leaderboard: 'المتصدرون', ijaza: 'الإجازة', tadhkira: 'التذكرة',
  admin: 'لوحة التحكم', 'delete-data': 'حذف البيانات', 'child-safety': 'سلامة الأطفال',
};

/** «المصحف» + the path, for a page address like /reader or /prophets/3. */
export function PageName({ path }) {
  const seg = String(path || '/').split(/[/?#]/)[1] || '';
  const name = PAGE_NAMES[seg];
  return (
    <span className={styles.pageName}>
      {name && <span>{name}</span>}
      <bdi dir="ltr" className={styles.faint}>{path || '/'}</bdi>
    </span>
  );
}

const SOURCE_NAMES = { google: 'Google', bing: 'Bing', facebook: 'Facebook', instagram: 'Instagram', x: 'X', youtube: 'YouTube',
  whatsapp: 'WhatsApp', 't.me': 'Telegram', tiktok: 'TikTok', duckduckgo: 'DuckDuckGo', yandex: 'Yandex', linkedin: 'LinkedIn',
  reddit: 'Reddit', snapchat: 'Snapchat', pinterest: 'Pinterest' };
export function sourceName(src) {
  if (!src) return 'مباشر';
  return SOURCE_NAMES[src] || src;
}

/** The credit the database's licence asks for, on every page that shows its results. */
export function GeoCredit() {
  return (
    <p className={styles.geoCredit}>
      الدولة والمدينة تقريبيتان، من <a href="https://db-ip.com" target="_blank" rel="noopener noreferrer" dir="ltr">IP Geolocation by DB-IP</a>،
      ولا يُحفظ عنوان IP نفسه.
    </p>
  );
}
