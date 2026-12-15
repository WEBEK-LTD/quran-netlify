package net.nuralquran.app.widgets;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.os.Bundle;

/** One provider per widget in the picker; they all draw through NQWidgets. */
public final class NQProviders {
    private NQProviders() {}

    public static class Base extends AppWidgetProvider {
        @Override
        public void onUpdate(Context ctx, AppWidgetManager m, int[] ids) { NQWidgets.updateAll(ctx); }

        /** resized: draw again for the new sizes */
        @Override
        public void onAppWidgetOptionsChanged(Context ctx, AppWidgetManager m, int id, Bundle newOptions) {
            NQWidgets.updateOne(ctx, id);
        }

        /** removed: its settings (dhikr, city) go too */
        @Override
        public void onDeleted(Context ctx, int[] ids) { NQWidgets.forget(ctx, ids); }

        @Override
        public void onDisabled(Context ctx) { NQWidgets.updateAll(ctx); }
    }

    public static class PrayerSmall extends Base {}
    public static class PrayerMedium extends Base {}
    public static class PrayerLarge extends Base {}
    public static class Ayah extends Base {}
    public static class Khatma extends Base {}
    public static class Tasbih extends Base {}
    public static class Adhkar extends Base {}
    public static class Hijri extends Base {}
    public static class Shortcuts extends Base {}
    public static class Sunnah extends Base {}
    public static class Rawatib extends Base {}
    public static class Tracker extends Base {}
    public static class Hifz extends Base {}
    public static class Radio extends Base {}
    public static class Qiyam extends Base {}
}
