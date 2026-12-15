package net.nuralquran.app.widgets;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * The widgets' data from the app (src/native/widgets.js):
 *   setData({ snapshot, state }) → { state }   (merged with what the widgets changed)
 */
@CapacitorPlugin(name = "NQWidgets")
public class NQWidgetsPlugin extends Plugin {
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
}
