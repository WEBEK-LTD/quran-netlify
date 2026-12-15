package net.nuralquran.app.widgets;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;

import net.nuralquran.app.R;

import org.json.JSONObject;

import java.util.List;

/**
 * Home-screen widgets (Android). The app writes the data (NQWidgetsPlugin ← src/native/widgets.js);
 * this class draws every placed widget and schedules the next redraw at the next moment that
 * changes what they show (a prayer time, Duha, the last third of the night, midnight).
 * Countdowns run by themselves (Chronometer), so no per-minute updates are needed.
 */
public final class NQWidgets {
    static final String PREFS = "nq_widgets";
    static final String K_SNAPSHOT = "snapshot";
    static final String K_STATE = "state";

    static final int GOLD = 0xFFD6B267;
    static final int TEXT = 0xFFF1EBDC;
    static final int MUTED = 0xFFA9B6AC;
    static final int EMERALD = 0xFF3AA57D;

    private NQWidgets() {}

    static SharedPreferences prefs(Context ctx) { return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    static NQWidgetData load(Context ctx) {
        SharedPreferences p = prefs(ctx);
        return new NQWidgetData(p.getString(K_SNAPSHOT, ""), p.getString(K_STATE, ""));
    }

    static void saveState(Context ctx, NQWidgetData d) {
        prefs(ctx).edit().putString(K_STATE, d.state.toString()).apply();
    }

    /** The app's push: stores the snapshot, merges the state both ways, redraws. Returns the merged state. */
    public static synchronized String syncFromApp(Context ctx, String snapshot, String state) {
        SharedPreferences p = prefs(ctx);
        String oldSnap = p.getString(K_SNAPSHOT, "");
        String oldState = p.getString(K_STATE, "");
        JSONObject fromApp = NQWidgetData.parseState(state);
        JSONObject merged = NQWidgetData.merge(NQWidgetData.parseState(oldState), fromApp);
        String json = merged.toString();
        SharedPreferences.Editor e = p.edit().putString(K_STATE, json);
        boolean changed = !json.equals(oldState);
        if (snapshot != null && !snapshot.isEmpty() && !snapshot.equals(oldSnap)) { e.putString(K_SNAPSHOT, snapshot); changed = true; }
        e.apply();
        if (changed) updateAll(ctx);
        return json;
    }

    // ── drawing ────────────────────────────────────────────────────────────────

    public static void updateAll(Context ctx) {
        AppWidgetManager m = AppWidgetManager.getInstance(ctx);
        NQWidgetData d = load(ctx);
        long now = System.currentTimeMillis();
        for (Kind k : Kind.values()) {
            int[] ids;
            try { ids = m.getAppWidgetIds(new ComponentName(ctx, k.provider)); } catch (Exception ex) { continue; }
            if (ids == null) continue;
            for (int id : ids) {
                try { m.updateAppWidget(id, render(ctx, k, d, now)); } catch (Exception ignored) {}
            }
        }
        schedule(ctx, d, now);
    }

    enum Kind {
        PRAYER_SMALL(NQProviders.PrayerSmall.class), PRAYER_MEDIUM(NQProviders.PrayerMedium.class), PRAYER_LARGE(NQProviders.PrayerLarge.class),
        AYAH(NQProviders.Ayah.class), KHATMA(NQProviders.Khatma.class), TASBIH(NQProviders.Tasbih.class),
        ADHKAR(NQProviders.Adhkar.class), HIJRI(NQProviders.Hijri.class), SHORTCUTS(NQProviders.Shortcuts.class),
        SUNNAH(NQProviders.Sunnah.class), RAWATIB(NQProviders.Rawatib.class), TRACKER(NQProviders.Tracker.class),
        HIFZ(NQProviders.Hifz.class), RADIO(NQProviders.Radio.class), QIYAM(NQProviders.Qiyam.class);

        final Class<?> provider;
        Kind(Class<?> p) { provider = p; }
    }

    static RemoteViews render(Context ctx, Kind k, NQWidgetData d, long now) {
        if (d.snap == null) return setup(ctx, k == Kind.SHORTCUTS);
        switch (k) {
            case PRAYER_MEDIUM: return prayerMedium(ctx, d, now);
            case PRAYER_LARGE: return prayerLarge(ctx, d, now);
            case AYAH: return ayah(ctx, d, now);
            case SHORTCUTS: return shortcuts(ctx, d);
            case RAWATIB: return rawatib(ctx, d, now);
            case TRACKER: return tracker(ctx, d, now);
            default: return card(ctx, k, d, now);
        }
    }

    static RemoteViews setup(Context ctx, boolean shortcuts) {
        if (shortcuts) return shortcuts(ctx, null);
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.nq_widget_card);
        clearCard(v);
        v.setTextViewText(R.id.nq_big, ctx.getString(R.string.nq_widget_setup));
        v.setViewVisibility(R.id.nq_big, View.VISIBLE);
        v.setTextViewTextSize(R.id.nq_big, android.util.TypedValue.COMPLEX_UNIT_SP, 14);
        v.setOnClickPendingIntent(R.id.nq_root, open(ctx, "nuralquran://"));
        return v;
    }

