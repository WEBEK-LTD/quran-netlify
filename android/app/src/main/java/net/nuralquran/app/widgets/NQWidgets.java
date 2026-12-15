package net.nuralquran.app.widgets;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProviderInfo;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.SizeF;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;

import net.nuralquran.app.R;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Home-screen widgets (Android). The app writes the data (NQWidgetsPlugin ← src/native/widgets.js);
 * this class draws every placed widget and schedules the next redraw at the next moment that
 * changes what they show (a prayer time, Duha, the last third of the night, midnight).
 * Countdowns run by themselves (Chronometer), so no per-minute updates are needed.
 *
 * Per widget: a tasbih widget can count any dhikr, a prayer widget can show another city
 * (NQWidgetConfigActivity; kept in the prefs as w{id}.tasbih / w{id}.city).
 *
 * Sizes: every widget is drawn for the sizes the launcher reports (Android 12+: one RemoteViews
 * per size, the launcher picks; older: portrait and landscape), with text, rows and parts that
 * fit that size. Colours come from res/values(-night)/colors.xml (light / dark).
 */
public final class NQWidgets {
    static final String PREFS = "nq_widgets";
    static final String K_SNAPSHOT = "snapshot";
    static final String K_STATE = "state";

    private NQWidgets() {}

    static SharedPreferences prefs(Context ctx) { return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    /** the data as drawn now: the snapshot, carried on past its days when needed */
    static NQWidgetData load(Context ctx) {
        SharedPreferences p = prefs(ctx);
        return new NQWidgetData(p.getString(K_SNAPSHOT, ""), p.getString(K_STATE, "")).extended(System.currentTimeMillis());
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

    // ── per-widget settings ─────────────────────────────────────────────────────

    static String kTasbih(int id) { return "w" + id + ".tasbih"; }
    static String kCity(int id) { return "w" + id + ".city"; }

    /** the dhikr id a tasbih widget counts ("" = the app's current dhikr) */
    static String tasbihOf(Context ctx, int id) { return prefs(ctx).getString(kTasbih(id), ""); }

    /** the city a prayer widget shows (null = the app's city) */
    static NQWidgetData.Loc cityOf(Context ctx, int id) {
        String s = prefs(ctx).getString(kCity(id), "");
        if (s.isEmpty()) return null;
        try { return NQWidgetData.Loc.from(new JSONObject(s), "", "", 0); } catch (Exception e) { return null; }
    }

    static void forget(Context ctx, int[] ids) {
        if (ids == null) return;
        SharedPreferences.Editor e = prefs(ctx).edit();
        for (int id : ids) e.remove(kTasbih(id)).remove(kCity(id));
        e.apply();
    }

    // ── kinds ──────────────────────────────────────────────────────────────────

    enum Kind {
        PRAYER_SMALL(NQProviders.PrayerSmall.class, 110, 110), PRAYER_MEDIUM(NQProviders.PrayerMedium.class, 250, 110),
        PRAYER_LARGE(NQProviders.PrayerLarge.class, 250, 250),
        AYAH(NQProviders.Ayah.class, 250, 110), KHATMA(NQProviders.Khatma.class, 110, 110), TASBIH(NQProviders.Tasbih.class, 110, 110),
        ADHKAR(NQProviders.Adhkar.class, 110, 110), HIJRI(NQProviders.Hijri.class, 110, 110), SHORTCUTS(NQProviders.Shortcuts.class, 250, 60),
        SUNNAH(NQProviders.Sunnah.class, 110, 110), RAWATIB(NQProviders.Rawatib.class, 250, 110), TRACKER(NQProviders.Tracker.class, 250, 110),
        HIFZ(NQProviders.Hifz.class, 110, 110), RADIO(NQProviders.Radio.class, 110, 110), QIYAM(NQProviders.Qiyam.class, 110, 110);

        final Class<?> provider;
        final int w, h;   // the size drawn when the launcher reports none (dp)
        Kind(Class<?> p, int w, int h) { provider = p; this.w = w; this.h = h; }

        /** the kinds whose city can be set (they show times and countdowns) */
        boolean hasCity() { return this == PRAYER_SMALL || this == PRAYER_MEDIUM || this == PRAYER_LARGE; }

        static Kind of(Context ctx, int appWidgetId) {
            try {
                AppWidgetProviderInfo info = AppWidgetManager.getInstance(ctx).getAppWidgetInfo(appWidgetId);
                String cls = info == null || info.provider == null ? "" : info.provider.getClassName();
                for (Kind k : values()) if (k.provider.getName().equals(cls)) return k;
            } catch (Exception ignored) {}
            return null;
        }
    }

    // ── drawing ────────────────────────────────────────────────────────────────

    public static void updateAll(Context ctx) {
        AppWidgetManager m = AppWidgetManager.getInstance(ctx);
        NQWidgetData d = load(ctx);
        long now = System.currentTimeMillis();
        long next = d.nextBoundary(now);
        for (Kind k : Kind.values()) {
            int[] ids;
            try { ids = m.getAppWidgetIds(new ComponentName(ctx, k.provider)); } catch (Exception ex) { continue; }
            if (ids == null) continue;
            for (int id : ids) {
                NQWidgetData wd = dataFor(ctx, k, id, d, now);
                if (wd != d) next = earliest(next, wd.nextBoundary(now));
                try { m.updateAppWidget(id, build(ctx, m, k, id, wd, now)); } catch (Exception ignored) {}
            }
        }
        schedule(ctx, next, now);
    }

    /** every placed widget of one kind (the radio's state changed) */
    static void updateKind(Context ctx, Kind k) {
        AppWidgetManager m = AppWidgetManager.getInstance(ctx);
        int[] ids;
        try { ids = m.getAppWidgetIds(new ComponentName(ctx, k.provider)); } catch (Exception e) { return; }
        if (ids == null || ids.length == 0) return;
        NQWidgetData d = load(ctx);
        long now = System.currentTimeMillis();
        for (int id : ids) {
            try { m.updateAppWidget(id, build(ctx, m, k, id, dataFor(ctx, k, id, d, now), now)); } catch (Exception ignored) {}
        }
    }

    /** one widget (after its settings or size changed) */
    static void updateOne(Context ctx, int appWidgetId) {
        Kind k = Kind.of(ctx, appWidgetId);
        if (k == null) { updateAll(ctx); return; }
        AppWidgetManager m = AppWidgetManager.getInstance(ctx);
        long now = System.currentTimeMillis();
        NQWidgetData d = load(ctx);
        try { m.updateAppWidget(appWidgetId, build(ctx, m, k, appWidgetId, dataFor(ctx, k, appWidgetId, d, now), now)); } catch (Exception ignored) {}
    }

    static long earliest(long a, long b) {
        if (a <= 0) return b;
        if (b <= 0) return a;
        return Math.min(a, b);
    }

    /** the widget's own city, if it has one */
    static NQWidgetData dataFor(Context ctx, Kind k, int id, NQWidgetData d, long now) {
        if (!k.hasCity() || d.snap == null) return d;
        NQWidgetData.Loc c = cityOf(ctx, id);
        if (c == null) return d;
        // the app's latest data for that place (its name in the app's language, the method and
        // Asr school now chosen); the stored copy when the list no longer has it
        for (NQWidgetData.Loc x : d.cities()) if (sameplace(x, c)) { c = x; break; }
        return d.forCity(c, now);
    }

    /** the same city (recent cities' ids move as the list changes: compare the coordinates) */
    static boolean sameplace(NQWidgetData.Loc a, NQWidgetData.Loc b) {
        return Math.abs(a.lat - b.lat) < 0.02 && Math.abs(a.lon - b.lon) < 0.02;
    }

    /** a size in dp */
    static final class Size {
        final float w, h;
        Size(float w, float h) { this.w = w; this.h = h; }
    }

    /**
     * The widget drawn for each size the launcher may show it at: Android 12+ gets one layout per
     * reported size (the launcher picks without asking again); older versions a portrait and a
     * landscape one (from the min / max sizes in the widget's options).
     */
    static RemoteViews build(Context ctx, AppWidgetManager m, Kind k, int id, NQWidgetData d, long now) {
        Bundle o = null;
        try { o = m.getAppWidgetOptions(id); } catch (Exception ignored) {}
        if (Build.VERSION.SDK_INT >= 31 && o != null) {
            List<SizeF> sizes = sizesOf(o);
            if (sizes != null && !sizes.isEmpty()) {
                Map<SizeF, RemoteViews> map = new HashMap<>();
                for (SizeF s : sizes) {
                    if (map.size() >= 16) break;
                    map.put(s, render(ctx, k, d, now, id, new Size(s.getWidth(), s.getHeight())));
                }
                try { return map.size() == 1 ? map.values().iterator().next() : new RemoteViews(map); } catch (Exception ignored) {}
            }
        }
        int minW = o == null ? 0 : o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0);
        int maxW = o == null ? 0 : o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, 0);
        int minH = o == null ? 0 : o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0);
        int maxH = o == null ? 0 : o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
        if (minW <= 0 || minH <= 0) return render(ctx, k, d, now, id, new Size(k.w, k.h));
        RemoteViews portrait = render(ctx, k, d, now, id, new Size(minW, maxH > 0 ? maxH : minH));
        RemoteViews landscape = render(ctx, k, d, now, id, new Size(maxW > 0 ? maxW : minW, minH));
        try { return new RemoteViews(landscape, portrait); } catch (Exception e) { return portrait; }
    }

    @SuppressWarnings("deprecation")
    static List<SizeF> sizesOf(Bundle o) {
        if (Build.VERSION.SDK_INT >= 33) return o.getParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES, SizeF.class);
        ArrayList<SizeF> a = o.getParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES);
        return a;
    }

    static RemoteViews render(Context ctx, Kind k, NQWidgetData d, long now, int id, Size sz) {
        if (d.snap == null) return setup(ctx, k == Kind.SHORTCUTS, sz);
        switch (k) {
            case PRAYER_MEDIUM: return prayerMedium(ctx, d, now, id, sz);
            case PRAYER_LARGE: return prayerLarge(ctx, d, now, id, sz);
            case AYAH: return ayah(ctx, d, now, sz);
            case SHORTCUTS: return shortcuts(ctx, d, sz);
            case RAWATIB: return rawatib(ctx, d, now, sz);
            case TRACKER: return tracker(ctx, d, now, sz);
            default: return card(ctx, k, d, now, id, sz);
        }
    }

    static RemoteViews setup(Context ctx, boolean shortcuts, Size sz) {
        if (shortcuts) return shortcuts(ctx, null, sz);
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.nq_widget_card);
        clearCard(v);
        v.setTextViewText(R.id.nq_big, ctx.getString(R.string.nq_widget_setup));
        v.setViewVisibility(R.id.nq_big, View.VISIBLE);
        size(v, R.id.nq_big, 14);
        v.setOnClickPendingIntent(R.id.nq_root, open(ctx, "nuralquran://"));
        return v;
    }

    // ── helpers ──────────────────────────────────────────────────────────────

    static float clamp(float x, float lo, float hi) { return Math.max(lo, Math.min(hi, x)); }

    static void size(RemoteViews v, int id, float sp) { v.setTextViewTextSize(id, TypedValue.COMPLEX_UNIT_SP, sp); }

    /**
     * A text colour from res/values(-night)/colors.xml. Android 12+: resolved by the launcher, so it
     * follows its light / dark mode live; older: resolved now with the system's mode.
     */
    static void color(RemoteViews v, Context ctx, int id, int colorRes) {
        if (Build.VERSION.SDK_INT >= 31) v.setColor(id, "setTextColor", colorRes);
        else v.setTextColor(id, ctx.getColor(colorRes));
    }

    /** the header's icon on the side the language reads from (the layouts are fixed left-to-right) */
    static void icon(RemoteViews v, NQWidgetData d, int iconRes) {
        boolean rtl = d == null ? isRtlDevice() : d.rtl();
        int on = rtl ? R.id.nq_icon_r : R.id.nq_icon_l;
        v.setViewVisibility(rtl ? R.id.nq_icon_l : R.id.nq_icon_r, View.GONE);
        if (iconRes == 0) { v.setViewVisibility(on, View.GONE); return; }
        v.setImageViewResource(on, iconRes);
        v.setViewVisibility(on, View.VISIBLE);
    }

    static void text(RemoteViews v, int id, String s) {
        if (s == null || s.isEmpty()) { v.setViewVisibility(id, View.GONE); return; }
        v.setViewVisibility(id, View.VISIBLE);
        v.setTextViewText(id, s);
    }

    static String or(String s, String fallback) { return s == null || s.isEmpty() ? fallback : s; }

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

    // ── the small card (most widgets) ────────────────────────────────────────

    static void clearCard(RemoteViews v) {
        for (int id : new int[]{R.id.nq_header, R.id.nq_icon_l, R.id.nq_icon_r, R.id.nq_ring_box, R.id.nq_big, R.id.nq_sub, R.id.nq_timer, R.id.nq_pill, R.id.nq_foot}) {
            v.setViewVisibility(id, View.GONE);
        }
    }

    static RemoteViews card(Context ctx, Kind k, NQWidgetData d, long now, int widgetId, Size sz) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.nq_widget_card);
        clearCard(v);
        // scale with the widget: 2×2 (≈110dp) is 1
        float s = clamp(Math.min(sz.w, sz.h) / 110f, 0.85f, 1.5f);
        boolean compact = sz.h < 105;
        float big = 22;
        size(v, R.id.nq_header, Math.min(15, 12 * s));
        size(v, R.id.nq_sub, Math.min(17, 13 * s));
        size(v, R.id.nq_timer, 19 * s);
        size(v, R.id.nq_pill, Math.min(15, 12 * s));
        size(v, R.id.nq_foot, Math.min(14, 11 * s));
        size(v, R.id.nq_ring_text, 17 * s);
        if (Build.VERSION.SDK_INT >= 31) {
            float ringDp = clamp(76 * s, 64, 120);
            v.setViewLayoutWidth(R.id.nq_ring_box, ringDp, TypedValue.COMPLEX_UNIT_DIP);
            v.setViewLayoutHeight(R.id.nq_ring_box, ringDp, TypedValue.COMPLEX_UNIT_DIP);
        }
        color(v, ctx, R.id.nq_big, R.color.nq_w_text);
        String url = "nuralquran://";
        JSONObject day = d.day(now);
        switch (k) {
            case PRAYER_SMALL: {
                NQWidgetData.Focus f = d.focus(now);
                url = "nuralquran://prayer-times";
                icon(v, d, R.drawable.nq_ic_mosque);
                if (f == null) { text(v, R.id.nq_big, ctx.getString(R.string.nq_widget_setup)); big = 14; break; }
                text(v, R.id.nq_header, f.title);
                text(v, R.id.nq_big, f.name);
                text(v, R.id.nq_sub, f.label);
                if (f.justIn) text(v, R.id.nq_pill, d.t("now")); else timer(v, R.id.nq_timer, f.target, now);
                text(v, R.id.nq_foot, d.city());
                break;
            }
            case KHATMA: {
                JSONObject kh = d.snap.optJSONObject("khatma");
                icon(v, d, R.drawable.nq_ic_khatma);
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
                url = "nuralquran://tasbih";
                JSONObject item = d.tasbihItem(tasbihOf(ctx, widgetId));
                if (item == null) break;
                String key = item.optString("id");
                int count = d.tasbihCount(key);
                int target = Math.max(1, item.optInt("target", 33));
                int shown = count % target == 0 ? (count > 0 ? target : 0) : count % target;
                icon(v, d, R.drawable.nq_ic_tasbih);
                text(v, R.id.nq_header, or(item.optString("text"), d.t("tasbih")));
                ring(v, d.num(shown) + "\n" + d.num(target), Math.round(shown * 100f / target));
                text(v, R.id.nq_foot, d.t("plus"));
                v.setOnClickPendingIntent(R.id.nq_ring_box, action(ctx, "tasbih/" + key));
                v.setOnClickPendingIntent(R.id.nq_foot, action(ctx, "tasbih/" + key));
                compact = false;   // «+1» is a button
                break;
            }
            case ADHKAR: {
                String slot = d.adhkarSlot(now);
                icon(v, d, R.drawable.nq_ic_adhkar);
                text(v, R.id.nq_header, d.t(slot));
                text(v, R.id.nq_sub, d.t(slot + "Text"));
                text(v, R.id.nq_pill, d.t("start"));
                url = "nuralquran://adhkar?cat=" + slot;
                break;
            }
            case HIJRI: {
                icon(v, d, R.drawable.nq_ic_hijri);
                text(v, R.id.nq_header, d.t("hijri"));
                if (day != null) {
                    big = 38;
                    text(v, R.id.nq_big, day.optString("hDay"));
                    color(v, ctx, R.id.nq_big, R.color.nq_w_gold);
                    text(v, R.id.nq_sub, day.optString("hMonth"));
                    text(v, R.id.nq_foot, day.optString("note"));
                }
                url = "nuralquran://prayer-times";
                break;
            }
            case SUNNAH: {
                String[] fr = d.friday(now);
                url = "nuralquran://prayer-times#tracker";
                icon(v, d, R.drawable.nq_ic_sunnah);
                big = 18;
                if (fr != null) {
                    text(v, R.id.nq_header, d.t("friday"));
                    text(v, R.id.nq_big, fr[0]);
                    text(v, R.id.nq_sub, fr[1]);
                    url = fr[2];
                    break;
                }
                NQWidgetData.Sunnah sn = d.sunnahNow(now);
                text(v, R.id.nq_header, d.t("sunnahNow"));
                if (sn != null) {
                    text(v, R.id.nq_big, sn.title);
                    text(v, R.id.nq_sub, sn.sub);
                    if (sn.key != null) {
                        text(v, R.id.nq_pill, d.t("prayed"));
                        v.setOnClickPendingIntent(R.id.nq_pill, action(ctx, "sunnah/" + sn.key));
                    }
                }
                break;
            }
            case HIFZ: {
                JSONObject h = d.snap.optJSONObject("hifz");
                icon(v, d, R.drawable.nq_ic_hifz);
                text(v, R.id.nq_header, d.t("hifz"));
                big = 19;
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
                url = radio(ctx, v, d);
                big = 18;
                break;
            }
            case QIYAM: {
                url = "nuralquran://adhkar";
                if (day == null) { icon(v, d, R.drawable.nq_ic_qiyam); text(v, R.id.nq_header, d.t("qiyam")); break; }
                long fajr = NQWidgetData.time(day, "fajr"), dhuhr = NQWidgetData.time(day, "dhuhr");
                long duha = NQWidgetData.extraTime(day, "duha");
                if (fajr > 0 && dhuhr > 0 && now >= fajr && now < dhuhr && duha > 0) {
                    icon(v, d, R.drawable.nq_ic_sunnah);
                    text(v, R.id.nq_header, d.t("s_duha"));
                    big = 18;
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
                    icon(v, d, R.drawable.nq_ic_qiyam);
                    text(v, R.id.nq_header, d.t("qiyam"));
                    text(v, R.id.nq_sub, d.t("lastThird"));
                    text(v, R.id.nq_big, lt > 0 ? NQWidgetData.extraLabel(night, "lastThird") : "—");
                    color(v, ctx, R.id.nq_big, R.color.nq_w_gold);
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
        size(v, R.id.nq_big, big * s);
        if (compact) v.setViewVisibility(R.id.nq_foot, View.GONE);
        v.setOnClickPendingIntent(R.id.nq_root, open(ctx, url));
        return v;
    }

    /**
     * The radio card. ▶ / ■ start and stop NQRadioService (it plays with the app closed); the card
     * shows the player's real state. A station the native player could not play (an HLS variant
     * the system player does not support) is opened in the app instead.
     */
    static String radio(Context ctx, RemoteViews v, NQWidgetData d) {
        JSONObject r = d.snap.optJSONObject("radio");
        String id = r == null ? "" : r.optString("id");
        String url = r == null ? "" : r.optString("url");
        String name = r == null ? "" : r.optString("name");
        NQRadioService.Status st = NQRadioService.status(ctx);
        boolean nativeOn = st.active();
        boolean appPlaying = !nativeOn && r != null && r.optBoolean("playing");
        icon(v, d, R.drawable.nq_ic_radio);
        text(v, R.id.nq_header, nativeOn || appPlaying ? d.t("radio") + " · " + d.t("live") : d.t("radio"));
        text(v, R.id.nq_big, or(nativeOn && !st.name.isEmpty() ? st.name : name, d.t("radio")));
        String sub;
        if (nativeOn && st.connecting) sub = or(d.t("connecting"), ctx.getString(R.string.nq_radio_connecting));
        else if (nativeOn || appPlaying) sub = or(d.t("playing"), ctx.getString(R.string.nq_radio_playing));
        else if (!url.isEmpty() && NQRadioService.failed(ctx, url)) sub = ctx.getString(R.string.nq_radio_failed);
        else sub = id.isEmpty() ? d.t("chooseStation") : d.t("lastStation");
        text(v, R.id.nq_sub, sub);
        if (nativeOn) {
            text(v, R.id.nq_pill, "■  " + or(d.t("stop"), ctx.getString(R.string.nq_radio_stop)));
            v.setOnClickPendingIntent(R.id.nq_pill, NQRadioService.stopIntent(ctx));
        } else if (appPlaying) {
            text(v, R.id.nq_pill, "■  " + d.t("stop"));
            v.setOnClickPendingIntent(R.id.nq_pill, open(ctx, "nuralquran://radio?stop=1"));
        } else if (!id.isEmpty()) {
            text(v, R.id.nq_pill, "▶  " + d.t("play"));
            boolean nativeOk = url.startsWith("https://") && !NQRadioService.failed(ctx, url);
            v.setOnClickPendingIntent(R.id.nq_pill, nativeOk
                ? NQRadioService.playIntent(ctx, id, name, url, r.optBoolean("hls"))
                : open(ctx, "nuralquran://radio?play=" + Uri.encode(id)));
        }
        return "nuralquran://radio";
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

    static RemoteViews prayerMedium(Context ctx, NQWidgetData d, long now, int widgetId, Size sz) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.nq_widget_prayer_medium);
        float s = clamp(Math.min(sz.w / 250f, sz.h / 110f), 0.85f, 1.45f);
        NQWidgetData.Focus f = d.focus(now);
        JSONObject day = d.day(now);
        icon(v, d, R.drawable.nq_ic_mosque);
        // a widget set to another city names it where the app's own shows the Hijri date
        String end = cityOf(ctx, widgetId) != null ? d.city() : day == null ? "" : day.optString("hijri");
        sides(v, d, R.id.nq_top_l, R.id.nq_top_r, f == null ? "" : f.title, end);
        size(v, R.id.nq_top_l, 12 * s);
        size(v, R.id.nq_top_r, 12 * s);
        // the prayer name on the reading side; its countdown (or «now») right after it on the other side
        int nameOn = d.rtl() ? R.id.nq_mid_r : R.id.nq_mid_l;
        v.setTextViewText(nameOn, f == null ? "" : f.name + "  " + f.label);
        size(v, nameOn, 18 * s);
        v.setViewVisibility(d.rtl() ? R.id.nq_mid_l : R.id.nq_mid_r, View.GONE);
        int timerOn = d.rtl() ? R.id.nq_timer_l : R.id.nq_timer_r;
        int nowOn = d.rtl() ? R.id.nq_now_l : R.id.nq_now_r;
        size(v, timerOn, 17 * s);
        size(v, nowOn, 15 * s);
        if (f != null && f.justIn) text(v, nowOn, d.t("now"));
        else if (f != null) timer(v, timerOn, f.target, now);
        List<NQWidgetData.Prayer> list = d.prayers(day, false);
        NQWidgetData.Prayer next = d.next(now);
        float cs = clamp(Math.min(sz.w / 250f, sz.h / 110f), 0.8f, 1.6f);
        for (int i = 0; i < 5; i++) {
            int sl = slot(d, i, 5);
            if (i >= list.size()) { v.setViewVisibility(CELL[sl], View.INVISIBLE); continue; }
            NQWidgetData.Prayer p = list.get(i);
            boolean hi = next != null && next.at == p.at;
            v.setViewVisibility(CELL[sl], View.VISIBLE);
            v.setTextViewText(CELL_NAME[sl], p.name);
            v.setTextViewText(CELL_TIME[sl], p.label);
            size(v, CELL_NAME[sl], 11 * cs);
            size(v, CELL_TIME[sl], 12 * cs);
            color(v, ctx, CELL_NAME[sl], hi ? R.color.nq_w_gold : R.color.nq_w_text);
            color(v, ctx, CELL_TIME[sl], hi ? R.color.nq_w_gold : R.color.nq_w_text);
            v.setInt(CELL[sl], "setBackgroundResource", hi ? R.drawable.nq_cell_hi : R.drawable.nq_cell);
        }
        v.setOnClickPendingIntent(R.id.nq_root, open(ctx, "nuralquran://prayer-times"));
        return v;
    }

    static final int[] ROW = {R.id.nq_r0, R.id.nq_r1, R.id.nq_r2, R.id.nq_r3, R.id.nq_r4, R.id.nq_r5};
    static final int[] ROW_L = {R.id.nq_r0_l, R.id.nq_r1_l, R.id.nq_r2_l, R.id.nq_r3_l, R.id.nq_r4_l, R.id.nq_r5_l};
    static final int[] ROW_R = {R.id.nq_r0_r, R.id.nq_r1_r, R.id.nq_r2_r, R.id.nq_r3_r, R.id.nq_r4_r, R.id.nq_r5_r};

    static RemoteViews prayerLarge(Context ctx, NQWidgetData d, long now, int widgetId, Size sz) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.nq_widget_prayer_large);
        // the verse needs room: shown from ≈ 4×4 cells up; the rows grow with the height
        boolean withAyah = sz.h >= 270;
        float rowsH = sz.h - 60 - (withAyah ? 90 : 0);
        float s = clamp(Math.min(sz.w / 250f, rowsH / 130f), 0.8f, 1.5f);
        JSONObject day = d.day(now);
        String city = d.city();
        icon(v, d, R.drawable.nq_ic_mosque);
        sides(v, d, R.id.nq_top_l, R.id.nq_top_r, city.isEmpty() ? d.t("next") : city, day == null ? "" : day.optString("hijri"));
        size(v, R.id.nq_top_l, 13 * Math.min(s, 1.2f));
        size(v, R.id.nq_top_r, 13 * Math.min(s, 1.2f));
        List<NQWidgetData.Prayer> list = d.prayers(day, true);
        NQWidgetData.Prayer next = d.next(now);
        for (int i = 0; i < 6; i++) {
            if (i >= list.size()) { v.setViewVisibility(ROW[i], View.GONE); continue; }
            NQWidgetData.Prayer p = list.get(i);
            boolean hi = next != null && next.at == p.at;
            v.setViewVisibility(ROW[i], View.VISIBLE);
            sides(v, d, ROW_L[i], ROW_R[i], p.name, p.label);
            size(v, ROW_L[i], 15 * s);
            size(v, ROW_R[i], 15 * s);
            color(v, ctx, ROW_L[i], hi ? R.color.nq_w_gold : R.color.nq_w_text);
            color(v, ctx, ROW_R[i], hi ? R.color.nq_w_gold : R.color.nq_w_text);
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
        JSONObject a = d.ayah(now);
        if (withAyah && a != null && !a.optString("text").isEmpty()) {
            v.setViewVisibility(R.id.nq_ayah_box, View.VISIBLE);
            v.setTextViewText(R.id.nq_ayah_head, d.t("ayah"));
            v.setTextViewText(R.id.nq_ayah, a.optString("text"));
            v.setTextViewText(R.id.nq_ayah_ref, a.optString("ref"));
            v.setInt(R.id.nq_ayah, "setMaxLines", sz.h >= 380 ? 4 : sz.h >= 320 ? 3 : 2);
        } else {
            v.setViewVisibility(R.id.nq_ayah_box, View.GONE);
        }
        v.setOnClickPendingIntent(R.id.nq_root, open(ctx, "nuralquran://prayer-times"));
        return v;
    }

    static RemoteViews ayah(Context ctx, NQWidgetData d, long now, Size sz) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.nq_widget_ayah);
        JSONObject a = d.ayah(now);
        float s = clamp(Math.min(sz.w / 250f, sz.h / 110f), 0.85f, 1.4f);
        icon(v, d, R.drawable.nq_ic_mushaf);
        v.setTextViewText(R.id.nq_header, d.t("ayah"));
        v.setTextViewText(R.id.nq_ayah, a == null ? ctx.getString(R.string.nq_widget_setup) : a.optString("text"));
        v.setTextViewText(R.id.nq_ayah_ref, a == null ? "" : a.optString("ref"));
        size(v, R.id.nq_ayah, 17 * s);
        // lines that fit: the verse's line is ≈ 17sp × 1.2 × 1.35 dp tall
        int lines = (int) Math.max(2, Math.min(12, (sz.h - 52) / (17 * s * 1.62f)));
        v.setInt(R.id.nq_ayah, "setMaxLines", lines);
        v.setOnClickPendingIntent(R.id.nq_root, open(ctx, a == null ? "nuralquran://daily-ayah" : a.optString("url", "nuralquran://daily-ayah")));
        return v;
    }

    // ── shortcuts ────────────────────────────────────────────────────────────

    static final int[] TILE = {R.id.nq_t0, R.id.nq_t1, R.id.nq_t2, R.id.nq_t3};
    static final int[] TILE_TEXT = {R.id.nq_t0_text, R.id.nq_t1_text, R.id.nq_t2_text, R.id.nq_t3_text};
    static final int[] TILE_ICON = {R.id.nq_t0_icon, R.id.nq_t1_icon, R.id.nq_t2_icon, R.id.nq_t3_icon};

    static RemoteViews shortcuts(Context ctx, NQWidgetData d, Size sz) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.nq_widget_shortcuts);
        String[] keys = {"mushaf", "qibla", "radio", "adhkar"};
        int[] fallback = {R.string.nq_w_mushaf, R.string.nq_w_qibla, R.string.nq_w_radio, R.string.nq_w_adhkar};
        int[] icons = {R.drawable.nq_ic_mushaf, R.drawable.nq_ic_qibla, R.drawable.nq_ic_radio, R.drawable.nq_ic_adhkar};
        String[] urls = {"nuralquran://reader", "nuralquran://qibla", "nuralquran://radio", "nuralquran://adhkar"};
        boolean rtl = d == null ? isRtlDevice() : d.rtl();
        // one row of cells is short: label only; narrow: icon only; else both
        boolean showIcon = sz.h >= 70;
        boolean showLabel = !showIcon || sz.w >= 240;
        for (int i = 0; i < 4; i++) {
            int s = rtl ? 3 - i : i;
            String label = d == null ? "" : d.t(keys[i]);
            v.setTextViewText(TILE_TEXT[s], label.isEmpty() ? ctx.getString(fallback[i]) : label);
            v.setViewVisibility(TILE_TEXT[s], showLabel ? View.VISIBLE : View.GONE);
            size(v, TILE_TEXT[s], showIcon ? 12 : 14);
            v.setImageViewResource(TILE_ICON[s], icons[i]);
            v.setViewVisibility(TILE_ICON[s], showIcon ? View.VISIBLE : View.GONE);
            v.setContentDescription(TILE[s], label.isEmpty() ? ctx.getString(fallback[i]) : label);
            v.setOnClickPendingIntent(TILE[s], open(ctx, urls[i]));
        }
        return v;
    }

    static boolean isRtlDevice() {
        return android.text.TextUtils.getLayoutDirectionFromLocale(java.util.Locale.getDefault()) == View.LAYOUT_DIRECTION_RTL;
    }

    // ── the rawatib grid (medium) ─────────────────────────────────────────────

    static final int[] GRID = {R.id.nq_g0, R.id.nq_g1, R.id.nq_g2, R.id.nq_g3, R.id.nq_g4, R.id.nq_g5};

    static RemoteViews rawatib(Context ctx, NQWidgetData d, long now, Size sz) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.nq_widget_rawatib);
        float s = clamp(Math.min(sz.w / 250f, sz.h / 110f), 0.85f, 1.5f);
        String wk = d.worshipKey(now);
        icon(v, d, R.drawable.nq_ic_sunnah);
        sides(v, d, R.id.nq_top_l, R.id.nq_top_r, d.t("rawatib"), d.t("rakatOf", "n", d.num(d.rakatDone(wk))));
        for (int i = 0; i < 6; i++) {
            // two rows of three; each row reads from the reading side
            int row = i / 3, col = i % 3;
            int sl = row * 3 + (d.rtl() ? 2 - col : col);
            String key = NQWidgetData.RAWATIB[i];
            boolean on = d.isDone(wk, "sunnah", key);
            v.setTextViewText(GRID[sl], (on ? "✓ " : "") + d.t("slot_" + key) + "\n" + d.t("r_" + NQWidgetData.RAWATIB_RAKAT[i]));
            size(v, GRID[sl], 11 * s);
            color(v, ctx, GRID[sl], on ? R.color.nq_w_emerald : R.color.nq_w_text);
            v.setInt(GRID[sl], "setBackgroundResource", on ? R.drawable.nq_cell_on : R.drawable.nq_cell);
            v.setOnClickPendingIntent(GRID[sl], action(ctx, "sunnah/" + key));
        }
        String[] fr = d.friday(now);
        v.setTextViewText(R.id.nq_foot, fr != null ? fr[0] + " · " + fr[1] : d.t("hadith"));
        color(v, ctx, R.id.nq_foot, fr != null ? R.color.nq_w_gold : R.color.nq_w_muted);
        size(v, R.id.nq_foot, 9 * Math.min(s, 1.3f));
        v.setViewVisibility(R.id.nq_foot, sz.h < 120 && fr == null ? View.GONE : View.VISIBLE);
        v.setOnClickPendingIntent(R.id.nq_root, open(ctx, fr != null ? fr[2] : "nuralquran://prayer-times#tracker"));
        return v;
    }

    // ── my prayers today (medium) ─────────────────────────────────────────────

    static final int[] DOT = {R.id.nq_d0, R.id.nq_d1, R.id.nq_d2, R.id.nq_d3, R.id.nq_d4};
    static final int[] DOT_C = {R.id.nq_d0_c, R.id.nq_d1_c, R.id.nq_d2_c, R.id.nq_d3_c, R.id.nq_d4_c};
    static final int[] DOT_N = {R.id.nq_d0_n, R.id.nq_d1_n, R.id.nq_d2_n, R.id.nq_d3_n, R.id.nq_d4_n};

    static RemoteViews tracker(Context ctx, NQWidgetData d, long now, Size sz) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.nq_widget_tracker);
        float s = clamp(Math.min(sz.w / 250f, sz.h / 110f), 0.85f, 1.5f);
        String wk = d.worshipKey(now);
        int n = d.salahCount(wk);
        icon(v, d, R.drawable.nq_ic_tracker);
        sides(v, d, R.id.nq_top_l, R.id.nq_top_r, d.t("myPrayers"), d.t("ofFive", "n", d.num(n)));
        JSONObject day = d.day(now);
        for (int i = 0; i < 5; i++) {
            int sl = slot(d, i, 5);
            String k = NQWidgetData.SALAH[i];
            boolean on = d.isDone(wk, "salah", k);
            long t = NQWidgetData.time(day, k);
            boolean due = t < 0 || t <= now;
            v.setTextViewText(DOT_C[sl], on ? "✓" : "");
            v.setInt(DOT_C[sl], "setBackgroundResource", on ? R.drawable.nq_circle_on : R.drawable.nq_circle_off);
            if (Build.VERSION.SDK_INT >= 31) {
                float dot = clamp(36 * s, 30, 52);
                v.setViewLayoutWidth(DOT_C[sl], dot, TypedValue.COMPLEX_UNIT_DIP);
                v.setViewLayoutHeight(DOT_C[sl], dot, TypedValue.COMPLEX_UNIT_DIP);
            }
            v.setTextViewText(DOT_N[sl], d.t("p_" + k));
            size(v, DOT_N[sl], 11 * s);
            color(v, ctx, DOT_N[sl], on || due ? R.color.nq_w_text : R.color.nq_w_muted);
            v.setOnClickPendingIntent(DOT[sl], action(ctx, "salah/" + k));
        }
        int streak = d.streak(now);
        v.setTextViewText(R.id.nq_foot, streak > 0 ? d.t("streak", "d", d.daysPhrase(streak)) : d.t("tapHint"));
        v.setViewVisibility(R.id.nq_foot, sz.h < 105 ? View.GONE : View.VISIBLE);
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

    static void schedule(Context ctx, long next, long now) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent i = new Intent(ctx, NQWidgetReceiver.class).setAction(NQWidgetReceiver.TICK);
        PendingIntent pi = PendingIntent.getBroadcast(ctx, 7101, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        am.cancel(pi);
        if (!anyPlaced(ctx)) return;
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
