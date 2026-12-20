package net.nuralquran.app.widgets;

import org.json.JSONObject;

import java.util.Calendar;
import java.util.TimeZone;

/**
 * Prayer times, time zones and the Hijri date for the days the widgets work out themselves
 * (after the app's 31 days, or for a widget set to another city). Plain Java, no Android classes,
 * so it is checked off-device against the app's own results (scripts/fixtures/widget-calc.json).
 *
 * The prayer times are a line-by-line port of src/praytimes.js calcPrayerTimes (PrayTimes.org).
 * StrictMath is used on purpose: it is fdlibm, the same library V8 uses for Math.sin/cos/…, so
 * the results agree with the app to the last bit, not only to the minute.
 */
public final class NQCalc {
    private NQCalc() {}

    // ── calculation parameters (src/native/widgets.js methodParams) ─────────────

    public static final class Method {
        public final double fajr, isha, ishaMins, maghrib;
        /** the Asr shadow factor: 1 (majority) or 2 (Hanafi) */
        public final double asr;

        public Method(double fajr, double isha, double ishaMins, double maghrib, double asr) {
            this.fajr = fajr; this.isha = isha; this.ishaMins = ishaMins; this.maghrib = maghrib; this.asr = asr;
        }

        /** {fajr, isha, ishaMins, maghrib, asr} as the snapshot writes it (missing → MWL 18° / 17°, Asr factor 1) */
        public static Method from(JSONObject m) {
            if (m == null) return new Method(18, 17, 0, 0, 1);
            double f = m.optDouble("fajr", 18);
            double a = m.optDouble("asr", 1);
            return new Method(f == 0 || Double.isNaN(f) ? 18 : f, nz(m.optDouble("isha", 0)), nz(m.optDouble("ishaMins", 0)), nz(m.optDouble("maghrib", 0)),
                a == 2 ? 2 : 1);
        }

        public JSONObject toJson() {
            JSONObject o = new JSONObject();
            try { o.put("fajr", fajr); o.put("isha", isha); o.put("ishaMins", ishaMins); o.put("maghrib", maghrib); o.put("asr", asr); } catch (Exception ignored) {}
            return o;
        }

        private static double nz(double v) { return Double.isNaN(v) ? 0 : v; }
    }

    // ── DMath ─────────────────────────────────────────────────────────────────

    static double dtr(double d) { return d * Math.PI / 180; }
    static double rtd(double r) { return r * 180 / Math.PI; }
    static double sin(double d) { return StrictMath.sin(dtr(d)); }
    static double cos(double d) { return StrictMath.cos(dtr(d)); }
    static double tan(double d) { return StrictMath.tan(dtr(d)); }
    static double arcsin(double d) { return rtd(StrictMath.asin(d)); }
    static double arccos(double d) { return rtd(StrictMath.acos(d)); }
    static double arccot(double x) { return rtd(StrictMath.atan(1 / x)); }
    static double fix(double a, double b) { a -= b * Math.floor(a / b); return a < 0 ? a + b : a; }
    static double fixAngle(double a) { return fix(a, 360); }
    static double fixHour(double a) { return fix(a, 24); }

    static double julianDate(int year, int month, int day) {
        if (month <= 2) { year -= 1; month += 12; }
        double a = Math.floor(year / 100.0);
        double b = 2 - a + Math.floor(a / 4);
        return Math.floor(365.25 * (year + 4716)) + Math.floor(30.6001 * (month + 1)) + day + b - 1524.5;
    }

    /** {declination, equation of time} */
    static double[] sunPosition(double jd) {
        double d = jd - 2451545;
        double g = fixAngle(357.529 + 0.98560028 * d);
        double q = fixAngle(280.459 + 0.98564736 * d);
        double l = fixAngle(q + 1.915 * sin(g) + 0.02 * sin(2 * g));
        double e = 23.439 - 0.00000036 * d;
        double ra = rtd(StrictMath.atan2(cos(e) * sin(l), cos(l))) / 15;
        double eqt = q / 15 - fix(ra, 24);
        double decl = arcsin(sin(e) * sin(l));
        return new double[]{decl, eqt};
    }

