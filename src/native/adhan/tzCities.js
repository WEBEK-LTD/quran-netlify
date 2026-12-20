// ─── Approximate city from the device's time zone (app, first run) ──────────
// Until the visitor shares a location (or when they decline), the adhan still
// works from the main city of the phone's time zone. Marked approximate
// (nq_pray_src = 'tz'): the prayer page asks for the exact city, and the Qibla
// never uses it. Pure (no imports), tested in scripts/test-adhan-defaults.mjs.
// [IANA zone, latitude, longitude, Arabic name, English name]
const ROWS = [
  // Arab world
  ['Africa/Cairo', 30.0444, 31.2357, 'القاهرة', 'Cairo'],
  ['Asia/Riyadh', 24.7136, 46.6753, 'الرياض', 'Riyadh'],
  ['Asia/Dubai', 25.2048, 55.2708, 'دبي', 'Dubai'],
  ['Asia/Kuwait', 29.3759, 47.9774, 'الكويت', 'Kuwait City'],
  ['Asia/Qatar', 25.2854, 51.531, 'الدوحة', 'Doha'],
  ['Asia/Bahrain', 26.2285, 50.586, 'المنامة', 'Manama'],
  ['Asia/Muscat', 23.588, 58.3829, 'مسقط', 'Muscat'],
  ['Asia/Aden', 15.3694, 44.191, 'صنعاء', "Sana'a"],
  ['Asia/Baghdad', 33.3152, 44.3661, 'بغداد', 'Baghdad'],
  ['Asia/Amman', 31.9539, 35.9106, 'عمّان', 'Amman'],
  ['Asia/Beirut', 33.8938, 35.5018, 'بيروت', 'Beirut'],
  ['Asia/Damascus', 33.5138, 36.2765, 'دمشق', 'Damascus'],
  ['Asia/Gaza', 31.5017, 34.4668, 'غزة', 'Gaza'],
  ['Asia/Hebron', 31.5326, 35.0998, 'الخليل', 'Hebron'],
  ['Asia/Jerusalem', 31.7683, 35.2137, 'القدس', 'Jerusalem'],
  ['Africa/Khartoum', 15.5007, 32.5599, 'الخرطوم', 'Khartoum'],
  ['Africa/Tripoli', 32.8872, 13.1913, 'طرابلس', 'Tripoli'],
  ['Africa/Tunis', 36.8065, 10.1815, 'تونس', 'Tunis'],
  ['Africa/Algiers', 36.7538, 3.0588, 'الجزائر', 'Algiers'],
  ['Africa/Casablanca', 33.5731, -7.5898, 'الدار البيضاء', 'Casablanca'],
  ['Africa/El_Aaiun', 27.1536, -13.2033, 'العيون', 'Laayoune'],
  ['Africa/Nouakchott', 18.0735, -15.9582, 'نواكشوط', 'Nouakchott'],
  ['Africa/Mogadishu', 2.0469, 45.3182, 'مقديشو', 'Mogadishu'],
  ['Africa/Djibouti', 11.5721, 43.1456, 'جيبوتي', 'Djibouti'],
  ['Indian/Comoro', -11.7172, 43.2473, 'موروني', 'Moroni'],
  // Africa
  ['Africa/Dakar', 14.7167, -17.4677, 'داكار', 'Dakar'],
  ['Africa/Bamako', 12.6392, -8.0029, 'باماكو', 'Bamako'],
  ['Africa/Niamey', 13.5116, 2.1254, 'نيامي', 'Niamey'],
  ['Africa/Ndjamena', 12.1348, 15.0557, 'إنجامينا', "N'Djamena"],
  ['Africa/Lagos', 6.5244, 3.3792, 'لاغوس', 'Lagos'],
  ['Africa/Abidjan', 5.36, -4.0083, 'أبيدجان', 'Abidjan'],
  ['Africa/Conakry', 9.6412, -13.5784, 'كوناكري', 'Conakry'],
  ['Africa/Addis_Ababa', 9.032, 38.7469, 'أديس أبابا', 'Addis Ababa'],
  ['Africa/Nairobi', -1.2921, 36.8219, 'نيروبي', 'Nairobi'],
  ['Africa/Dar_es_Salaam', -6.7924, 39.2083, 'دار السلام', 'Dar es Salaam'],
  ['Africa/Johannesburg', -26.2041, 28.0473, 'جوهانسبرغ', 'Johannesburg'],
  // Turkey, Iran, Caucasus, Central & South Asia
  ['Europe/Istanbul', 41.0082, 28.9784, 'إسطنبول', 'Istanbul'],
  ['Asia/Tehran', 35.6892, 51.389, 'طهران', 'Tehran'],
  ['Asia/Baku', 40.4093, 49.8671, 'باكو', 'Baku'],
  ['Asia/Kabul', 34.5553, 69.2075, 'كابل', 'Kabul'],
  ['Asia/Karachi', 24.8607, 67.0011, 'كراتشي', 'Karachi'],
  ['Asia/Kolkata', 28.6139, 77.209, 'دلهي', 'Delhi'],
  ['Asia/Calcutta', 28.6139, 77.209, 'دلهي', 'Delhi'],
  ['Asia/Dhaka', 23.8103, 90.4125, 'دكا', 'Dhaka'],
  ['Asia/Colombo', 6.9271, 79.8612, 'كولومبو', 'Colombo'],
  ['Asia/Kathmandu', 27.7172, 85.324, 'كاتماندو', 'Kathmandu'],
  ['Indian/Maldives', 4.1755, 73.5093, 'ماليه', 'Malé'],
  ['Asia/Tashkent', 41.2995, 69.2401, 'طشقند', 'Tashkent'],
  ['Asia/Almaty', 43.222, 76.8512, 'ألماتي', 'Almaty'],
  ['Asia/Bishkek', 42.8746, 74.5698, 'بيشكيك', 'Bishkek'],
  ['Asia/Dushanbe', 38.5598, 68.787, 'دوشنبه', 'Dushanbe'],
  ['Asia/Ashgabat', 37.9601, 58.3261, 'عشق آباد', 'Ashgabat'],
  // South-East & East Asia
  ['Asia/Jakarta', -6.2088, 106.8456, 'جاكرتا', 'Jakarta'],
  ['Asia/Makassar', -5.1477, 119.4327, 'ماكاسار', 'Makassar'],
  ['Asia/Jayapura', -2.5337, 140.7181, 'جايابورا', 'Jayapura'],
  ['Asia/Kuala_Lumpur', 3.139, 101.6869, 'كوالالمبور', 'Kuala Lumpur'],
  ['Asia/Singapore', 1.3521, 103.8198, 'سنغافورة', 'Singapore'],
  ['Asia/Brunei', 4.9031, 114.9398, 'بندر سري بكاوان', 'Bandar Seri Begawan'],
  ['Asia/Bangkok', 13.7563, 100.5018, 'بانكوك', 'Bangkok'],
  ['Asia/Manila', 14.5995, 120.9842, 'مانيلا', 'Manila'],
  ['Asia/Shanghai', 31.2304, 121.4737, 'شنغهاي', 'Shanghai'],
  ['Asia/Hong_Kong', 22.3193, 114.1694, 'هونغ كونغ', 'Hong Kong'],
  ['Asia/Tokyo', 35.6762, 139.6503, 'طوكيو', 'Tokyo'],
  ['Asia/Seoul', 37.5665, 126.978, 'سيول', 'Seoul'],
  // Europe
  ['Europe/London', 51.5072, -0.1276, 'لندن', 'London'],
  ['Europe/Dublin', 53.3498, -6.2603, 'دبلن', 'Dublin'],
  ['Europe/Paris', 48.8566, 2.3522, 'باريس', 'Paris'],
  ['Europe/Brussels', 50.8503, 4.3517, 'بروكسل', 'Brussels'],
  ['Europe/Amsterdam', 52.3676, 4.9041, 'أمستردام', 'Amsterdam'],
  ['Europe/Berlin', 52.52, 13.405, 'برلين', 'Berlin'],
  ['Europe/Vienna', 48.2082, 16.3738, 'فيينا', 'Vienna'],
  ['Europe/Zurich', 47.3769, 8.5417, 'زيورخ', 'Zurich'],
  ['Europe/Madrid', 40.4168, -3.7038, 'مدريد', 'Madrid'],
  ['Europe/Rome', 41.9028, 12.4964, 'روما', 'Rome'],
  ['Europe/Stockholm', 59.3293, 18.0686, 'ستوكهولم', 'Stockholm'],
  ['Europe/Oslo', 59.9139, 10.7522, 'أوسلو', 'Oslo'],
  ['Europe/Copenhagen', 55.6761, 12.5683, 'كوبنهاغن', 'Copenhagen'],
  ['Europe/Athens', 37.9838, 23.7275, 'أثينا', 'Athens'],
  ['Europe/Sarajevo', 43.8563, 18.4131, 'سراييفو', 'Sarajevo'],
  ['Europe/Tirane', 41.3275, 19.8187, 'تيرانا', 'Tirana'],
  ['Europe/Moscow', 55.7558, 37.6173, 'موسكو', 'Moscow'],
  // Americas & Oceania
  ['America/New_York', 40.7128, -74.006, 'نيويورك', 'New York'],
  ['America/Toronto', 43.6532, -79.3832, 'تورونتو', 'Toronto'],
  ['America/Chicago', 41.8781, -87.6298, 'شيكاغو', 'Chicago'],
  ['America/Detroit', 42.3314, -83.0458, 'ديترويت', 'Detroit'],
  ['America/Denver', 39.7392, -104.9903, 'دنفر', 'Denver'],
  ['America/Phoenix', 33.4484, -112.074, 'فينيكس', 'Phoenix'],
  ['America/Los_Angeles', 34.0522, -118.2437, 'لوس أنجلوس', 'Los Angeles'],
  ['America/Vancouver', 49.2827, -123.1207, 'فانكوفر', 'Vancouver'],
  ['America/Mexico_City', 19.4326, -99.1332, 'مكسيكو سيتي', 'Mexico City'],
  ['America/Sao_Paulo', -23.5505, -46.6333, 'ساو باولو', 'São Paulo'],
  ['America/Argentina/Buenos_Aires', -34.6037, -58.3816, 'بوينس آيرس', 'Buenos Aires'],
  ['Australia/Sydney', -33.8688, 151.2093, 'سيدني', 'Sydney'],
  ['Australia/Melbourne', -37.8136, 144.9631, 'ملبورن', 'Melbourne'],
  ['Australia/Perth', -31.9505, 115.8605, 'بيرث', 'Perth'],
  ['Pacific/Auckland', -36.8485, 174.7633, 'أوكلاند', 'Auckland'],
];
const BY_TZ = new Map(ROWS.map(([tz, lat, lon, ar, en]) => [tz, { tz, lat, lon, ar, en }]));

/**
 * The main city of a time zone, or null when the zone is not in the table.
 * `lang`: 'ar' → the Arabic name, any other language → the English one.
 */
export function cityForTimeZone(tz, lang = 'ar') {
  const c = BY_TZ.get(String(tz || ''));
  if (!c) return null;
  return { lat: c.lat, lon: c.lon, tz: c.tz, name: lang === 'ar' ? c.ar : c.en };
}

export const TZ_CITY_COUNT = ROWS.length;
export const TZ_CITY_ZONES = ROWS.map(r => r[0]);
