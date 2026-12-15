// ─── Cities a prayer widget can be set to (besides the prayer page's own city) ──
// Long-press a prayer widget → Edit → City. The list goes to the widgets inside the snapshot
// (src/native/widgets.js → cities), each city with its own calculation method, so the widget
// works out the times by itself (the same formulas as src/praytimes.js).
// [id, Arabic name, English name, lat, lon, IANA zone, aladhan method id]
export const WIDGET_CITIES = [
  ['makkah', 'مكة المكرمة', 'Makkah', 21.4225, 39.8262, 'Asia/Riyadh', '4'],
  ['madinah', 'المدينة المنورة', 'Madinah', 24.4672, 39.6111, 'Asia/Riyadh', '4'],
  ['riyadh', 'الرياض', 'Riyadh', 24.7136, 46.6753, 'Asia/Riyadh', '4'],
  ['jeddah', 'جدة', 'Jeddah', 21.4858, 39.1925, 'Asia/Riyadh', '4'],
  ['dammam', 'الدمام', 'Dammam', 26.4207, 50.0888, 'Asia/Riyadh', '4'],
  ['cairo', 'القاهرة', 'Cairo', 30.0444, 31.2357, 'Africa/Cairo', '5'],
  ['alexandria', 'الإسكندرية', 'Alexandria', 31.2001, 29.9187, 'Africa/Cairo', '5'],
  ['aswan', 'أسوان', 'Aswan', 24.0889, 32.8998, 'Africa/Cairo', '5'],
  ['quds', 'القدس', 'Jerusalem', 31.7683, 35.2137, 'Asia/Jerusalem', '3'],
  ['gaza', 'غزة', 'Gaza', 31.5017, 34.4668, 'Asia/Gaza', '3'],
  ['amman', 'عمّان', 'Amman', 31.9539, 35.9106, 'Asia/Amman', '23'],
  ['damascus', 'دمشق', 'Damascus', 33.5138, 36.2765, 'Asia/Damascus', '3'],
  ['beirut', 'بيروت', 'Beirut', 33.8938, 35.5018, 'Asia/Beirut', '3'],
  ['baghdad', 'بغداد', 'Baghdad', 33.3152, 44.3661, 'Asia/Baghdad', '3'],
  ['kuwait', 'الكويت', 'Kuwait City', 29.3759, 47.9774, 'Asia/Kuwait', '9'],
  ['doha', 'الدوحة', 'Doha', 25.2854, 51.531, 'Asia/Qatar', '10'],
  ['manama', 'المنامة', 'Manama', 26.2285, 50.586, 'Asia/Bahrain', '8'],
  ['dubai', 'دبي', 'Dubai', 25.2048, 55.2708, 'Asia/Dubai', '16'],
  ['abudhabi', 'أبوظبي', 'Abu Dhabi', 24.4539, 54.3773, 'Asia/Dubai', '16'],
  ['muscat', 'مسقط', 'Muscat', 23.588, 58.3829, 'Asia/Muscat', '8'],
  ['sanaa', 'صنعاء', "Sana'a", 15.3694, 44.191, 'Asia/Aden', '3'],
  ['khartoum', 'الخرطوم', 'Khartoum', 15.5007, 32.5599, 'Africa/Khartoum', '5'],
  ['tripoli', 'طرابلس', 'Tripoli', 32.8872, 13.1913, 'Africa/Tripoli', '5'],
  ['tunis', 'تونس', 'Tunis', 36.8065, 10.1815, 'Africa/Tunis', '18'],
  ['algiers', 'الجزائر', 'Algiers', 36.7538, 3.0588, 'Africa/Algiers', '19'],
  ['casablanca', 'الدار البيضاء', 'Casablanca', 33.5731, -7.5898, 'Africa/Casablanca', '21'],
  ['rabat', 'الرباط', 'Rabat', 34.0209, -6.8416, 'Africa/Casablanca', '21'],
  ['nouakchott', 'نواكشوط', 'Nouakchott', 18.0735, -15.9582, 'Africa/Nouakchott', '3'],
  ['mogadishu', 'مقديشو', 'Mogadishu', 2.0469, 45.3182, 'Africa/Mogadishu', '3'],
  ['istanbul', 'إسطنبول', 'Istanbul', 41.0082, 28.9784, 'Europe/Istanbul', '13'],
  ['ankara', 'أنقرة', 'Ankara', 39.9334, 32.8597, 'Europe/Istanbul', '13'],
  ['tehran', 'طهران', 'Tehran', 35.6892, 51.389, 'Asia/Tehran', '3'],
  ['karachi', 'كراتشي', 'Karachi', 24.8607, 67.0011, 'Asia/Karachi', '1'],
  ['lahore', 'لاهور', 'Lahore', 31.5204, 74.3587, 'Asia/Karachi', '1'],
  ['islamabad', 'إسلام آباد', 'Islamabad', 33.6844, 73.0479, 'Asia/Karachi', '1'],
  ['delhi', 'دلهي', 'Delhi', 28.6139, 77.209, 'Asia/Kolkata', '1'],
  ['dhaka', 'دكا', 'Dhaka', 23.8103, 90.4125, 'Asia/Dhaka', '1'],
  ['kualalumpur', 'كوالالمبور', 'Kuala Lumpur', 3.139, 101.6869, 'Asia/Kuala_Lumpur', '3'],
  ['jakarta', 'جاكرتا', 'Jakarta', -6.2088, 106.8456, 'Asia/Jakarta', '3'],
  ['london', 'لندن', 'London', 51.5074, -0.1278, 'Europe/London', '3'],
  ['paris', 'باريس', 'Paris', 48.8566, 2.3522, 'Europe/Paris', '12'],
  ['berlin', 'برلين', 'Berlin', 52.52, 13.405, 'Europe/Berlin', '3'],
  ['brussels', 'بروكسل', 'Brussels', 50.8503, 4.3517, 'Europe/Brussels', '3'],
  ['amsterdam', 'أمستردام', 'Amsterdam', 52.3676, 4.9041, 'Europe/Amsterdam', '3'],
  ['stockholm', 'ستوكهولم', 'Stockholm', 59.3293, 18.0686, 'Europe/Stockholm', '3'],
  ['moscow', 'موسكو', 'Moscow', 55.7558, 37.6173, 'Europe/Moscow', '14'],
  ['newyork', 'نيويورك', 'New York', 40.7128, -74.006, 'America/New_York', '2'],
  ['chicago', 'شيكاغو', 'Chicago', 41.8781, -87.6298, 'America/Chicago', '2'],
  ['losangeles', 'لوس أنجلوس', 'Los Angeles', 34.0522, -118.2437, 'America/Los_Angeles', '2'],
  ['toronto', 'تورنتو', 'Toronto', 43.6532, -79.3832, 'America/Toronto', '2'],
  ['sydney', 'سيدني', 'Sydney', -33.8688, 151.2093, 'Australia/Sydney', '3'],
  ['johannesburg', 'جوهانسبرغ', 'Johannesburg', -26.2041, 28.0473, 'Africa/Johannesburg', '3'],
  ['lagos', 'لاغوس', 'Lagos', 6.5244, 3.3792, 'Africa/Lagos', '3'],
  ['dakar', 'داكار', 'Dakar', 14.7167, -17.4677, 'Africa/Dakar', '3'],
];

const RECENT_KEY = 'nq_pray_recent';

/** The prayer page's last chosen cities (newest first), kept for the widget's city list. */
export function readRecentCities() {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(v) ? v.filter(c => c && isFinite(+c.lat) && isFinite(+c.lon) && c.name) : [];
  } catch { return []; }
}

/** Called by the prayer page whenever a city is chosen (search, GPS…). */
export function rememberCity({ name, lat, lon, tz, method }) {
  lat = +lat; lon = +lon;
  if (!name || !isFinite(lat) || !isFinite(lon)) return;
  const same = c => Math.abs(+c.lat - lat) < 0.02 && Math.abs(+c.lon - lon) < 0.02;
  const list = [{ name: String(name).slice(0, 80), lat, lon, tz: tz || '', method: method || '' }, ...readRecentCities().filter(c => !same(c))].slice(0, 6);
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch {}
  try { window.dispatchEvent(new CustomEvent('nq-widgets-refresh')); } catch {}
}
