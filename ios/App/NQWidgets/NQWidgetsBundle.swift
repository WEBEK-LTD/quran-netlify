import SwiftUI
import WidgetKit
import ActivityKit
import AppIntents

@main
struct NQWidgetsBundle: WidgetBundle {
    var body: some Widget {
        NQMainWidgets().body
        NQMoreWidgets().body
        NQPrayerLiveActivity()
        if #available(iOS 18.0, *) {
            NQControls().body
        }
    }
}

struct NQMainWidgets: WidgetBundle {
    var body: some Widget {
        NQPrayerWidget()
        NQAyahWidget()
        NQKhatmaWidget()
        NQTasbihWidget()
        NQAdhkarWidget()
        NQHijriWidget()
    }
}

struct NQMoreWidgets: WidgetBundle {
    var body: some Widget {
        NQShortcutsWidget()
        NQSunnahWidget()
        NQTrackerWidget()
        NQHifzWidget()
        NQRadioWidget()
        NQQiyamWidget()
    }
}

// MARK: - Live Activity: the countdown to the adhan (lock screen + Dynamic Island)

struct NQPrayerLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: NQPrayerAttributes.self) { context in
            NQLiveLockView(context: context)
                .activityBackgroundTint(Color(red: 0.055, green: 0.11, blue: 0.086))
                .activitySystemActionForegroundColor(Color(red: 0.84, green: 0.70, blue: 0.40))
        } dynamicIsland: { context in
            let st = context.state
            let at = Date(timeIntervalSince1970: st.time / 1000)
            let dir: LayoutDirection = context.attributes.rtl ? .rightToLeft : .leftToRight
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Label(st.name, systemImage: "moon.stars.fill")
                        .font(.headline)
                        .foregroundStyle(Color(red: 0.84, green: 0.70, blue: 0.40))
                        .environment(\.layoutDirection, dir)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Text(st.label).font(.headline.monospacedDigit())
                }
                DynamicIslandExpandedRegion(.bottom) {
                    HStack {
                        Text(st.title).font(.subheadline).foregroundStyle(.secondary)
                        Spacer()
                        NQLiveTimer(at: at, nowText: st.nowText, stale: context.isStale)
                            .font(.title2.weight(.semibold).monospacedDigit())
                    }
                    .environment(\.layoutDirection, dir)
                }
            } compactLeading: {
                Image(systemName: "moon.stars.fill").foregroundStyle(Color(red: 0.84, green: 0.70, blue: 0.40))
            } compactTrailing: {
                NQLiveTimer(at: at, nowText: st.nowText, stale: context.isStale)
                    .font(.caption.monospacedDigit())
                    .frame(maxWidth: 56)
            } minimal: {
                Image(systemName: "moon.stars.fill").foregroundStyle(Color(red: 0.84, green: 0.70, blue: 0.40))
            }
            .widgetURL(URL(string: "nuralquran://prayer-times"))
        }
    }
}

struct NQLiveTimer: View {
    let at: Date
    let nowText: String
    let stale: Bool
    var body: some View {
        if stale || at <= Date() {
            Text(nowText)
        } else {
            Text(timerInterval: nqRange(Date(), at), countsDown: true)
        }
    }
}

struct NQLiveLockView: View {
    let context: ActivityViewContext<NQPrayerAttributes>
    var body: some View {
        let st = context.state
        let at = Date(timeIntervalSince1970: st.time / 1000)
        HStack(spacing: 12) {
            Image(systemName: "moon.stars.fill")
                .font(.title2)
                .foregroundStyle(Color(red: 0.84, green: 0.70, blue: 0.40))
            VStack(alignment: .leading, spacing: 2) {
                Text(st.title).font(.caption).foregroundStyle(Color.white.opacity(0.7))
                Text(verbatim: "\(st.name) · \(st.label)").font(.headline).foregroundStyle(.white)
                if !st.city.isEmpty { Text(st.city).font(.caption2).foregroundStyle(Color.white.opacity(0.6)) }
            }
            Spacer()
            NQLiveTimer(at: at, nowText: st.nowText, stale: context.isStale)
                .font(.title.weight(.semibold).monospacedDigit())
                .foregroundStyle(Color(red: 0.94, green: 0.85, blue: 0.60))
                .multilineTextAlignment(.trailing)
                .frame(maxWidth: 140, alignment: .trailing)
        }
        .padding(16)
        .environment(\.layoutDirection, context.attributes.rtl ? .rightToLeft : .leftToRight)
        .environment(\.locale, Locale(identifier: context.attributes.lang == "ar" ? "ar_EG@numbers=arab"
                                      : context.attributes.lang == "ur" ? "ur_PK@numbers=arabext" : context.attributes.lang))
    }
}

// MARK: - Control Center / Lock Screen buttons (iOS 18): Qibla, Radio, Mushaf

@available(iOS 18.0, *)
struct NQControls: WidgetBundle {
    var body: some Widget {
        NQQiblaControl()
        NQRadioControl()
        NQMushafControl()
    }
}

@available(iOS 18.0, *)
struct NQOpenQiblaIntent: AppIntent {
    static let title: LocalizedStringResource = "القبلة"
    static let isDiscoverable = false
    init() {}
    func perform() async throws -> some IntentResult & OpensIntent {
        .result(opensIntent: OpenURLIntent(URL(string: "https://nuralquran.net/qibla")!))
    }
}

@available(iOS 18.0, *)
struct NQOpenRadioIntent: AppIntent {
    static let title: LocalizedStringResource = "الإذاعة"
    static let isDiscoverable = false
    init() {}
    func perform() async throws -> some IntentResult & OpensIntent {
        .result(opensIntent: OpenURLIntent(URL(string: "https://nuralquran.net/radio")!))
    }
}

@available(iOS 18.0, *)
struct NQOpenMushafIntent: AppIntent {
    static let title: LocalizedStringResource = "المصحف"
    static let isDiscoverable = false
    init() {}
    func perform() async throws -> some IntentResult & OpensIntent {
        .result(opensIntent: OpenURLIntent(URL(string: "https://nuralquran.net/reader")!))
    }
}

@available(iOS 18.0, *)
struct NQQiblaControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "net.nuralquran.app.control.qibla") {
            ControlWidgetButton(action: NQOpenQiblaIntent()) {
                Label("القبلة", systemImage: "location.north.line.fill")
            }
        }
        .displayName("القبلة")
    }
}

@available(iOS 18.0, *)
struct NQRadioControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "net.nuralquran.app.control.radio") {
            ControlWidgetButton(action: NQOpenRadioIntent()) {
                Label("الإذاعة", systemImage: "dot.radiowaves.left.and.right")
            }
        }
        .displayName("الإذاعة")
    }
}

@available(iOS 18.0, *)
struct NQMushafControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "net.nuralquran.app.control.mushaf") {
            ControlWidgetButton(action: NQOpenMushafIntent()) {
                Label("المصحف", systemImage: "book.closed.fill")
            }
        }
        .displayName("المصحف")
    }
}
