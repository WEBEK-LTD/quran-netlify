package net.nuralquran.app.widgets;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import java.util.TreeSet;

/**
 * The widgets' data and time rules — plain Java (org.json only), the same rules as the iOS
 * widgets (ios/App/NQWidgets/NQShared.swift → NQCalc) and the app (src/native/widgets.js,
 * src/tracker.js).
 *
 * The snapshot is written by the app: 31 days of prayer times, Hijri dates and notes, the verse
 * of the day, the khatma, hifz, tasbih and radio, every label in the app's language. After those
 * days (the app not opened for a while), and for a prayer widget set to another city, the days
 * are worked out here from `loc` / `cities` (NQCalc: the app's own formulas).
 * The state (tracker ticks, per-dhikr tasbih counts) is changed by the widgets and merged with
 * the app's (per day / per dhikr, the newer change wins).
 */
public final class NQWidgetData {
    public static final String[] SALAH = {"fajr", "dhuhr", "asr", "maghrib", "isha"};
    public static final String[] SALAH_SUNRISE = {"fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"};
    /** the twelve rawatib + witr: key, rak'ahs */
    public static final String[] RAWATIB = {"fajr_before", "dhuhr_before", "dhuhr_after", "maghrib_after", "isha_after", "witr"};
    public static final int[] RAWATIB_RAKAT = {2, 4, 2, 2, 2, 1};
    static final int KEEP_DAYS = 120;

    public final JSONObject snap;   // null when the app has not written anything yet
    public JSONObject state;
    /** the days drawn: the snapshot's, carried on with computed ones (or all computed for another city) */
    private final JSONArray days;
    /** the place the days are for (the app's city, or the widget's own); null: no prayer city */
    private final Loc loc;
    private final String cityName;

    public NQWidgetData(String snapshotJson, String stateJson) {
        JSONObject s = null;
        try { if (snapshotJson != null && !snapshotJson.isEmpty()) s = new JSONObject(snapshotJson); } catch (Exception ignored) {}
        snap = s;
        state = parseState(stateJson);
        JSONArray a = s == null ? null : s.optJSONArray("days");
        days = a == null ? new JSONArray() : a;
        loc = s == null ? null : Loc.from(s.optJSONObject("loc"), "", s.optString("city", ""), adjustOf(s));
        cityName = s == null ? "" : s.optString("city", "");
    }

    private NQWidgetData(JSONObject snap, JSONObject state, JSONArray days, Loc loc, String cityName) {
        this.snap = snap;
        this.state = state;
        this.days = days;
        this.loc = loc;
        this.cityName = cityName;
    }

    static int adjustOf(JSONObject snap) {
        JSONObject l = snap == null ? null : snap.optJSONObject("loc");
        return l == null ? 0 : Math.max(-2, Math.min(2, l.optInt("adjust", 0)));
    }

    // ── places ────────────────────────────────────────────────────────────────

    /** a prayer city: the app's (`loc`) or one of `cities` (a widget's own setting) */
    public static final class Loc {
        public final String id, name, tz;
        public final double lat, lon;
        public final NQCalc.Method m;
        public final int adjust;

        Loc(String id, String name, double lat, double lon, String tz, NQCalc.Method m, int adjust) {
            this.id = id; this.name = name; this.lat = lat; this.lon = lon; this.tz = tz; this.m = m; this.adjust = adjust;
        }

        /** {lat, lon, tz, m} (+ id, name) → a place; null when the coordinates are missing */
        public static Loc from(JSONObject o, String id, String name, int adjust) {
            if (o == null) return null;
            double lat = o.optDouble("lat", Double.NaN), lon = o.optDouble("lon", Double.NaN);
            if (Double.isNaN(lat) || Double.isNaN(lon)) return null;
            return new Loc(o.optString("id", id), o.optString("name", name), lat, lon, o.optString("tz", ""), NQCalc.Method.from(o.optJSONObject("m")), adjust);
        }

        public JSONObject toJson() {
            JSONObject o = new JSONObject();
            try {
                o.put("id", id); o.put("name", name); o.put("lat", lat); o.put("lon", lon); o.put("tz", tz); o.put("m", m.toJson());
            } catch (Exception ignored) {}
            return o;
        }
    }

