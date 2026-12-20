package net.nuralquran.app.widgets;

import android.icu.util.Calendar;
import android.icu.util.IslamicCalendar;
import android.icu.util.TimeZone;
import android.icu.util.ULocale;

/**
 * The Hijri date from the system's ICU Umm al-Qura calendar (API 24+), the same table the app
 * uses (src/hijri.js). Loaded by NQCalc on first use; the off-device test runs this very file
 * against com.ibm.icu (the same API).
 */
public final class NQHijriIcu implements NQCalc.HijriFn {
    public NQHijriIcu() {}

    @Override
    public int[] ymd(int y, int m, int d) {
        // noon UTC of the civil date: no time zone can move it to another day
        java.util.Calendar g = java.util.Calendar.getInstance(java.util.TimeZone.getTimeZone("UTC"));
        g.clear();
        g.set(y, m - 1, d, 12, 0, 0);
        IslamicCalendar c = new IslamicCalendar(TimeZone.GMT_ZONE, ULocale.ROOT);
        c.setCalculationType(IslamicCalendar.CalculationType.ISLAMIC_UMALQURA);
        c.setTimeInMillis(g.getTimeInMillis());
        return new int[]{c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH)};
    }
}
