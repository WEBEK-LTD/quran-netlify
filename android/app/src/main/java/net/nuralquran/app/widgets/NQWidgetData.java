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
 * of the day, the khatma, hifz, tasbih and radio, every label in the app's language.
 * The state (tracker ticks, tasbih count) is changed by the widgets and merged with the app's
 * (per day, the newer change wins).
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

    public NQWidgetData(String snapshotJson, String stateJson) {
        JSONObject s = null;
        try { if (snapshotJson != null && !snapshotJson.isEmpty()) s = new JSONObject(snapshotJson); } catch (Exception ignored) {}
        snap = s;
        state = parseState(stateJson);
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
    public String city() { return snap == null ? "" : snap.optString("city", ""); }

    public String num(long n) {
        String s = String.valueOf(n);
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

    public JSONArray days() {
        JSONArray a = snap == null ? null : snap.optJSONArray("days");
        return a == null ? new JSONArray() : a;
    }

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

    static JSONObject parseState(String json) {
        JSONObject s = null;
        try { if (json != null && !json.isEmpty()) s = new JSONObject(json); } catch (Exception ignored) {}
        if (s == null) s = new JSONObject();
        try {
            if (s.optJSONObject("tracker") == null) s.put("tracker", new JSONObject());
            if (s.getJSONObject("tracker").optJSONObject("days") == null) s.getJSONObject("tracker").put("days", new JSONObject());
            s.put("v", 1);
        } catch (Exception ignored) {}
        return s;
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

    public int tasbihCount() {
        JSONObject info = snap == null ? null : snap.optJSONObject("tasbih");
        if (info == null) return 0;
        JSONObject tb = state.optJSONObject("tasbih");
        if (tb != null && tb.optString("id").equals(info.optString("id"))) return tb.optInt("count");
        return info.optInt("count");
    }

    public void tasbihIncrement(long now) {
        JSONObject info = snap == null ? null : snap.optJSONObject("tasbih");
        if (info == null) return;
        try {
            JSONObject tb = new JSONObject();
            tb.put("id", info.optString("id"));
            tb.put("count", tasbihCount() + 1);
            tb.put("at", now);
            state.put("tasbih", tb);
        } catch (Exception ignored) {}
    }

    // ── merge (the app's state ↔ the widgets') ───────────────────────────────

    /** per day the newer change wins; the tasbih likewise. Returns the merged state. */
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
            JSONObject tb = o.optJSONObject("tasbih");
            JSONObject mt = out.optJSONObject("tasbih");
            if (tb != null && (mt == null || tb.optDouble("at", 0) > mt.optDouble("at", 0))) out.put("tasbih", tb);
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