    /** the cities a prayer widget can be set to (recent ones first, then major cities) */
    public List<Loc> cities() {
        List<Loc> out = new ArrayList<>();
        JSONArray a = snap == null ? null : snap.optJSONArray("cities");
        int adj = adjustOf(snap);
        for (int i = 0; a != null && i < a.length(); i++) {
            Loc l = Loc.from(a.optJSONObject(i), "", "", adj);
            if (l != null && !l.id.isEmpty()) out.add(l);
        }
        return out;
    }

    /**
     * The snapshot's days carried on to cover yesterday … the day after tomorrow (in the city's
     * zone): days the app did not write (it was not opened for a while) are worked out here.
     * Without a prayer city, plain calendar days (Hijri date, verse, no times).
     */
    public NQWidgetData extended(long now) {
        if (snap == null) return this;
        TimeZone zone = loc == null ? TimeZone.getDefault() : NQCalc.zone(loc.tz);
        int[] today = NQCalc.ymdIn(zone, now);
        List<JSONObject> list = new ArrayList<>();
        for (int i = 0; i < days.length(); i++) { JSONObject d = days.optJSONObject(i); if (d != null) list.add(d); }
        boolean added = false;
        for (int i = -1; i <= 2; i++) {
            int[] ymd = NQCalc.addDays(today, i);
            String key = NQCalc.dateKey(ymd);
            boolean has = false;
            for (JSONObject d : list) if (key.equals(d.optString("d"))) { has = true; break; }
            if (has) continue;
            JSONObject d = buildDay(loc, ymd);
            if (d != null) { list.add(d); added = true; }
        }
        if (!added) return this;
        return new NQWidgetData(snap, state, sorted(list), loc, cityName);
    }

    /** this data for another city: every day worked out for that place (the member's Hijri adjustment kept) */
    public NQWidgetData forCity(Loc city, long now) {
        if (snap == null || city == null) return this;
        Loc l = new Loc(city.id, city.name, city.lat, city.lon, city.tz, city.m, adjustOf(snap));
        int[] today = NQCalc.ymdIn(NQCalc.zone(l.tz), now);
        List<JSONObject> list = new ArrayList<>();
        for (int i = -1; i <= 2; i++) {
            JSONObject d = buildDay(l, NQCalc.addDays(today, i));
            if (d != null) list.add(d);
        }
        return new NQWidgetData(snap, state, sorted(list), l, l.name);
    }

    private static JSONArray sorted(List<JSONObject> list) {
        java.util.Collections.sort(list, (x, y) -> Long.compare(x.optLong("start"), y.optLong("start")));
        JSONArray a = new JSONArray();
        for (JSONObject d : list) a.put(d);
        return a;
    }

