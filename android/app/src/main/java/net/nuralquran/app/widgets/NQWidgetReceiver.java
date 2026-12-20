package net.nuralquran.app.widgets;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;

/**
 * The widgets' buttons (tasbih +1 on a dhikr, prayer / sunnah ticks), the scheduled redraw, and the
 * system events after which the times must be drawn again (clock / time zone / boot / update).
 */
public class NQWidgetReceiver extends BroadcastReceiver {
    static final String ACTION = "net.nuralquran.app.widgets.ACTION";
    static final String TICK = "net.nuralquran.app.widgets.TICK";

    @Override
    public void onReceive(Context ctx, Intent intent) {
        String a = intent == null ? null : intent.getAction();
        if (ACTION.equals(a)) {
            Uri u = intent.getData();
            if (u != null) handle(ctx, u);
        }
        NQWidgets.updateAll(ctx);
    }

    static synchronized void handle(Context ctx, Uri u) {
        NQWidgetData d = NQWidgets.load(ctx);
        long now = System.currentTimeMillis();
        String host = u.getHost();
        String item = u.getLastPathSegment();
        if ("tasbih".equals(host)) {
            // nqw://tasbih/{dhikr id} (nqw://tasbih: the app's current dhikr)
            d.tasbihIncrement("tasbih".equals(item) || item == null ? "" : item, now);
        } else if ("salah".equals(host) && item != null) {
            for (String p : NQWidgetData.SALAH) if (p.equals(item)) { d.toggle("salah", item, now); break; }
        } else if ("sunnah".equals(host) && item != null) {
            d.toggle("sunnah", item, now);
        } else {
            return;
        }
        NQWidgets.saveState(ctx, d);
    }
}