    // ── the small card (most widgets) ────────────────────────────────────────

    static void clearCard(RemoteViews v) {
        for (int id : new int[]{R.id.nq_header, R.id.nq_ring_box, R.id.nq_big, R.id.nq_sub, R.id.nq_timer, R.id.nq_pill, R.id.nq_foot}) {
            v.setViewVisibility(id, View.GONE);
        }
    }

    static void text(RemoteViews v, int id, String s) {
        if (s == null || s.isEmpty()) { v.setViewVisibility(id, View.GONE); return; }
        v.setViewVisibility(id, View.VISIBLE);
        v.setTextViewText(id, s);
    }

    static void timer(RemoteViews v, int id, long target, long now) {
        if (target <= now) { v.setViewVisibility(id, View.GONE); return; }
        v.setViewVisibility(id, View.VISIBLE);
        v.setChronometer(id, SystemClock.elapsedRealtime() + (target - now), null, true);
        v.setChronometerCountDown(id, true);
    }

    static void ring(RemoteViews v, String center, int pct) {
        v.setViewVisibility(R.id.nq_ring_box, View.VISIBLE);
        v.setProgressBar(R.id.nq_ring, 100, Math.max(0, Math.min(100, pct)), false);
        v.setTextViewText(R.id.nq_ring_text, center);
    }