    /**
     * One day as the app writes it (src/native/widgets.js buildSnapshot): times and their labels,
     * the last third of the night, Duha, the next Fajr, the Hijri date and its note, Friday and the
     * verse of the day. Times are left out where the sun never reaches the angle.
     */
    public JSONObject buildDay(Loc place, int[] ymd) {
        try {
            TimeZone zone = place == null ? TimeZone.getDefault() : NQCalc.zone(place.tz);
            int[] next = NQCalc.addDays(ymd, 1);
            JSONObject day = new JSONObject();
            day.put("d", NQCalc.dateKey(ymd));
            day.put("start", NQCalc.zonedTimeToMs(ymd, 0, 0, zone));
            day.put("end", NQCalc.zonedTimeToMs(next, 0, 0, zone));
            int wd = NQCalc.weekday(ymd);
            day.put("wd", wd);
            day.put("friday", wd == 5);

            int[] h = NQCalc.hijri(ymd, place != null ? place.adjust : adjustOf(snap));
            String month = h == null ? "" : t("hm_" + h[1]);   // (a snapshot before v2 has no month names)
            if (h != null && !month.isEmpty()) {
                day.put("hijri", num(h[2]) + " " + month + " " + num(h[0]));
                day.put("hDay", num(h[2]));
                day.put("hMonth", month + " " + num(h[0]));
                day.put("note", hijriNote(h[1], h[2], wd));
                day.put("ramadan", h[1] == 9 ? num(h[2]) : "");
            } else {
                day.put("hijri", ""); day.put("hDay", ""); day.put("hMonth", ""); day.put("note", ""); day.put("ramadan", "");
            }

            JSONArray ayahs = snap == null ? null : snap.optJSONArray("ayahs");
            if (ayahs != null && ayahs.length() > 0) {
                JSONObject a = ayahs.optJSONObject(NQCalc.dayOfYear(ymd) % ayahs.length());
                if (a != null) day.put("ayah", a);
            }

            if (place == null) return day;
            int[] mins = NQCalc.prayerMinutes(ymd[0], ymd[1], ymd[2], place.lat, place.lon, place.m, NQCalc.tzOffsetHours(zone, ymd[0], ymd[1], ymd[2]));
            if (mins[0] < 0 || mins[5] < 0) return day;     // as the app: no Fajr or Isha → no times that day
            JSONObject times = new JSONObject();
            for (int i = 0; i < 6; i++) {
                if (mins[i] < 0) continue;
                JSONObject t = new JSONObject();
                t.put("t", NQCalc.zonedTimeToMs(ymd, mins[i] / 60, mins[i] % 60, zone));
                t.put("l", timeLabel(mins[i]));
                times.put(NQCalc.KEYS[i], t);
            }
            day.put("times", times);
            int[] nm = NQCalc.prayerMinutes(next[0], next[1], next[2], place.lat, place.lon, place.m, NQCalc.tzOffsetHours(zone, next[0], next[1], next[2]));
            JSONObject maghrib = times.optJSONObject("maghrib");
            if (nm[0] >= 0 && maghrib != null) {
                long fajrNext = NQCalc.zonedTimeToMs(next, nm[0] / 60, nm[0] % 60, zone);
                long lt = maghrib.getLong("t") + Math.round((fajrNext - maghrib.getLong("t")) * 2 / 3.0);
                day.put("lastThird", stamp(lt, NQCalc.minutesIn(zone, lt)));
                day.put("fajrNext", stamp(fajrNext, nm[0]));
            }
            JSONObject sunrise = times.optJSONObject("sunrise");
            if (sunrise != null) {
                long du = sunrise.getLong("t") + 15 * 60_000L;
                day.put("duha", stamp(du, NQCalc.minutesIn(zone, du)));
            }
            return day;
        } catch (Exception e) {
            return null;
        }
    }

    private JSONObject stamp(long t, int minutes) throws org.json.JSONException {
        JSONObject o = new JSONObject();
        o.put("t", t);
        o.put("l", timeLabel(minutes));
        return o;
    }

    /** src/native/adhan/format.js fmtPrayerTime: 12-hour with am / pm (ar, en) or 24-hour, the snapshot's digits */
    public String timeLabel(int minutes) {
        int h = minutes / 60, mi = minutes % 60;
        String mm = (mi < 10 ? "0" : "") + mi;
        JSONObject l = snap == null ? null : snap.optJSONObject("L");
        boolean h12 = l != null && l.has("h12") ? "1".equals(l.optString("h12")) : ("ar".equals(lang()) || "en".equals(lang()));
        if (h12) {
            String ap = h < 12 ? t("am") : t("pm");
            if (ap.isEmpty()) ap = "ar".equals(lang()) ? (h < 12 ? "ص" : "م") : (h < 12 ? "AM" : "PM");
            return digits((h % 12 == 0 ? 12 : h % 12) + ":" + mm) + " " + ap;
        }
        return digits((h < 10 ? "0" : "") + h + ":" + mm);
    }

    /** src/native/widgets.js hijriNote without the «occasion in N days» countdown */
    public String hijriNote(int m, int d, int weekday) {
        if (m == 12 && d == 9) return t("n_arafa");
        if (m == 10 && d <= 3) return t("n_fitr");
        if (m == 12 && d >= 10 && d <= 13) return t("n_adha");
        if (m == 1 && d == 10) return t("n_ashura");
        if (m != 9 && d >= 13 && d <= 15) return t("n_white");
        if (m != 9 && m != 12 && d == 12) return t("n_whiteSoon");
        if (m != 9 && weekday == 0) return t("n_mon");
        if (m != 9 && weekday == 3) return t("n_thu");
        return "";
    }

