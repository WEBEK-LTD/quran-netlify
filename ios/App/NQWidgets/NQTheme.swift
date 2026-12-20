import SwiftUI
import WidgetKit

// The app's colours: dark and light follow the system appearance.
enum NQTheme {
    private static func rgb(_ hex: UInt32) -> UIColor {
        UIColor(red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255,
                blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
    }
    private static func dyn(_ dark: UInt32, _ light: UInt32) -> Color {
        Color(UIColor { $0.userInterfaceStyle == .dark ? rgb(dark) : rgb(light) })
    }
    static let bg = dyn(0x060D0A, 0xF8F9F5)
    static let surface = dyn(0x0E1C16, 0xFFFFFF)
    static let raise = dyn(0x13251D, 0xF1F4EE)
    static let line = dyn(0x1F3A2E, 0xDBE2D6)
    static let text = dyn(0xF1EBDC, 0x13201A)
    static let muted = dyn(0xA9B6AC, 0x4D5B53)
    static let gold = dyn(0xD6B267, 0x8C6A1E)
    static let gold2 = dyn(0xF0D89A, 0xA07A22)
    static let emerald = dyn(0x3AA57D, 0x0D6046)

    static var background: some View {
        LinearGradient(colors: [surface, bg], startPoint: .top, endPoint: .bottom)
    }
}

struct NQEntry: TimelineEntry {
    let date: Date
    let snap: NQSnapshot?
    let state: NQState
    /// the tasbih widget's dhikr ("" = the tasbih's current one)
    var dhikr: String = ""
}

struct NQProvider: TimelineProvider {
    func placeholder(in context: Context) -> NQEntry {
        NQEntry(date: Date(), snap: NQStore.snapshot(), state: NQState())
    }

    func getSnapshot(in context: Context, completion: @escaping (NQEntry) -> Void) {
        completion(NQEntry(date: Date(), snap: NQStore.snapshot(), state: NQStore.state()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<NQEntry>) -> Void) {
        let now = Date()
        completion(NQProvider.timeline(now: now, snap: NQStore.snapshot(now: now), state: NQStore.state()))
    }

    /// an entry at every moment the look changes over the next 30 hours, then a fresh timeline
    /// (whose days NQAstro carries on when the app has not been opened for a while)
    static func timeline(now: Date, snap: NQSnapshot?, state: NQState) -> Timeline<NQEntry> {
        var dates = [now]
        if let s = snap { dates += NQCalc.boundaries(s, from: now, hours: 30) }
        let entries = dates.prefix(90).map { NQEntry(date: $0, snap: snap, state: state) }
        let last = entries.last?.date ?? now
        let refresh = min(max(last, now.addingTimeInterval(3600)), now.addingTimeInterval(30 * 3600))
        return Timeline(entries: Array(entries), policy: .after(refresh))
    }
}

/// Before the app has written anything: one line that says what to do.
struct NQSetupView: View {
    let snap: NQSnapshot?
    var body: some View {
        VStack(spacing: 6) {
            Image(systemName: "moon.stars.fill").font(.title3).foregroundStyle(NQTheme.gold)
            Group {
                if let t = snap?.t("setup").nonEmpty { Text(t) } else { Text("افتح التطبيق مرة لتجهيز الويدجت") }
            }
            .font(.caption).multilineTextAlignment(.center).foregroundStyle(NQTheme.muted)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

struct NQHeader: View {
    let icon: String
    let text: String
    var body: some View {
        HStack(spacing: 4) {
            Image(systemName: icon).font(.system(size: 11, weight: .semibold))
            Text(text).font(.system(size: 12, weight: .semibold)).lineLimit(1)
        }
        .foregroundStyle(NQTheme.gold)
    }
}

struct NQRing: View {
    let fraction: Double
    var width: CGFloat = 6
    var body: some View {
        ZStack {
            Circle().stroke(NQTheme.line, lineWidth: width)
            Circle().trim(from: 0, to: max(0, min(1, fraction)))
                .stroke(NQTheme.gold, style: StrokeStyle(lineWidth: width, lineCap: .round))
                .rotationEffect(.degrees(-90))
        }
    }
}

extension String {
    var nonEmpty: String? { isEmpty ? nil : self }
}

/// a countdown that never runs backwards (the end must be after the start)
func nqRange(_ from: Date, _ to: Date) -> ClosedRange<Date> {
    from < to ? from...to : to.addingTimeInterval(-1)...to
}
