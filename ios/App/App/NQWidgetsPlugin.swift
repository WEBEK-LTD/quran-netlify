import Foundation
import Capacitor
import WidgetKit
#if canImport(ActivityKit)
import ActivityKit
#endif

/// The home-screen / lock-screen widgets' data (src/native/widgets.js):
///   setData({ snapshot, state }) → { state }   (the state merged with what the widgets changed)
/// Also keeps the Live Activity: the countdown to the next adhan on the lock screen and in the
/// Dynamic Island, started while the app is open in the 90 minutes before a prayer.
@objc(NQWidgetsPlugin)
public class NQWidgetsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NQWidgetsPlugin"
    public let jsName = "NQWidgets"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setData", returnType: CAPPluginReturnPromise)
    ]

    @objc func setData(_ call: CAPPluginCall) {
        let snapshot = call.getString("snapshot") ?? ""
        let state = call.getString("state") ?? ""
        let r = NQStore.syncFromApp(snapshotJSON: snapshot, stateJSON: state)
        if r.changed { WidgetCenter.shared.reloadAllTimelines() }
        call.resolve(["state": r.state])
        DispatchQueue.main.async {
            if #available(iOS 16.2, *) { NQLiveActivity.refresh() }
        }
    }
}

@available(iOS 16.2, *)
enum NQLiveActivity {
    static let lead: TimeInterval = 90 * 60      // start up to 90 min before the adhan
    static let linger: TimeInterval = 10 * 60    // «حان الآن» for 10 min after it

    static func refresh(now: Date = Date()) {
        let all = Activity<NQPrayerAttributes>.activities
        guard let snap = NQStore.snapshot(), snap.live?.enabled ?? true, let next = NQCalc.next(snap, now) else {
            end(all, now: now, immediately: true)
            return
        }
        // the ones for a prayer that has passed
        let ms = next.date.timeIntervalSince1970 * 1000
        let stale = all.filter { $0.content.state.time != ms }
        end(stale.filter { Date(timeIntervalSince1970: $0.content.state.time / 1000).addingTimeInterval(linger) <= now }, now: now, immediately: true)

        let current = all.filter { $0.content.state.time == ms && $0.activityState == .active }
        let state = NQPrayerAttributes.ContentState(
            key: next.key, name: next.name, label: next.label, time: ms,
            title: snap.t("nextAdhan"), nowText: snap.t("now"), city: snap.city)
        let content = ActivityContent(state: state, staleDate: next.date.addingTimeInterval(1))

        if let a = current.first {
            if a.content.state != state { Task { await a.update(content) } }
            return
        }
        guard next.date.timeIntervalSince(now) <= lead, ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        // a newer prayer replaces any older countdown still shown
        end(all.filter { $0.content.state.time != ms }, now: now, immediately: true)
        do {
            _ = try Activity.request(attributes: NQPrayerAttributes(lang: snap.lang, rtl: snap.rtl), content: content, pushType: nil)
        } catch {
            NSLog("[NurAlQuran] live activity: \(error)")
        }
    }

    private static func end(_ list: [Activity<NQPrayerAttributes>], now: Date, immediately: Bool) {
        for a in list {
            Task { await a.end(nil, dismissalPolicy: immediately ? .immediate : .default) }
        }
    }
}