    static double computeMidDay(double t, double jd) { return fixHour(12 - sunPosition(jd + t / 24)[1]); }

    static double sunAngleTime(double jd, double lat, double angle, double time, boolean ccw) {
        double decl = sunPosition(jd + time / 24)[0];
        double noon = computeMidDay(time, jd);
        double cosVal = (-sin(angle) - sin(decl) * sin(lat)) / (cos(decl) * cos(lat));
        if (Math.abs(cosVal) > 1) return Double.NaN;
        double t = arccos(cosVal) / 15;
        return noon + (ccw ? -t : t);
    }

    static double asrTime(double jd, double lat, double factor, double time) {
        double decl = sunPosition(jd + time / 24)[0];
        double angle = -arccot(factor + tan(Math.abs(lat - decl)));
        return sunAngleTime(jd, lat, angle, time, false);
    }

    /** the six times' keys, in the order calcPrayerTimes returns them */
    public static final String[] KEYS = {"fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"};

    /**
     * src/praytimes.js calcPrayerTimes for a calendar day, as minutes after midnight in the zone
     * (Fajr, Sunrise, Dhuhr, Asr, Maghrib, Isha); -1 where the sun never reaches the angle
     * (the app's «--:--»).
     *
     * @param tzHours the zone's UTC offset in hours (see {@link #tzOffsetHours})
     */
    public static int[] prayerMinutes(int y, int mo, int d, double lat, double lon, Method m, double tzHours) {
        double jd = julianDate(y, mo, d) - lon / (15 * 24);
        double fajr = 5, sunrise = 6, dhuhr = 12, asr = 13, sunset = 18, maghrib = 18, isha = 18;
        for (int i = 0; i < 4; i++) {
            fajr = sunAngleTime(jd, lat, m.fajr, fajr, true);
            sunrise = sunAngleTime(jd, lat, 0.833, sunrise, true);
            dhuhr = computeMidDay(dhuhr, jd);
            asr = asrTime(jd, lat, m.asr, asr);   // the app: factor 1, or 2 (Hanafi)
            sunset = sunAngleTime(jd, lat, 0.833, sunset, false);
            maghrib = m.maghrib != 0 ? sunAngleTime(jd, lat, m.maghrib, maghrib, false) : sunset;
            isha = m.ishaMins != 0 ? maghrib + m.ishaMins / 60 : sunAngleTime(jd, lat, m.isha, isha, false);
        }
        double[] t = {fajr, sunrise, dhuhr, asr, maghrib, isha};
        int[] out = new int[6];
        for (int i = 0; i < 6; i++) {
            if (Double.isNaN(t[i])) { out[i] = -1; continue; }
            double local = fixHour(t[i] + tzHours - lon / 15);
            out[i] = (int) (Math.round(local * 60) % 1440);
        }
        return out;
    }

    public static String hhmm(int minutes) {
        if (minutes < 0) return "--:--";
        return String.format(java.util.Locale.US, "%02d:%02d", minutes / 60, minutes % 60);
    }

    // ── time zones ────────────────────────────────────────────────────────────

    /** the IANA zone, or the device's when it is empty / unknown (as the app does) */
    public static TimeZone zone(String id) {
        if (id == null || id.isEmpty()) return TimeZone.getDefault();
        TimeZone z = TimeZone.getTimeZone(id);
        if ("GMT".equals(z.getID()) && !"GMT".equals(id)) return TimeZone.getDefault();
        return z;
    }

    /**
     * praytimes.js tzOffsetHours(zone, new Date(y, mo - 1, d, 12)): the zone's offset at noon of
     * that calendar day on the device's clock (the app's own rule, kept so both agree).
     */
    public static double tzOffsetHours(TimeZone zone, int y, int mo, int d) {
        Calendar c = Calendar.getInstance(TimeZone.getDefault());
        c.clear();
        c.set(y, mo - 1, d, 12, 0, 0);
        long at = c.getTimeInMillis();
        return Math.round(zone.getOffset(at) / 60000.0) / 60.0;
    }

