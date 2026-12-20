package net.nuralquran.app.widgets;

import android.os.Handler;
import android.os.Looper;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * The widgets' bridge to the app (src/native/widgets.js, src/native/nativeRadio.js):
 *   setData({ snapshot, state }) → { state }   (merged with what the widgets changed)
 *   radioState() → { playing, id }             the radio the widget plays natively (NQRadioService)
 *   radioStop()                                stop it (the app is about to play something itself)
 *   event "radio" { playing, id }              that player started / stopped
 */
@CapacitorPlugin(name = "NQWidgets")
public class NQWidgetsPlugin extends Plugin {
    private static volatile NQWidgetsPlugin instance;

    @Override
    public void load() {
        instance = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (instance == this) instance = null;
    }

    /** NQRadioService → the app: the native player started (playing or connecting) or stopped */
    static void emitRadio(boolean playing, String id) {
        NQWidgetsPlugin p = instance;
        if (p == null) return;
        JSObject data = new JSObject();
        data.put("playing", playing);
        data.put("id", id == null ? "" : id);
        p.notifyListeners("radio", data);
    }

    @PluginMethod
    public void setData(PluginCall call) {
        String snapshot = call.getString("snapshot", "");
        String state = call.getString("state", "");
        String merged;
        try {
            merged = NQWidgets.syncFromApp(getContext(), snapshot, state);
        } catch (Exception e) {
            call.reject("widgets: " + e.getMessage());
            return;
        }
        JSObject r = new JSObject();
        r.put("state", merged);
        call.resolve(r);
    }

    @PluginMethod
    public void radioState(PluginCall call) {
        NQRadioService.Status s = NQRadioService.status(getContext());
        JSObject r = new JSObject();
        r.put("playing", s.active());
        r.put("id", s.active() ? s.id : "");
        call.resolve(r);
    }

    @PluginMethod
    public void radioStop(PluginCall call) {
        // the player lives on the main thread; resolve once it has stopped
        new Handler(Looper.getMainLooper()).post(() -> {
            try { NQRadioService.stopNow(getContext()); } catch (Exception ignored) {}
            call.resolve();
        });
    }
}
