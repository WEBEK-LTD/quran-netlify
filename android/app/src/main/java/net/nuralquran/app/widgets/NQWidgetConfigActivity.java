package net.nuralquran.app.widgets;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import net.nuralquran.app.R;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * A widget's settings (long-press → Edit / reconfigure on Android 12+; on placing it before 12):
 *  - tasbih: which dhikr it counts — «the tasbih's current dhikr» (follows the app, the default)
 *    or any dhikr of the list, the member's own included;
 *  - prayer times (small / medium / large): «my city in the app» (the default) or one of the
 *    recent / major cities, whose days the widget then works out itself.
 * Kept per widget (NQWidgets: w{id}.tasbih / w{id}.city). Placing a widget needs no choice: the
 * result is OK from the start, so «back» keeps the default.
 * Labels come from the app's snapshot (its language); the strings in res are the fallback.
 */
public class NQWidgetConfigActivity extends Activity {
    private int widgetId = AppWidgetManager.INVALID_APPWIDGET_ID;
    private boolean updated;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        Bundle ex = getIntent() == null ? null : getIntent().getExtras();
        if (ex != null) widgetId = ex.getInt(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) { setResult(RESULT_CANCELED); finish(); return; }
        setResult(RESULT_OK, new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId));
        NQWidgets.Kind kind = NQWidgets.Kind.of(this, widgetId);
        if (kind == null || (kind != NQWidgets.Kind.TASBIH && !kind.hasCity())) { finish(); return; }
        NQWidgetData d = NQWidgets.load(this);
        setContentView(kind == NQWidgets.Kind.TASBIH ? tasbihScreen(d) : cityScreen(d));
    }

    @Override
    public void finish() {
        if (!updated && widgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {
            updated = true;
            NQWidgets.updateAll(this);   // also (re)schedules the next redraw
        }
        super.finish();
    }

    // ── screens ────────────────────────────────────────────────────────────────

    private View tasbihScreen(NQWidgetData d) {
        String current = NQWidgets.tasbihOf(this, widgetId);
        LinearLayout list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        JSONObject info = d.tasbihInfo();
        String follow = or(d.t("currentDhikr"), getString(R.string.nq_cfg_current_dhikr));
        list.addView(row(follow, info == null ? "" : or(info.optString("text"), d.t("tasbih")), current.isEmpty(), () -> chooseTasbih("")));
        JSONArray items = info == null ? null : info.optJSONArray("list");
        for (int i = 0; items != null && i < items.length(); i++) {
            JSONObject it = items.optJSONObject(i);
            if (it == null || it.optString("id").isEmpty()) continue;
            final String id = it.optString("id");
            String target = d.num(Math.max(1, it.optInt("target", 33)));
            list.addView(row(or(it.optString("text"), d.t("tasbih")), "× " + target, id.equals(current), () -> chooseTasbih(id)));
        }
        return frame(d, or(d.t("dhikr"), getString(R.string.nq_cfg_dhikr)), list, info == null);
    }

    private View cityScreen(NQWidgetData d) {
        NQWidgetData.Loc current = NQWidgets.cityOf(this, widgetId);
        LinearLayout list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        String mine = or(d.t("myCity"), getString(R.string.nq_cfg_my_city));
        list.addView(row(mine, d.city(), current == null, () -> chooseCity(null)));
        for (NQWidgetData.Loc c : d.cities()) {
            boolean on = current != null && (c.id.equals(current.id) || NQWidgets.sameplace(c, current));
            list.addView(row(c.name, "", on, () -> chooseCity(c)));
        }
        return frame(d, or(d.t("city"), getString(R.string.nq_cfg_city)), list, d.snap == null);
    }

    private void chooseTasbih(String id) {
        NQWidgets.prefs(this).edit().putString(NQWidgets.kTasbih(widgetId), id).apply();
        finish();
    }

    private void chooseCity(NQWidgetData.Loc c) {
        if (c == null) NQWidgets.prefs(this).edit().remove(NQWidgets.kCity(widgetId)).apply();
        else NQWidgets.prefs(this).edit().putString(NQWidgets.kCity(widgetId), c.toJson().toString()).apply();
        finish();
    }

    // ── views ──────────────────────────────────────────────────────────────────

    private int dp(float v) { return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics())); }

    private static String or(String s, String fallback) { return s == null || s.isEmpty() ? fallback : s; }

    /** title + the list, right-to-left for Arabic / Urdu, inside the system bars */
    private View frame(NQWidgetData d, String title, LinearLayout list, boolean noData) {
        boolean rtl = d.snap == null ? NQWidgets.isRtlDevice() : d.rtl();
        FrameLayout root = new FrameLayout(this);
        root.setFitsSystemWindows(true);
        root.setBackgroundColor(getColor(R.color.nq_w_bg_bottom));
        root.setLayoutDirection(rtl ? View.LAYOUT_DIRECTION_RTL : View.LAYOUT_DIRECTION_LTR);

        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setPadding(dp(16), dp(16), dp(16), dp(8));
        root.addView(col, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        TextView h = new TextView(this);
        h.setText(title);
        h.setTextSize(TypedValue.COMPLEX_UNIT_SP, 22);
        h.setTypeface(Typeface.DEFAULT_BOLD);
        h.setTextColor(getColor(R.color.nq_w_gold));
        h.setGravity(Gravity.START);
        h.setTextAlignment(View.TEXT_ALIGNMENT_VIEW_START);
        h.setPadding(dp(4), dp(8), dp(4), dp(12));
        col.addView(h);

        if (noData) {
            TextView note = new TextView(this);
            note.setText(getString(R.string.nq_cfg_open_app));
            note.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
            note.setTextColor(getColor(R.color.nq_w_muted));
            note.setTextAlignment(View.TEXT_ALIGNMENT_VIEW_START);
            note.setPadding(dp(4), 0, dp(4), dp(12));
            col.addView(note);
        }

        ScrollView sv = new ScrollView(this);
        sv.setFillViewport(true);
        sv.addView(list, new ScrollView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        col.addView(sv, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        return root;
    }

    /** one choice: a rounded card, gold-edged with ✓ when chosen */
    private View row(String text, String sub, boolean selected, Runnable onTap) {
        LinearLayout r = new LinearLayout(this);
        r.setOrientation(LinearLayout.VERTICAL);
        r.setPadding(dp(16), dp(14), dp(16), dp(14));
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(14));
        bg.setColor(getColor(selected ? R.color.nq_w_cell_hi : R.color.nq_w_cell));
        if (selected) bg.setStroke(dp(1.5f), getColor(R.color.nq_w_gold));
        r.setBackground(bg);
        r.setClickable(true);
        r.setFocusable(true);
        r.setOnClickListener(v -> onTap.run());

        TextView t = new TextView(this);
        t.setText(selected ? "✓  " + text : text);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        t.setTextColor(getColor(selected ? R.color.nq_w_gold : R.color.nq_w_text));
        if (selected) t.setTypeface(Typeface.DEFAULT_BOLD);
        t.setTextAlignment(View.TEXT_ALIGNMENT_VIEW_START);
        r.addView(t);
        if (sub != null && !sub.isEmpty()) {
            TextView s = new TextView(this);
            s.setText(sub);
            s.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
            s.setTextColor(getColor(R.color.nq_w_muted));
            s.setTextAlignment(View.TEXT_ALIGNMENT_VIEW_START);
            s.setPadding(0, dp(2), 0, 0);
            r.addView(s);
        }
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.bottomMargin = dp(8);
        r.setLayoutParams(lp);
        return r;
    }
}