    /** {y, m, d} of a day in the zone */
    public static int[] ymdIn(TimeZone zone, long ms) {
        Calendar c = Calendar.getInstance(zone);
        c.setTimeInMillis(ms);
        return new int[]{c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH)};
    }

    /** a civil date plus n days */
    public static int[] addDays(int[] ymd, int n) {
        Calendar c = Calendar.getInstance(TimeZone.getTimeZone("UTC"));
        c.clear();
        c.set(ymd[0], ymd[1] - 1, ymd[2], 12, 0, 0);
        c.add(Calendar.DAY_OF_MONTH, n);
        return new int[]{c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH)};
    }

    /** 0 = Sunday … 6 = Saturday, of a civil date */
    public static int weekday(int[] ymd) {
        Calendar c = Calendar.getInstance(TimeZone.getTimeZone("UTC"));
        c.clear();
        c.set(ymd[0], ymd[1] - 1, ymd[2], 12, 0, 0);
        return c.get(Calendar.DAY_OF_WEEK) - 1;
    }

    public static String dateKey(int[] ymd) {
        return String.format(java.util.Locale.US, "%04d-%02d-%02d", ymd[0], ymd[1], ymd[2]);
    }

    /** src/native/adhan/schedule.js zonedTimeToMs: the wall time h:mi of a day in the zone → epoch ms */
    public static long zonedTimeToMs(int[] ymd, int h, int mi, TimeZone zone) {
        Calendar c = Calendar.getInstance(TimeZone.getTimeZone("UTC"));
        c.clear();
        c.set(ymd[0], ymd[1] - 1, ymd[2], h, mi, 0);
        long wall = c.getTimeInMillis();
        long ms = wall - zone.getOffset(wall);
        return wall - zone.getOffset(ms);
    }

    /** minutes after midnight of an instant in the zone */
    public static int minutesIn(TimeZone zone, long ms) {
        Calendar c = Calendar.getInstance(zone);
        c.setTimeInMillis(ms);
        return c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE);
    }

    /**
     * src/dailyAyahs.js getDailyIndex for the civil date: the day of the year counted the app's way
     * (device-local midnights, so it agrees with the app on the same phone).
     */
    public static int dayOfYear(int[] ymd) {
        Calendar c = Calendar.getInstance(TimeZone.getDefault());
        c.clear();
        c.set(ymd[0], ymd[1] - 1, ymd[2], 0, 0, 0);
        long day = c.getTimeInMillis();
        c.clear();
        c.set(ymd[0], 0, 0, 0, 0, 0);   // 0 January = 31 December of the year before
        long zero = c.getTimeInMillis();
        return (int) Math.floor((day - zero) / 86400000.0);
    }

    // ── the Hijri date ────────────────────────────────────────────────────────

    /** civil date → {year, month 1–12, day} of the Umm al-Qura calendar */
    public interface HijriFn {
        int[] ymd(int y, int m, int d);
    }

    /** set by tests; on a device the system's ICU calendar (NQHijriIcu) is loaded on first use */
    public static volatile HijriFn hijri;

    static HijriFn hijriFn() {
        HijriFn h = hijri;
        if (h == null) {
            try {
                h = (HijriFn) Class.forName("net.nuralquran.app.widgets.NQHijriIcu").getDeclaredConstructor().newInstance();
                hijri = h;
            } catch (Throwable ignored) {
                return null;
            }
        }
        return h;
    }

    /** the Hijri date of a civil date with the member's ±days adjustment, or null */
    public static int[] hijri(int[] ymd, int adjust) {
        HijriFn h = hijriFn();
        if (h == null) return null;
        int[] c = addDays(ymd, adjust);
        try { return h.ymd(c[0], c[1], c[2]); } catch (Throwable e) { return null; }
    }
}
