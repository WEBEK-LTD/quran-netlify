import Foundation
import UIKit
import Capacitor
import WidgetKit
import CryptoKit
#if canImport(ActivityKit)
import ActivityKit
#endif

/// The home-screen / lock-screen widgets' data (src/native/widgets.js):
///   setData({ snapshot, state }) → { state }   (the state merged with what the widgets changed)
///   radioState() → { playing, id }             the radio the widget plays natively (NQRadioPlayer)
///   radioStop()                                 stop it (the app plays something itself)
///   event "radio" { playing, id }
/// Also keeps the Live Activity (the countdown to the next adhan on the lock screen and in the
/// Dynamic Island): started by the app while it is open in the 90 minutes before a prayer, and —
/// iOS 17.2+ — by the server ~30 min before each prayer without the app (push-to-start).
@objc(NQWidgetsPlugin)
public class NQWidgetsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NQWidgetsPlugin"
    public let jsName = "NQWidgets"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setData", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "radioState", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "radioStop", returnType: CAPPluginReturnPromise),
    ]

    private var radioObserver: NSObjectProtocol?

    override public func load() {
        radioObserver = NotificationCenter.default.addObserver(forName: NQRadioShared.changed, object: nil, queue: .main) { [weak self] n in
            self?.notifyListeners("radio", data: [
                "playing": (n.userInfo?["playing"] as? Bool) ?? false,
                "id": (n.userInfo?["id"] as? String) ?? "",
            ])
        }
    }

    deinit {
        if let o = radioObserver { NotificationCenter.default.removeObserver(o) }
    }

    @objc func setData(_ call: CAPPluginCall) {
        let snapshot = call.getString("snapshot") ?? ""
        let state = call.getString("state") ?? ""
        let r = NQStore.syncFromApp(snapshotJSON: snapshot, stateJSON: state)
        if r.changed { WidgetCenter.shared.reloadAllTimelines() }
        call.resolve(["state": r.state])
        DispatchQueue.main.async {
            if #available(iOS 16.2, *) {
                NQLiveActivity.refresh()
                NQLiveActivity.register()
            }
        }
    }

    @objc func radioState(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let p = NQRadioPlayer.shared
            call.resolve(["playing": p.active, "id": p.stationId])
        }
    }

    @objc func radioStop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            NQRadioPlayer.shared.stop()
            call.resolve()
        }
    }
}

@available(iOS 16.2, *)
enum NQLiveActivity {
    static let lead: TimeInterval = 90 * 60       // the app starts it up to 90 min before the adhan
    static let linger: TimeInterval = 10 * 60     // «حان الآن» for 10 min after it
    static let pushLead: TimeInterval = 30 * 60   // the server starts it 30 min before
    static let pushLinger: TimeInterval = 15 * 60 // and ends it 15 min after
    static let api = "https://api.nuralquran.net/v1/live-activity"

    private static let installKey = "nq_live_install"
    private static let tokenKey = "nq_live_start_token"
    private static let sentKey = "nq_live_registered"   // "<hash>|<unix time>"
    private static var watched = Set<String>()
    private static var observing = false

    static var install: String {
        if let v = UserDefaults.standard.string(forKey: installKey), !v.isEmpty { return v }
        let v = UUID().uuidString.lowercased()
        UserDefaults.standard.set(v, forKey: installKey)
        return v
    }

    static func itemId(_ ms: Double, _ key: String) -> String { "\(Int(ms / 1000))_\(key)" }

    // MARK: the app's own start (while it is open)

    static func refresh(now: Date = Date()) {
        let all = Activity<NQPrayerAttributes>.activities
        guard let snap = NQStore.snapshot(now: now), snap.live?.enabled ?? true, let next = NQCalc.next(snap, now) else {
            end(all)
            return
        }
        // the ones for a prayer that has passed
        let ms = next.date.timeIntervalSince1970 * 1000
        let stale = all.filter { $0.content.state.time != ms }
        end(stale.filter { Date(timeIntervalSince1970: $0.content.state.time / 1000).addingTimeInterval(linger) <= now })

        let current = all.filter { $0.content.state.time == ms && $0.activityState == .active }
        let state = contentState(snap, next)
        let content = ActivityContent(state: state, staleDate: next.date.addingTimeInterval(1))

        if let a = current.first {
            if a.content.state != state { Task { await a.update(content) } }
            // the server may have started one more for the same prayer: keep one
            for extra in current.dropFirst() { Task { await extra.end(nil, dismissalPolicy: .immediate) } }
            return
        }
        guard next.date.timeIntervalSince(now) <= lead, ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        // a newer prayer replaces any older countdown still shown
        end(all.filter { $0.content.state.time != ms })
        do {
            // pushType .token: its update token goes to the server, which ends it after the adhan
            let a = try Activity.request(attributes: NQPrayerAttributes(lang: snap.lang, rtl: snap.rtl), content: content, pushType: .token)
            watch(a)
        } catch {
            NSLog("[NurAlQuran] live activity: \(error)")
        }
    }

    private static func contentState(_ snap: NQSnapshot, _ p: NQPrayerPoint) -> NQPrayerAttributes.ContentState {
        NQPrayerAttributes.ContentState(
            key: p.key, name: p.name, label: p.label, time: p.date.timeIntervalSince1970 * 1000,
            title: snap.t("nextAdhan"), nowText: snap.t("now"), city: snap.city)
    }