    /** the verse of the day: the day's, else from `ayahs` by the device's date */
    public JSONObject ayah(long now) {
        JSONObject d = day(now);
        JSONObject a = d == null ? null : d.optJSONObject("ayah");
        if (a != null && !a.optString("text").isEmpty()) return a;
        JSONArray ayahs = snap == null ? null : snap.optJSONArray("ayahs");
        if (ayahs == null || ayahs.length() == 0) return a;
        int[] ymd = NQCalc.ymdIn(TimeZone.getDefault(), now);
        JSONObject f = ayahs.optJSONObject(NQCalc.dayOfYear(ymd) % ayahs.length());
        return f != null ? f : a;
    }

    // ── labels ────────────────────────────────────────────────────────────────

    public String t(String key) {
        if (snap == null) return "";
        JSONObject l = snap.optJSONObject("L");
        return l == null ? "" : l.optString(key, "");
    }

    public String t(String key, String var, String value) {
        return t(key).replace("{" + var + "}", value);
    }

    public boolean rtl() { return snap == null || snap.optBoolean("rtl", true); }
    public String lang() { return snap == null ? "ar" : snap.optString("lang", "ar"); }
    public String city() { return cityName; }
    public Loc loc() { return loc; }

    public String num(long n) { return digits(String.valueOf(n)); }

    /** Latin digits → the snapshot's digit system (arab ٠-٩, arabext ۰-۹, latn) */
    public String digits(String s) {
        String d = snap == null ? "arab" : snap.optString("digits", "latn");
        String table = "arab".equals(d) ? "٠١٢٣٤٥٦٧٨٩" : "arabext".equals(d) ? "۰۱۲۳۴۵۶۷۸۹" : null;
        if (table == null) return s;
        StringBuilder b = new StringBuilder();
        for (char c : s.toCharArray()) b.append(c >= '0' && c <= '9' ? table.charAt(c - '0') : c);
        return b.toString();
    }

    /** «يوم / يومين / ٣ أيام / ١١ يومًا» */
    public String daysPhrase(int n) {
        if (n == 1) return t("days1");
        if ("ar".equals(lang())) {
            if (n == 2) return t("days2");
            if (n >= 3 && n <= 10) return t("daysFew", "n", num(n));
        }
        return t("daysMany", "n", num(n));
    }

    // ── days and prayers ──────────────────────────────────────────────────────

    public JSONArray days() { return days; }

    public JSONObject day(long now) {
        JSONArray a = days();
        for (int i = 0; i < a.length(); i++) {
            JSONObject d = a.optJSONObject(i);
            if (d != null && d.optLong("start") <= now && now < d.optLong("end")) return d;
        }
        return null;
    }

    public JSONObject dayAt(int i) { return days().optJSONObject(i); }

    public int dayIndex(JSONObject day) {
        JSONArray a = days();
        for (int i = 0; i < a.length(); i++) if (a.optJSONObject(i) == day) return i;
        return -1;
    }

    /** ms of a prayer (fajr, sunrise, dhuhr, asr, maghrib, isha) on a day, or -1 */
    public static long time(JSONObject day, String key) {
        if (day == null) return -1;
        JSONObject times = day.optJSONObject("times");
        JSONObject t = times == null ? null : times.optJSONObject(key);
        return t == null ? -1 : t.optLong("t", -1);
    }

    public static String label(JSONObject day, String key) {
        if (day == null) return "";
        JSONObject times = day.optJSONObject("times");
        JSONObject t = times == null ? null : times.optJSONObject(key);
        return t == null ? "" : t.optString("l", "");
    }

    public static long extraTime(JSONObject day, String key) {
        JSONObject t = day == null ? null : day.optJSONObject(key);
        return t == null ? -1 : t.optLong("t", -1);
    }

    public static String extraLabel(JSONObject day, String key) {
        JSONObject t = day == null ? null : day.optJSONObject(key);
        return t == null ? "" : t.optString("l", "");
    }

    public static final class Prayer {
        public final String key, name, label;
        public final long at;
        Prayer(String key, String name, String label, long at) { this.key = key; this.name = name; this.label = label; this.at = at; }
    }

