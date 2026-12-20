import net.nuralquran.app.widgets.NQCalc;
import net.nuralquran.app.widgets.NQWidgetData;

import org.json.JSONArray;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.Arrays;
import java.util.TimeZone;

/**
 * Off-device check of the widgets' own calculations (no Android SDK needed): android/widgets-check/run.sh
 *  - prayer times (NQCalc) against src/praytimes.js results: scripts/fixtures/widget-calc.json → prayer
 *  - the Hijri date (NQHijriIcu, compiled against com.ibm.icu) against src/hijri.js: → hijri
 *  - days built natively (NQWidgetData.buildDay) against the app's days in scripts/fixtures/widget-snapshot.json
 *  - per-dhikr tasbih counts and the state merge
 */
public class NQWidgetsCheck {
    static int failed = 0, passed = 0;

    static void ok(boolean c, String msg) {
        if (c) passed++; else { failed++; System.out.println("  FAIL " + msg); }
    }

    static String read(String p) throws Exception { return new String(Files.readAllBytes(Paths.get(p)), StandardCharsets.UTF_8); }

    static int[] ymd(String s) { String[] p = s.split("-"); return new int[]{Integer.parseInt(p[0]), Integer.parseInt(p[1]), Integer.parseInt(p[2])}; }

    public static void main(String[] a) throws Exception {
        String root = a.length > 0 ? a[0] : ".";
        System.out.println("device zone: " + TimeZone.getDefault().getID());
        JSONObject calc = new JSONObject(read(root + "/scripts/fixtures/widget-calc.json"));

        // ── prayer times ──
        JSONArray pr = calc.getJSONArray("prayer");
        String[] names = {"Fajr", "Sunrise", "Dhuhr", "Asr", "Maghrib", "Isha"};
        int before = failed;
        for (int i = 0; i < pr.length(); i++) {
            JSONObject c = pr.getJSONObject(i);
            int[] d = ymd(c.getString("date"));
            TimeZone z = NQCalc.zone(c.getString("tz"));
            int[] m = NQCalc.prayerMinutes(d[0], d[1], d[2], c.getDouble("lat"), c.getDouble("lon"), NQCalc.Method.from(c.getJSONObject("m")), NQCalc.tzOffsetHours(z, d[0], d[1], d[2]));
            JSONObject want = c.getJSONObject("times");
            for (int k = 0; k < 6; k++) {
                String got = NQCalc.hhmm(m[k]);
                ok(got.equals(want.getString(names[k])), c.getString("tz") + " " + c.getString("date") + " " + names[k] + ": " + got + " ≠ " + want.getString(names[k]));
            }
        }
        System.out.println("prayer times: " + pr.length() + " cases × 6, " + (failed - before) + " failed");

        // ── Hijri ──
        NQCalc.hijri = new net.nuralquran.app.widgets.NQHijriIcu();
        JSONArray hj = calc.getJSONArray("hijri");
        before = failed;
        for (int i = 0; i < hj.length(); i++) {
            JSONObject c = hj.getJSONObject(i);
            int[] h = NQCalc.hijri(ymd(c.getString("date")), c.getInt("adjust"));
            int[] want = {c.getInt("y"), c.getInt("m"), c.getInt("d")};
            ok(Arrays.equals(h, want), "hijri " + c.getString("date") + " adjust " + c.getInt("adjust") + ": " + Arrays.toString(h) + " ≠ " + Arrays.toString(want));
        }
        System.out.println("hijri: " + hj.length() + " cases, " + (failed - before) + " failed");

        // ── days built natively vs the app's ──
        String snapJson = read(root + "/scripts/fixtures/widget-snapshot.json");
        NQWidgetData data = new NQWidgetData(snapJson, "");
        JSONObject snap = data.snap;
        JSONArray days = snap.getJSONArray("days");
        java.util.Set<String> simpleNotes = new java.util.HashSet<>();
        for (String k : new String[]{"n_arafa", "n_fitr", "n_adha", "n_ashura", "n_white", "n_whiteSoon", "n_mon", "n_thu"}) simpleNotes.add(data.t(k));
        before = failed;
        int timeMismatch = 0, times = 0;
        for (int i = 0; i < days.length(); i++) {
            JSONObject want = days.getJSONObject(i);
            String key = want.getString("d");
            JSONObject got = data.buildDay(data.loc(), ymd(key));
            ok(got != null, key + ": no day");
            if (got == null) continue;
            for (String f : new String[]{"start", "end", "wd"}) ok(got.optLong(f) == want.optLong(f), key + " " + f + ": " + got.opt(f) + " ≠ " + want.opt(f));
            for (String f : new String[]{"hijri", "hDay", "hMonth", "ramadan"}) ok(got.optString(f).equals(want.optString(f)), key + " " + f + ": " + got.opt(f) + " ≠ " + want.opt(f));
            ok(got.optBoolean("friday") == want.optBoolean("friday"), key + " friday");
            String wn = want.optString("note");
            ok(got.optString("note").equals(simpleNotes.contains(wn) ? wn : ""), key + " note: «" + got.optString("note") + "» for «" + wn + "»");
            // (the app counts the day of the year between device-local midnights, so in a zone with
            // summer time its verse moves by one day for part of the year; the port does the same,
            // and the reference was made in UTC)
            if (!TimeZone.getDefault().useDaylightTime()) ok(got.getJSONObject("ayah").optString("ref").equals(want.getJSONObject("ayah").optString("ref")), key + " ayah: " + got.getJSONObject("ayah").optString("ref") + " ≠ " + want.getJSONObject("ayah").optString("ref"));
            JSONObject gt = got.getJSONObject("times"), wt = want.getJSONObject("times");
            for (String k : NQCalc.KEYS) {
                times++;
                boolean same = gt.getJSONObject(k).getLong("t") == wt.getJSONObject(k).getLong("t") && gt.getJSONObject(k).getString("l").equals(wt.getJSONObject(k).getString("l"));
                if (!same) { timeMismatch++; System.out.println("  time " + key + " " + k + ": " + gt.getJSONObject(k) + " vs app " + wt.getJSONObject(k)); }
            }
            for (String k : new String[]{"lastThird", "fajrNext", "duha"}) {
                times++;
                if (!want.has(k)) continue;
                boolean same = got.getJSONObject(k).getLong("t") == want.getJSONObject(k).getLong("t") && got.getJSONObject(k).getString("l").equals(want.getJSONObject(k).getString("l"));
                if (!same) { timeMismatch++; System.out.println("  time " + key + " " + k + ": " + got.getJSONObject(k) + " vs app " + want.getJSONObject(k)); }
            }
        }
        ok(timeMismatch == 0, "snapshot day times: " + timeMismatch + " of " + times + " differ");
        System.out.println("snapshot days rebuilt: " + days.length() + ", " + (failed - before) + " failed (times compared: " + times + ")");

        // labels: 12-hour / 24-hour and digits
        JSONObject ar = new JSONObject(snapJson);
        ar.put("lang", "ar"); ar.put("digits", "arab");
        ar.getJSONObject("L").put("am", "ص").put("pm", "م").put("h12", "1");
        NQWidgetData dAr = new NQWidgetData(ar.toString(), "");
        ok(dAr.timeLabel(5 * 60 + 7).equals("٥:٠٧ ص"), "ar label " + dAr.timeLabel(5 * 60 + 7));
        ok(dAr.timeLabel(0).equals("١٢:٠٠ ص") && dAr.timeLabel(12 * 60 + 30).equals("١٢:٣٠ م"), "ar label noon/midnight");
        JSONObject tr = new JSONObject(snapJson);
        tr.put("lang", "tr"); tr.put("digits", "latn"); tr.getJSONObject("L").put("h12", "");
        ok(new NQWidgetData(tr.toString(), "").timeLabel(17 * 60 + 5).equals("17:05"), "tr label");
        JSONObject ur = new JSONObject(snapJson);
        ur.put("lang", "ur"); ur.put("digits", "arabext"); ur.getJSONObject("L").put("h12", "");
        ok(new NQWidgetData(ur.toString(), "").timeLabel(4 * 60 + 9).equals("۰۴:۰۹"), "ur label");

        // ── carried on past the snapshot (the app not opened for weeks) ──
        long last = days.getJSONObject(days.length() - 1).getLong("end");
        long later = last + 40L * 86400000L + 5 * 3600000L;
        NQWidgetData ext = data.extended(later);
        ok(ext.day(later) != null, "a day 40 days after the snapshot");
        ok(ext.next(later) != null, "a next prayer 40 days after the snapshot");
        ok(ext.focus(later) != null, "a countdown 40 days after the snapshot");
        ok(!ext.day(later).optString("hijri").isEmpty(), "a Hijri date 40 days after the snapshot");
        ok(ext.nextBoundary(later) > later, "a next redraw 40 days after the snapshot");
        ok(data.extended(days.getJSONObject(3).getLong("start") + 3600000L).days().length() == days.length(), "inside the snapshot: its own days only");

        // ── another city ──
        NQWidgetData.Loc mk = null;
        for (NQWidgetData.Loc l : data.cities()) if ("makkah".equals(l.id)) mk = l;
        ok(mk != null && data.cities().size() == snap.getJSONArray("cities").length(), "cities parsed");
        NQWidgetData city = data.forCity(mk, later);
        ok(city.city().equals("Makkah") && city.next(later) != null, "Makkah widget: name and next prayer");
        // its times equal the reference calculation for that city
        int[] today = NQCalc.ymdIn(NQCalc.zone("Asia/Riyadh"), later);
        int[] mm = NQCalc.prayerMinutes(today[0], today[1], today[2], mk.lat, mk.lon, mk.m, 3);
        ok(NQCalc.minutesIn(NQCalc.zone("Asia/Riyadh"), NQWidgetData.time(city.day(later), "isha")) == mm[5], "Makkah isha in Riyadh time");
        ok(mm[5] - mm[4] == 90, "Makkah: isha = maghrib + 90 min");

        // the Asr school: factor 2 (Hanafi) is later; a stored city keeps it
        JSONObject cairo = pr.getJSONObject(0);
        JSONObject hm = new JSONObject(cairo.getJSONObject("m").toString()).put("asr", 2);
        int[] cd = ymd(cairo.getString("date"));
        double off = NQCalc.tzOffsetHours(NQCalc.zone("Africa/Cairo"), cd[0], cd[1], cd[2]);
        int[] shafii = NQCalc.prayerMinutes(cd[0], cd[1], cd[2], cairo.getDouble("lat"), cairo.getDouble("lon"), NQCalc.Method.from(cairo.getJSONObject("m")), off);
        int[] hanafi = NQCalc.prayerMinutes(cd[0], cd[1], cd[2], cairo.getDouble("lat"), cairo.getDouble("lon"), NQCalc.Method.from(hm), off);
        ok(hanafi[3] > shafii[3] + 20 && hanafi[0] == shafii[0] && hanafi[5] == shafii[5], "Hanafi Asr later, the rest unchanged: " + NQCalc.hhmm(shafii[3]) + " → " + NQCalc.hhmm(hanafi[3]));
        NQWidgetData.Loc back = NQWidgetData.Loc.from(new JSONObject(NQWidgetData.Loc.from(new JSONObject().put("lat", 1).put("lon", 2).put("tz", "UTC").put("m", hm), "x", "X", 0).toJson().toString()), "", "", 0);
        ok(back.m.asr == 2 && back.name.equals("X") && back.id.equals("x"), "a stored city keeps its Asr school, id and name");

        // ── tasbih ──
        NQWidgetData t = new NQWidgetData(snapJson, "");
        ok(t.tasbihCount("subhan") == 12 && t.tasbihCount("custom") == 5 && t.tasbihCount("") == 5, "tasbih counts from the snapshot list");
        ok(t.tasbihItem("custom").optString("text").equals("يا حي يا قيوم"), "custom dhikr text");
        ok(t.tasbihItem("nope").optString("id").equals("custom"), "unknown dhikr → the app's current");
        t.tasbihIncrement("subhan", 1000);
        ok(t.tasbihCount("subhan") == 13 && t.state.optJSONObject("tasbih") == null, "+1 on another dhikr leaves the legacy count");
        t.tasbihIncrement("", 2000);
        ok(t.tasbihCount("custom") == 6 && t.state.getJSONObject("tasbih").optInt("count") == 6 && t.state.getJSONObject("tasbih").optString("id").equals("custom"), "+1 on the current dhikr updates the legacy count");
        JSONObject app = new JSONObject("{\"v\":2,\"tracker\":{\"days\":{}},\"tasbih\":{\"id\":\"custom\",\"count\":9,\"at\":1500},\"tasbihs\":{\"subhan\":{\"count\":40,\"at\":3000},\"custom\":{\"count\":9,\"at\":1500},\"alhamd\":{\"count\":2,\"at\":10}}}");
        JSONObject m = NQWidgetData.merge(t.state, app);
        ok(m.getJSONObject("tasbihs").getJSONObject("subhan").getInt("count") == 40, "merge: the app's newer count wins");
        ok(m.getJSONObject("tasbihs").getJSONObject("custom").getInt("count") == 6, "merge: the widget's newer count wins");
        ok(m.getJSONObject("tasbihs").getJSONObject("alhamd").getInt("count") == 2, "merge: a dhikr only one side has");
        ok(m.getJSONObject("tasbih").getInt("count") == 6, "merge: legacy count follows the newest");
        JSONObject v1 = new JSONObject("{\"tracker\":{\"days\":{}},\"tasbih\":{\"id\":\"akbar\",\"count\":7,\"at\":5}}");
        NQWidgetData old = new NQWidgetData(snapJson, v1.toString());
        ok(old.tasbihCount("akbar") == 7 && old.state.getInt("v") == 2, "a v1 state's count is kept");

        System.out.println(passed + " passed, " + failed + " failed");
        if (failed > 0) System.exit(1);
    }
}