    private static func end(_ list: [Activity<NQPrayerAttributes>]) {
        for a in list { Task { await a.end(nil, dismissalPolicy: .immediate) } }
    }

    // MARK: the server's start (push-to-start, iOS 17.2+)

    /// From AppDelegate (also on a background launch after a push started an activity):
    /// the push-to-start token, and each activity's update token, go to the server.
    static func startObserving() {
        guard !observing else { return }
        observing = true
        if #available(iOS 17.2, *) {
            Task {
                for await data in Activity<NQPrayerAttributes>.pushToStartTokenUpdates {
                    let hex = data.map { String(format: "%02x", $0) }.joined()
                    await MainActor.run {
                        if UserDefaults.standard.string(forKey: tokenKey) != hex {
                            UserDefaults.standard.set(hex, forKey: tokenKey)
                            UserDefaults.standard.removeObject(forKey: sentKey)
                        }
                        register()
                    }
                }
            }
        }
        Task {
            for await a in Activity<NQPrayerAttributes>.activityUpdates {
                await MainActor.run { watch(a) }
            }
        }
        for a in Activity<NQPrayerAttributes>.activities { watch(a) }
    }

    private static func watch(_ a: Activity<NQPrayerAttributes>) {
        guard !watched.contains(a.id) else { return }
        watched.insert(a.id)
        let item = itemId(a.content.state.time, a.content.state.key)
        Task {
            for await data in a.pushTokenUpdates {
                let hex = data.map { String(format: "%02x", $0) }.joined()
                post("activity", ["install": install, "item": item, "token": hex])
            }
        }
    }

    /// The next 7 days' prayers → the server (only when they changed, or every 3 days).
    static func register(now: Date = Date()) {
        guard #available(iOS 17.2, *) else { return }
        guard let token = UserDefaults.standard.string(forKey: tokenKey), !token.isEmpty else { return }
        let snap = NQStore.snapshot(now: now)
        let enabled = (snap?.live?.enabled ?? true) && ActivityAuthorizationInfo().areActivitiesEnabled
        guard let s = snap, enabled else {
            if UserDefaults.standard.string(forKey: sentKey) != nil {
                post("unregister", ["install": install]) { ok in if ok { UserDefaults.standard.removeObject(forKey: sentKey) } }
            }
            return
        }
        var items: [[String: Any]] = []
        let until = now.addingTimeInterval(7 * 86400)
        for d in s.days where d.endDate > now && d.startDate < until {
            for p in NQCalc.prayers(s, d) where p.date.timeIntervalSince(now) > 120 && p.date <= until {
                let st = contentState(s, p)
                let at = p.date.timeIntervalSince1970
                items.append([
                    "id": itemId(st.time, p.key),
                    "start": Int(at - pushLead), "at": Int(at), "end": Int(at + pushLinger),
                    "attrs": ["lang": s.lang, "rtl": s.rtl],
                    "state": ["key": st.key, "name": st.name, "label": st.label, "time": st.time,
                              "title": st.title, "nowText": st.nowText, "city": st.city],
                    "alert": ["title": p.name, "body": "\(st.title) · \(p.label)"],
                ])
                if items.count >= 40 { break }
            }
            if items.count >= 40 { break }
        }
        guard !items.isEmpty else { return }
        let body: [String: Any] = ["install": install, "token": token, "items": items]
        guard let json = try? JSONSerialization.data(withJSONObject: body, options: [.sortedKeys]) else { return }
        // the same schedule as last time → again only after 3 days
        let hash = SHA256.hash(data: json).prefix(12).map { String(format: "%02x", $0) }.joined()
        if let last = UserDefaults.standard.string(forKey: sentKey) {
            let parts = last.split(separator: "|")
            if parts.count == 2, String(parts[0]) == hash, let t = Double(parts[1]), now.timeIntervalSince1970 - t < 3 * 86400 { return }
        }
        post("register", body) { ok in
            if ok { UserDefaults.standard.set("\(hash)|\(Int(now.timeIntervalSince1970))", forKey: sentKey) }
        }
    }

    private static func post(_ path: String, _ body: [String: Any], done: ((Bool) -> Void)? = nil) {
        guard let url = URL(string: "\(api)/\(path)"), let data = try? JSONSerialization.data(withJSONObject: body) else { return }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue("app", forHTTPHeaderField: "X-NQ-Client")   // the API's write guard
        req.httpBody = data
        req.timeoutInterval = 20
        DispatchQueue.main.async {
            // a background launch (a push started an activity) has a few seconds: finish the request
            var bg: UIBackgroundTaskIdentifier = .invalid
            bg = UIApplication.shared.beginBackgroundTask(withName: "nq-live") {
                UIApplication.shared.endBackgroundTask(bg); bg = .invalid
            }
            URLSession.shared.dataTask(with: req) { _, resp, _ in
                let ok = (resp as? HTTPURLResponse).map { (200..<300).contains($0.statusCode) } ?? false
                DispatchQueue.main.async {
                    done?(ok)
                    if bg != .invalid { UIApplication.shared.endBackgroundTask(bg); bg = .invalid }
                }
            }.resume()
        }
    }
}