    public List<Prayer> prayers(JSONObject day, boolean sunrise) {
        List<Prayer> out = new ArrayList<>();
        for (String k : sunrise ? SALAH_SUNRISE : SALAH) {
            long t = time(day, k);
            if (t > 0) out.add(new Prayer(k, t("p_" + k), label(day, k), t));
        }
        return out;
    }

    public Prayer next(long now) {
        JSONArray a = days();
        for (int i = 0; i < a.length(); i++) {
            JSONObject d = a.optJSONObject(i);
            if (d == null || d.optLong("end") <= now) continue;
            for (Prayer p : prayers(d, false)) if (p.at > now) return p;
        }
        return null;
    }

    public Prayer previous(long now) {
        Prayer best = null;
        JSONArray a = days();
        for (int i = 0; i < a.length(); i++) {
            JSONObject d = a.optJSONObject(i);
            if (d == null || d.optLong("start") > now) continue;
            for (Prayer p : prayers(d, false)) if (p.at <= now) best = p;
        }
        return best;
    }

    /** a prayer that came in during the last 10 minutes («حان الآن») */
    public Prayer justIn(long now) {
        Prayer p = previous(now);
        return p != null && now - p.at < 600_000 ? p : null;
    }

    /** What the prayer countdown points at: Ramadan iftar / suhoor, «حان الآن», or the next prayer. */
    public static final class Focus {
        public final String title, name, label;
        public final long target;
        public final boolean justIn;
        Focus(String title, String name, String label, long target, boolean justIn) {
            this.title = title; this.name = name; this.label = label; this.target = target; this.justIn = justIn;
        }
    }

    public Focus focus(long now) {
        Prayer next = next(now);
        if (next == null) return null;
        JSONObject d = day(now);
        if (d != null && !d.optString("ramadan", "").isEmpty()) {
            String title = t("ramadanDay", "n", d.optString("ramadan"));
            long fajr = time(d, "fajr"), maghrib = time(d, "maghrib"), isha = time(d, "isha");
            if (fajr > 0 && maghrib > 0 && now >= fajr && now < maghrib) return new Focus(title, t("iftar"), label(d, "maghrib"), maghrib, false);
            long fn = extraTime(d, "fajrNext");
            if (isha > 0 && now >= isha && fn > 0) return new Focus(title, t("suhoor"), extraLabel(d, "fajrNext"), fn, false);
            if (fajr > 0 && now < fajr) return new Focus(title, t("suhoor"), label(d, "fajr"), fajr, false);
        }
        Prayer j = justIn(now);
        if (j != null) return new Focus(t("now"), j.name, j.label, next.at, true);
        return new Focus(t("next"), next.name, next.label, next.at, false);
    }

    // ── the worship day (Fajr → Fajr) and the tracker ─────────────────────────