    static RemoteViews card(Context ctx, Kind k, NQWidgetData d, long now) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.nq_widget_card);
        clearCard(v);
        v.setTextViewTextSize(R.id.nq_big, android.util.TypedValue.COMPLEX_UNIT_SP, 22);
        String url = "nuralquran://";
        JSONObject day = d.day(now);
        switch (k) {
            case PRAYER_SMALL: {
                NQWidgetData.Focus f = d.focus(now);
                url = "nuralquran://prayer-times";
                if (f == null) { text(v, R.id.nq_big, ctx.getString(R.string.nq_widget_setup)); break; }
                text(v, R.id.nq_header, f.title);
                text(v, R.id.nq_big, f.name);
                text(v, R.id.nq_sub, f.label);
                if (f.justIn) text(v, R.id.nq_pill, d.t("now")); else timer(v, R.id.nq_timer, f.target, now);
                text(v, R.id.nq_foot, d.city());
                break;
            }
            case KHATMA: {
                JSONObject kh = d.snap.optJSONObject("khatma");
                text(v, R.id.nq_header, d.t("khatma"));
                if (kh != null) {
                    ring(v, kh.optString("pctLabel"), kh.optInt("pct"));
                    text(v, R.id.nq_foot, kh.optString("resume"));
                    url = kh.optString("url", "nuralquran://reader");
                } else {
                    ring(v, d.num(0), 0);
                    text(v, R.id.nq_foot, d.t("start"));
                    url = "nuralquran://reader";
                }
                break;
            }
            case TASBIH: {
                JSONObject tb = d.snap.optJSONObject("tasbih");
                url = "nuralquran://tasbih";
                if (tb == null) break;
                int count = d.tasbihCount();
                int target = Math.max(1, tb.optInt("target", 33));
                int shown = count % target == 0 ? (count > 0 ? target : 0) : count % target;
                text(v, R.id.nq_header, tb.optString("text"));
                ring(v, d.num(shown) + "\n" + d.num(target), Math.round(shown * 100f / target));
                text(v, R.id.nq_foot, d.t("plus"));
                v.setOnClickPendingIntent(R.id.nq_ring_box, action(ctx, "tasbih"));
                v.setOnClickPendingIntent(R.id.nq_foot, action(ctx, "tasbih"));
                break;
            }
            case ADHKAR: {
                String slot = d.adhkarSlot(now);
                text(v, R.id.nq_header, d.t(slot));
                text(v, R.id.nq_sub, d.t(slot + "Text"));
                text(v, R.id.nq_pill, d.t("start"));
                url = "nuralquran://adhkar?cat=" + slot;
                break;
            }
            case HIJRI: {
                text(v, R.id.nq_header, d.t("hijri"));
                if (day != null) {
                    v.setTextViewTextSize(R.id.nq_big, android.util.TypedValue.COMPLEX_UNIT_SP, 38);
                    text(v, R.id.nq_big, day.optString("hDay"));
                    v.setTextColor(R.id.nq_big, GOLD);
                    text(v, R.id.nq_sub, day.optString("hMonth"));
                    text(v, R.id.nq_foot, day.optString("note"));
                }
                url = "nuralquran://prayer-times";
                break;
            }
            case SUNNAH: {
                String[] fr = d.friday(now);
                url = "nuralquran://prayer-times#tracker";
                if (fr != null) {
                    text(v, R.id.nq_header, d.t("friday"));
                    v.setTextViewTextSize(R.id.nq_big, android.util.TypedValue.COMPLEX_UNIT_SP, 18);
                    text(v, R.id.nq_big, fr[0]);
                    text(v, R.id.nq_sub, fr[1]);
                    url = fr[2];
                    break;
                }
                NQWidgetData.Sunnah s = d.sunnahNow(now);
                text(v, R.id.nq_header, d.t("sunnahNow"));
                if (s != null) {
                    v.setTextViewTextSize(R.id.nq_big, android.util.TypedValue.COMPLEX_UNIT_SP, 18);
                    text(v, R.id.nq_big, s.title);
                    text(v, R.id.nq_sub, s.sub);
                    if (s.key != null) {
                        text(v, R.id.nq_pill, d.t("prayed"));
                        v.setOnClickPendingIntent(R.id.nq_pill, action(ctx, "sunnah/" + s.key));
                    }
                }
                break;
            }
            case HIFZ: {
                JSONObject h = d.snap.optJSONObject("hifz");
                text(v, R.id.nq_header, d.t("hifz"));
                v.setTextViewTextSize(R.id.nq_big, android.util.TypedValue.COMPLEX_UNIT_SP, 19);
                if (h != null) {
                    text(v, R.id.nq_big, h.optString("title"));
                    text(v, R.id.nq_sub, h.optString("range"));
                    boolean done = NQWidgetData.localKey(now).equals(h.optString("doneDay"));
                    text(v, R.id.nq_pill, done ? d.t("hifzDone") : d.t("hifzStart"));
                } else {
                    text(v, R.id.nq_big, d.t("hifzNone"));
                }
                url = "nuralquran://hifz";
                break;
            }
            case RADIO: {
                JSONObject r = d.snap.optJSONObject("radio");
                String id = r == null ? "" : r.optString("id");
                boolean playing = r != null && r.optBoolean("playing");
                text(v, R.id.nq_header, playing ? d.t("radio") + " · " + d.t("live") : d.t("radio"));
                text(v, R.id.nq_sub, id.isEmpty() ? d.t("chooseStation") : d.t("lastStation"));
                v.setTextViewTextSize(R.id.nq_big, android.util.TypedValue.COMPLEX_UNIT_SP, 18);
                text(v, R.id.nq_big, r == null || r.optString("name").isEmpty() ? d.t("radio") : r.optString("name"));
                text(v, R.id.nq_pill, (playing ? "■  " : "▶  ") + (playing ? d.t("stop") : d.t("play")));
                url = id.isEmpty() ? "nuralquran://radio" : playing ? "nuralquran://radio?stop=1" : "nuralquran://radio?play=" + Uri.encode(id);
                break;
            }
            case QIYAM: {
                url = "nuralquran://adhkar";
                if (day == null) break;
                long fajr = NQWidgetData.time(day, "fajr"), dhuhr = NQWidgetData.time(day, "dhuhr");
                long duha = NQWidgetData.extraTime(day, "duha");
                if (fajr > 0 && dhuhr > 0 && now >= fajr && now < dhuhr && duha > 0) {
                    text(v, R.id.nq_header, d.t("s_duha"));
                    v.setTextViewTextSize(R.id.nq_big, android.util.TypedValue.COMPLEX_UNIT_SP, 18);
                    text(v, R.id.nq_big, d.t("duhaFrom", "t", NQWidgetData.extraLabel(day, "duha")));
                    if (now < duha) timer(v, R.id.nq_timer, duha, now);
                    else text(v, R.id.nq_foot, d.t("p_dhuhr") + " " + NQWidgetData.label(day, "dhuhr"));
                } else {
                    JSONObject night = day;
                    if (fajr > 0 && now < fajr) {
                        int i = d.dayIndex(day);
                        night = i > 0 ? d.dayAt(i - 1) : null;
                    }
                    long lt = NQWidgetData.extraTime(night, "lastThird");
                    text(v, R.id.nq_header, d.t("qiyam"));
                    text(v, R.id.nq_sub, d.t("lastThird"));
                    text(v, R.id.nq_big, lt > 0 ? NQWidgetData.extraLabel(night, "lastThird") : "—");
                    v.setTextColor(R.id.nq_big, GOLD);
                    if (lt > now) timer(v, R.id.nq_timer, lt, now);
                    else {
                        String f = fajr > 0 && now < fajr ? NQWidgetData.label(day, "fajr") : NQWidgetData.extraLabel(day, "fajrNext");
                        if (!f.isEmpty()) text(v, R.id.nq_foot, d.t("p_fajr") + " " + f);
                    }
                }
                break;
            }
            default: break;
        }
        v.setOnClickPendingIntent(R.id.nq_root, open(ctx, url));
        return v;
    }

    // ── prayer times, medium and large ───────────────────────────────────────

    static final int[] CELL = {R.id.nq_c0, R.id.nq_c1, R.id.nq_c2, R.id.nq_c3, R.id.nq_c4};
    static final int[] CELL_NAME = {R.id.nq_c0_n, R.id.nq_c1_n, R.id.nq_c2_n, R.id.nq_c3_n, R.id.nq_c4_n};
    static final int[] CELL_TIME = {R.id.nq_c0_t, R.id.nq_c1_t, R.id.nq_c2_t, R.id.nq_c3_t, R.id.nq_c4_t};

    /** a row of cells drawn left to right: the first item goes to the right in Arabic / Urdu */
    static int slot(NQWidgetData d, int i, int n) { return d.rtl() ? n - 1 - i : i; }

    /** two-sided header: «start» text on the reading side, «end» text on the other */
    static void sides(RemoteViews v, NQWidgetData d, int left, int right, String start, String end) {
        v.setTextViewText(d.rtl() ? right : left, start);
        v.setTextViewText(d.rtl() ? left : right, end);
    }

    static RemoteViews prayerMedium(Context ctx, NQWidgetData d, long now) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.nq_widget_prayer_medium);
        NQWidgetData.Focus f = d.focus(now);
        JSONObject day = d.day(now);
        sides(v, d, R.id.nq_top_l, R.id.nq_top_r, f == null ? "" : f.title, day == null ? "" : day.optString("hijri"));
        // the prayer name on the reading side; its countdown (or «now») right after it on the other side
        int nameOn = d.rtl() ? R.id.nq_mid_r : R.id.nq_mid_l;
        v.setTextViewText(nameOn, f == null ? "" : f.name + "  " + f.label);
        v.setViewVisibility(d.rtl() ? R.id.nq_mid_l : R.id.nq_mid_r, View.GONE);
        int timerOn = d.rtl() ? R.id.nq_timer_l : R.id.nq_timer_r;
        int nowOn = d.rtl() ? R.id.nq_now_l : R.id.nq_now_r;
        if (f != null && f.justIn) text(v, nowOn, d.t("now"));
        else if (f != null) timer(v, timerOn, f.target, now);
        List<NQWidgetData.Prayer> list = d.prayers(day, false);
        NQWidgetData.Prayer next = d.next(now);
        for (int i = 0; i < 5; i++) {
            int s = slot(d, i, 5);
            if (i >= list.size()) { v.setViewVisibility(CELL[s], View.INVISIBLE); continue; }
            NQWidgetData.Prayer p = list.get(i);
            boolean hi = next != null && next.at == p.at;
            v.setViewVisibility(CELL[s], View.VISIBLE);
            v.setTextViewText(CELL_NAME[s], p.name);
            v.setTextViewText(CELL_TIME[s], p.label);
            v.setTextColor(CELL_NAME[s], hi ? GOLD : TEXT);
            v.setTextColor(CELL_TIME[s], hi ? GOLD : TEXT);
            v.setInt(CELL[s], "setBackgroundResource", hi ? R.drawable.nq_cell_hi : R.drawable.nq_cell);
        }
        v.setOnClickPendingIntent(R.id.nq_root, open(ctx, "nuralquran://prayer-times"));
        return v;
    }

    static final int[] ROW = {R.id.nq_r0, R.id.nq_r1, R.id.nq_r2, R.id.nq_r3, R.id.nq_r4, R.id.nq_r5};
    static final int[] ROW_L = {R.id.nq_r0_l, R.id.nq_r1_l, R.id.nq_r2_l, R.id.nq_r3_l, R.id.nq_r4_l, R.id.nq_r5_l};
    static final int[] ROW_R = {R.id.nq_r0_r, R.id.nq_r1_r, R.id.nq_r2_r, R.id.nq_r3_r, R.id.nq_r4_r, R.id.nq_r5_r};

    static RemoteViews prayerLarge(Context ctx, NQWidgetData d, long now) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.nq_widget_prayer_large);
        JSONObject day = d.day(now);
        String city = d.city();
        sides(v, d, R.id.nq_top_l, R.id.nq_top_r, city.isEmpty() ? d.t("next") : city, day == null ? "" : day.optString("hijri"));
        List<NQWidgetData.Prayer> list = d.prayers(day, true);
        NQWidgetData.Prayer next = d.next(now);
        for (int i = 0; i < 6; i++) {
            if (i >= list.size()) { v.setViewVisibility(ROW[i], View.GONE); continue; }
            NQWidgetData.Prayer p = list.get(i);
            boolean hi = next != null && next.at == p.at;
            v.setViewVisibility(ROW[i], View.VISIBLE);
            sides(v, d, ROW_L[i], ROW_R[i], p.name, p.label);
            v.setTextColor(ROW_L[i], hi ? GOLD : TEXT);
            v.setTextColor(ROW_R[i], hi ? GOLD : TEXT);
            v.setInt(ROW[i], "setBackgroundResource", hi ? R.drawable.nq_cell_hi : R.drawable.nq_transparent);
        }
        NQWidgetData.Focus f = d.focus(now);
        if (f != null && !f.justIn) {
            v.setTextViewText(R.id.nq_sub, f.title + " · " + f.name);
            timer(v, R.id.nq_timer, f.target, now);
        } else {
            v.setTextViewText(R.id.nq_sub, f == null ? "" : d.t("now") + " · " + f.name);
            v.setViewVisibility(R.id.nq_timer, View.GONE);
        }
        JSONObject a = day == null ? null : day.optJSONObject("ayah");
        if (a != null && !a.optString("text").isEmpty()) {
            v.setViewVisibility(R.id.nq_ayah_box, View.VISIBLE);
            v.setTextViewText(R.id.nq_ayah_head, d.t("ayah"));
            v.setTextViewText(R.id.nq_ayah, a.optString("text"));
            v.setTextViewText(R.id.nq_ayah_ref, a.optString("ref"));
        } else {
            v.setViewVisibility(R.id.nq_ayah_box, View.GONE);
        }
        v.setOnClickPendingIntent(R.id.nq_root, open(ctx, "nuralquran://prayer-times"));
        return v;
    }

    static RemoteViews ayah(Context ctx, NQWidgetData d, long now) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.nq_widget_ayah);
        JSONObject day = d.day(now);
        JSONObject a = day == null ? null : day.optJSONObject("ayah");
        v.setTextViewText(R.id.nq_header, d.t("ayah"));
        v.setTextViewText(R.id.nq_ayah, a == null ? ctx.getString(R.string.nq_widget_setup) : a.optString("text"));
        v.setTextViewText(R.id.nq_ayah_ref, a == null ? "" : a.optString("ref"));
        v.setOnClickPendingIntent(R.id.nq_root, open(ctx, a == null ? "nuralquran://daily-ayah" : a.optString("url", "nuralquran://daily-ayah")));
        return v;
    }

    // ── shortcuts ────────────────────────────────────────────────────────────

    static final int[] TILE = {R.id.nq_t0, R.id.nq_t1, R.id.nq_t2, R.id.nq_t3};
    static final int[] TILE_TEXT = {R.id.nq_t0_text, R.id.nq_t1_text, R.id.nq_t2_text, R.id.nq_t3_text};

    static RemoteViews shortcuts(Context ctx, NQWidgetData d) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.nq_widget_shortcuts);
        String[] keys = {"mushaf", "qibla", "radio", "adhkar"};
        int[] fallback = {R.string.nq_w_mushaf, R.string.nq_w_qibla, R.string.nq_w_radio, R.string.nq_w_adhkar};
        String[] urls = {"nuralquran://reader", "nuralquran://qibla", "nuralquran://radio", "nuralquran://adhkar"};
        boolean rtl = d == null ? isRtlDevice() : d.rtl();
        for (int i = 0; i < 4; i++) {
            int s = rtl ? 3 - i : i;
            String label = d == null ? "" : d.t(keys[i]);
            v.setTextViewText(TILE_TEXT[s], label.isEmpty() ? ctx.getString(fallback[i]) : label);
            v.setOnClickPendingIntent(TILE[s], open(ctx, urls[i]));
        }
        return v;
    }

    static boolean isRtlDevice() {
        return android.text.TextUtils.getLayoutDirectionFromLocale(java.util.Locale.getDefault()) == View.LAYOUT_DIRECTION_RTL;
    }

    // ── the rawatib grid (medium) ─────────────────────────────────────────────

    static final int[] GRID = {R.id.nq_g0, R.id.nq_g1, R.id.nq_g2, R.id.nq_g3, R.id.nq_g4, R.id.nq_g5};

    static RemoteViews rawatib(Context ctx, NQWidgetData d, long now) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.nq_widget_rawatib);
        String wk = d.worshipKey(now);
        sides(v, d, R.id.nq_top_l, R.id.nq_top_r, d.t("rawatib"), d.t("rakatOf", "n", d.num(d.rakatDone(wk))));
        for (int i = 0; i < 6; i++) {
            // two rows of three; each row reads from the reading side
            int row = i / 3, col = i % 3;
            int s = row * 3 + (d.rtl() ? 2 - col : col);
            String key = NQWidgetData.RAWATIB[i];
            boolean on = d.isDone(wk, "sunnah", key);
            v.setTextViewText(GRID[s], (on ? "✓ " : "") + d.t("slot_" + key) + "\n" + d.t("r_" + NQWidgetData.RAWATIB_RAKAT[i]));
            v.setTextColor(GRID[s], on ? EMERALD : TEXT);
            v.setInt(GRID[s], "setBackgroundResource", on ? R.drawable.nq_cell_on : R.drawable.nq_cell);
            v.setOnClickPendingIntent(GRID[s], action(ctx, "sunnah/" + key));
        }
        String[] fr = d.friday(now);
        v.setTextViewText(R.id.nq_foot, fr != null ? fr[0] + " · " + fr[1] : d.t("hadith"));
        v.setTextColor(R.id.nq_foot, fr != null ? GOLD : MUTED);
        v.setOnClickPendingIntent(R.id.nq_root, open(ctx, fr != null ? fr[2] : "nuralquran://prayer-times#tracker"));
        return v;
    }

    // ── my prayers today (medium) ─────────────────────────────────────────────

    static final int[] DOT = {R.id.nq_d0, R.id.nq_d1, R.id.nq_d2, R.id.nq_d3, R.id.nq_d4};
    static final int[] DOT_C = {R.id.nq_d0_c, R.id.nq_d1_c, R.id.nq_d2_c, R.id.nq_d3_c, R.id.nq_d4_c};
    static final int[] DOT_N = {R.id.nq_d0_n, R.id.nq_d1_n, R.id.nq_d2_n, R.id.nq_d3_n, R.id.nq_d4_n};

    static RemoteViews tracker(Context ctx, NQWidgetData d, long now) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.nq_widget_tracker);
        String wk = d.worshipKey(now);
        int n = d.salahCount(wk);
        sides(v, d, R.id.nq_top_l, R.id.nq_top_r, d.t("myPrayers"), d.t("ofFive", "n", d.num(n)));
        JSONObject day = d.day(now);
        for (int i = 0; i < 5; i++) {
            int s = slot(d, i, 5);
            String k = NQWidgetData.SALAH[i];
            boolean on = d.isDone(wk, "salah", k);
            long t = NQWidgetData.time(day, k);
            boolean due = t < 0 || t <= now;
            v.setTextViewText(DOT_C[s], on ? "✓" : "");
            v.setInt(DOT_C[s], "setBackgroundResource", on ? R.drawable.nq_circle_on : R.drawable.nq_circle_off);
            v.setTextViewText(DOT_N[s], d.t("p_" + k));
            v.setTextColor(DOT_N[s], on || due ? TEXT : MUTED);
            v.setOnClickPendingIntent(DOT[s], action(ctx, "salah/" + k));
        }
        int streak = d.streak(now);
        v.setTextViewText(R.id.nq_foot, streak > 0 ? d.t("streak", "d", d.daysPhrase(streak)) : d.t("tapHint"));
        v.setOnClickPendingIntent(R.id.nq_root, open(ctx, "nuralquran://prayer-times#tracker"));
        return v;
    }

    // ── intents ──────────────────────────────────────────────────────────────

    static PendingIntent open(Context ctx, String url) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        i.setPackage(ctx.getPackageName());
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(ctx, url.hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static PendingIntent action(Context ctx, String what) {
        Intent i = new Intent(ctx, NQWidgetReceiver.class);
        i.setAction(NQWidgetReceiver.ACTION);
        i.setData(Uri.parse("nqw://" + what));
        return PendingIntent.getBroadcast(ctx, what.hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    // ── the next redraw ──────────────────────────────────────────────────────

    static boolean anyPlaced(Context ctx) {
        AppWidgetManager m = AppWidgetManager.getInstance(ctx);
        for (Kind k : Kind.values()) {
            try {
                int[] ids = m.getAppWidgetIds(new ComponentName(ctx, k.provider));
                if (ids != null && ids.length > 0) return true;
            } catch (Exception ignored) {}
        }
        return false;
    }

    static void schedule(Context ctx, NQWidgetData d, long now) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent i = new Intent(ctx, NQWidgetReceiver.class).setAction(NQWidgetReceiver.TICK);
        PendingIntent pi = PendingIntent.getBroadcast(ctx, 7101, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        am.cancel(pi);
        if (!anyPlaced(ctx)) return;
        long next = d.nextBoundary(now);
        long cap = now + 6 * 3600_000L;
        if (next <= now || next > cap) next = cap;
        next += 1000;
        // RTC (no wake-up): the widgets are only seen with the screen on, and a missed alarm fires on wake
        boolean exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
        try {
            if (exact) am.setExact(AlarmManager.RTC, next, pi); else am.set(AlarmManager.RTC, next, pi);
        } catch (SecurityException e) {
            am.set(AlarmManager.RTC, next, pi);
        }
    }
}