    static String localKey(long ms) {
        Calendar c = Calendar.getInstance(TimeZone.getDefault());
        c.setTimeInMillis(ms);
        return String.format(Locale.US, "%04d-%02d-%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH));
    }

    static String previousKey(String key) {
        try {
            String[] p = key.split("-");
            Calendar c = Calendar.getInstance(TimeZone.getTimeZone("UTC"));
            c.clear();
            c.set(Integer.parseInt(p[0]), Integer.parseInt(p[1]) - 1, Integer.parseInt(p[2]), 12, 0);
            c.add(Calendar.DAY_OF_MONTH, -1);
            return String.format(Locale.US, "%04d-%02d-%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH));
        } catch (Exception e) {
            return key;
        }
    }

    public String worshipKey(long now) {
        JSONObject d = day(now);
        long fajr = time(d, "fajr");
        if (d != null && fajr > 0) return now < fajr ? previousKey(d.optString("d")) : d.optString("d");
        return localKey(now - 3 * 3600_000L);
    }

    /**
     * The state (v2): {tracker:{days}, tasbihs:{id:{count, at}}, tasbih:{id, count, at}}.
     * `tasbih` is the app's current dhikr (what state v1 knew); a v1 state's one count is
     * carried into `tasbihs`.
     */
    static JSONObject parseState(String json) {
        JSONObject s = null;
        try { if (json != null && !json.isEmpty()) s = new JSONObject(json); } catch (Exception ignored) {}
        if (s == null) s = new JSONObject();
        try {
            if (s.optJSONObject("tracker") == null) s.put("tracker", new JSONObject());
            if (s.getJSONObject("tracker").optJSONObject("days") == null) s.getJSONObject("tracker").put("days", new JSONObject());
            if (s.optJSONObject("tasbihs") == null) s.put("tasbihs", new JSONObject());
            JSONObject tb = s.optJSONObject("tasbih");
            String id = tb == null ? "" : tb.optString("id", "");
            if (!id.isEmpty()) {
                JSONObject c = s.getJSONObject("tasbihs").optJSONObject(id);
                if (c == null || tb.optDouble("at", 0) > c.optDouble("at", 0)) s.getJSONObject("tasbihs").put(id, count(tb.optInt("count"), tb.optLong("at")));
            }
            s.put("v", 2);
        } catch (Exception ignored) {}
        return s;
    }

    static JSONObject count(int n, long at) throws org.json.JSONException {
        JSONObject o = new JSONObject();
        o.put("count", Math.max(0, n));
        o.put("at", at);
        return o;
    }

    JSONObject trackerDays() {
        try { return state.getJSONObject("tracker").getJSONObject("days"); } catch (Exception e) { return new JSONObject(); }
    }

    /** the ticks of a worship day: {salah:{}, sunnah:{}, at} (never null) */
    public JSONObject doneDay(String key) {
        JSONObject d = trackerDays().optJSONObject(key);
        return d == null ? new JSONObject() : d;
    }

    public boolean isDone(String key, String kind, String item) {
        JSONObject m = doneDay(key).optJSONObject(kind);
        return m != null && m.has(item);
    }

    public int salahCount(String key) {
        int n = 0;
        for (String p : SALAH) if (isDone(key, "salah", p)) n++;
        return n;
    }

    public int rakatDone(String key) {
        int n = 0;
        for (int i = 0; i < RAWATIB.length; i++) if (!"witr".equals(RAWATIB[i]) && isDone(key, "sunnah", RAWATIB[i])) n += RAWATIB_RAKAT[i];
        return n;
    }

    public int streak(long now) {
        String k = worshipKey(now);
        if (salahCount(k) < 5) k = previousKey(k);
        int n = 0;
        while (salahCount(k) == 5 && n < 10000) { n++; k = previousKey(k); }
        return n;
    }

    public void toggle(String kind, String item, long now) {
        try {
            String key = worshipKey(now);
            JSONObject days = trackerDays();
            JSONObject d = days.optJSONObject(key);
            if (d == null) { d = new JSONObject(); }
            if (d.optJSONObject("salah") == null) d.put("salah", new JSONObject());
            if (d.optJSONObject("sunnah") == null) d.put("sunnah", new JSONObject());
            JSONObject m = d.getJSONObject(kind);
            if (m.has(item)) m.remove(item); else m.put(item, 1);
            d.put("at", now);
            days.put(key, d);
            prune(days);
        } catch (Exception ignored) {}
    }

    static void prune(JSONObject days) {
        TreeSet<String> keys = new TreeSet<>();
        Iterator<String> it = days.keys();
        while (it.hasNext()) keys.add(it.next());
        while (keys.size() > KEEP_DAYS) days.remove(keys.pollFirst());
    }

    // ── tasbih ────────────────────────────────────────────────────────────────

    /** the app's current dhikr {id, text, target, count, list} or null */
    public JSONObject tasbihInfo() { return snap == null ? null : snap.optJSONObject("tasbih"); }

    /** a dhikr of the list by id; an empty or unknown id → the app's current one */
    public JSONObject tasbihItem(String id) {
        JSONObject info = tasbihInfo();
        if (info == null) return null;
        JSONArray list = info.optJSONArray("list");
        if (id != null && !id.isEmpty() && list != null) {
            for (int i = 0; i < list.length(); i++) {
                JSONObject it = list.optJSONObject(i);
                if (it != null && id.equals(it.optString("id"))) return it;
            }
        }
        return info;
    }

    /** the count of a dhikr: the state's (per dhikr), else the app's count in the snapshot */
    public int tasbihCount(String id) {
        JSONObject item = tasbihItem(id);
        if (item == null) return 0;
        String key = item.optString("id");
        JSONObject ts = state.optJSONObject("tasbihs");
        JSONObject c = ts == null ? null : ts.optJSONObject(key);
        if (c != null) return Math.max(0, c.optInt("count"));
        JSONObject tb = state.optJSONObject("tasbih");
        if (tb != null && key.equals(tb.optString("id"))) return Math.max(0, tb.optInt("count"));
        return Math.max(0, item.optInt("count"));
    }

    public int tasbihCount() { return tasbihCount(""); }

    /** +1 on a dhikr (empty id: the app's current one); the legacy `tasbih` follows the app's current dhikr */
    public void tasbihIncrement(String id, long now) {
        JSONObject item = tasbihItem(id);
        JSONObject info = tasbihInfo();
        if (item == null || info == null) return;
        String key = item.optString("id");
        if (key.isEmpty()) return;
        try {
            int n = tasbihCount(key) + 1;
            JSONObject ts = state.optJSONObject("tasbihs");
            if (ts == null) { ts = new JSONObject(); state.put("tasbihs", ts); }
            ts.put(key, count(n, now));
            if (key.equals(info.optString("id"))) {
                JSONObject tb = count(n, now);
                tb.put("id", key);
                state.put("tasbih", tb);
            }
        } catch (Exception ignored) {}
    }

    public void tasbihIncrement(long now) { tasbihIncrement("", now); }

    // ── merge (the app's state ↔ the widgets') ───────────────────────────────

    /** per day the newer change wins; per dhikr likewise. Returns the merged state. */
    public static JSONObject merge(JSONObject mine, JSONObject other) {
        JSONObject out = parseState(mine.toString());
        JSONObject o = parseState(other == null ? "" : other.toString());
        try {
            JSONObject days = out.getJSONObject("tracker").getJSONObject("days");
            JSONObject od = o.getJSONObject("tracker").getJSONObject("days");
            Iterator<String> it = od.keys();
            while (it.hasNext()) {
                String k = it.next();
                JSONObject d = od.optJSONObject(k);
                if (d == null) continue;
                JSONObject m = days.optJSONObject(k);
                if (m == null || d.optDouble("at", 0) > m.optDouble("at", 0)) days.put(k, d);
            }
            prune(days);
            JSONObject ts = out.getJSONObject("tasbihs");
            JSONObject ots = o.getJSONObject("tasbihs");
            Iterator<String> ti = ots.keys();
            while (ti.hasNext()) {
                String k = ti.next();
                JSONObject c = ots.optJSONObject(k);
                if (c == null) continue;
                JSONObject m = ts.optJSONObject(k);
                if (m == null || c.optDouble("at", 0) > m.optDouble("at", 0)) ts.put(k, c);
            }
            JSONObject tb = o.optJSONObject("tasbih");
            JSONObject mt = out.optJSONObject("tasbih");
            if (tb != null && (mt == null || tb.optDouble("at", 0) > mt.optDouble("at", 0))) out.put("tasbih", tb);
            // the legacy count follows its dhikr's newest count
            mt = out.optJSONObject("tasbih");
            JSONObject c = mt == null ? null : ts.optJSONObject(mt.optString("id"));
            if (c != null && c.optDouble("at", 0) > mt.optDouble("at", 0)) {
                JSONObject n = count(c.optInt("count"), c.optLong("at"));
                n.put("id", mt.optString("id"));
                out.put("tasbih", n);
            }
        } catch (Exception ignored) {}
        return out;
    }

    // ── the sunnah of the moment ──────────────────────────────────────────────

    public static final class Sunnah {
        public final String key;   // null: a hint only
        public final String title, sub;
        Sunnah(String key, String title, String sub) { this.key = key; this.title = title; this.sub = sub; }
    }

    public Sunnah sunnahNow(long now) {
        JSONObject d = day(now);
        long fajr = time(d, "fajr");
        if (d == null || fajr < 0) return null;
        String wk = worshipKey(now);
        long sunrise = time(d, "sunrise"); if (sunrise < 0) sunrise = fajr + 90 * 60_000L;
        long duha = extraTime(d, "duha"); if (duha < 0) duha = sunrise + 15 * 60_000L;
        long dhuhr = time(d, "dhuhr"), asr = time(d, "asr"), maghrib = time(d, "maghrib"), isha = time(d, "isha");
        if (dhuhr < 0 || asr < 0 || maghrib < 0 || isha < 0) return null;
        if (now < fajr) return night(wk);
        if (now < sunrise) return !isDone(wk, "sunnah", "fajr_before") ? item("fajr_before", 2) : hint(t("duhaHint"));
        if (now < duha) return hint(t("duhaHint"));
        if (now < dhuhr) return !isDone(wk, "sunnah", "duha") ? item("duha", 2) : hint(t("s_dhuhr_before"));
        if (now < asr) {
            if (!isDone(wk, "sunnah", "dhuhr_before")) return item("dhuhr_before", 4);
            if (!isDone(wk, "sunnah", "dhuhr_after")) return item("dhuhr_after", 2);
            return hint(t("maghribHint"));
        }
        if (now < maghrib) { String note = d.optString("note", ""); return hint(note.isEmpty() ? t("maghribHint") : note); }
        if (now < isha) return !isDone(wk, "sunnah", "maghrib_after") ? item("maghrib_after", 2) : hint(t("s_isha_after"));
        return night(wk);
    }

    private Sunnah night(String wk) {
        if (!isDone(wk, "sunnah", "isha_after")) return item("isha_after", 2);
        if (!isDone(wk, "sunnah", "witr")) return item("witr", 1);
        return hint(t("mulk"));
    }

    private Sunnah item(String k, int rakat) { return new Sunnah(k, t("s_" + k), t("r_" + rakat)); }
    private Sunnah hint(String text) { return new Sunnah(null, text, ""); }

    /** Friday before Maghrib: Al-Kahf (with progress), the hour of response after Asr. {title, sub, url} or null */
    public String[] friday(long now) {
        JSONObject d = day(now);
        if (d == null || !d.optBoolean("friday")) return null;
        long maghrib = time(d, "maghrib"), asr = time(d, "asr");
        if (maghrib < 0 || now >= maghrib) return null;
        if (asr > 0 && now >= asr) return new String[]{t("ijaba"), t("ijabaSub"), "nuralquran://adhkar"};
        JSONObject k = snap.optJSONObject("kahf");
        int n = k != null && localKey(now).equals(k.optString("day")) ? k.optInt("n") : 0;
        if (n >= 110) return new String[]{t("friday"), t("salawat"), "nuralquran://adhkar"};
        String sub = n > 0 ? t("kahfRead", "n", num(n)).replace("{m}", num(110)) : t("fridaySunan");
        return new String[]{t("kahf"), sub, "nuralquran://reader?surah=18&ayah=" + Math.max(1, n)};
    }

    /** morning (Fajr → Asr), evening (Asr → Isha), sleep (Isha → Fajr) */
    public String adhkarSlot(long now) {
        JSONObject d = day(now);
        long fajr = time(d, "fajr"), asr = time(d, "asr"), isha = time(d, "isha");
        if (fajr > 0 && asr > 0 && isha > 0) {
            if (now < fajr || now >= isha) return "sleep";
            return now < asr ? "morning" : "evening";
        }
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(now);
        int h = c.get(Calendar.HOUR_OF_DAY);
        if (h >= 4 && h < 15) return "morning";
        return h < 20 ? "evening" : "sleep";
    }

    /** The next moment any widget's look changes (prayer times, +10 min, duha, last third, midnight). */
    public long nextBoundary(long now) {
        long best = Long.MAX_VALUE;
        JSONArray a = days();
        for (int i = 0; i < a.length(); i++) {
            JSONObject d = a.optJSONObject(i);
            if (d == null || d.optLong("end") <= now) continue;
            long[] cand = {d.optLong("start"), d.optLong("end"), extraTime(d, "duha"), extraTime(d, "lastThird")};
            for (long c : cand) if (c > now && c < best) best = c;
            for (String k : SALAH_SUNRISE) {
                long t = time(d, k);
                if (t > now && t < best) best = t;
                if (t > 0 && t + 600_000 > now && t + 600_000 < best) best = t + 600_000;
            }
            if (best != Long.MAX_VALUE) break;
        }
        return best == Long.MAX_VALUE ? -1 : best;
    }
}
