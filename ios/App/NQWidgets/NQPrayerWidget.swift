import SwiftUI
import WidgetKit

// Prayer times: small (next prayer + live countdown), medium (the five prayers + Hijri + city),
// large (the list + the verse of the day). In Ramadan the small one counts down to iftar / the
// end of suhoor. On the lock screen: inline (Hijri + next prayer), circular (countdown ring),
// rectangular (next prayer / iftar).
struct NQPrayerWidget: Widget {
    var body: some WidgetConfiguration {
        // long-press → Edit Widget → City (NQConfig.swift)
        AppIntentConfiguration(kind: "NQPrayer", intent: NQPrayerConfig.self, provider: NQPrayerProvider()) { e in
            NQPrayerView(entry: e)
        }
        .configurationDisplayName("مواقيت الصلاة")
        .description("الصلاة القادمة والعد التنازلي ومواقيت اليوم")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryInline, .accessoryCircular, .accessoryRectangular])
    }
}

/// what the countdown points at right now
struct NQFocus {
    let title: String
    let name: String
    let label: String
    let target: Date
    let from: Date
    let justIn: Bool
}

enum NQPrayerFocus {
    static func make(_ s: NQSnapshot, _ now: Date) -> NQFocus? {
        guard let next = NQCalc.next(s, now) else { return nil }
        let prevDate = NQCalc.previous(s, now)?.date ?? next.date.addingTimeInterval(-3 * 3600)
        // Ramadan: iftar (Fajr → Maghrib) and the end of suhoor (Isha → Fajr)
        if let d = NQCalc.day(s, now), !d.ramadan.isEmpty, let fajr = d.time("fajr"), let maghrib = d.time("maghrib") {
            let title = s.t("ramadanDay", ["n": d.ramadan])
            if now >= fajr && now < maghrib, let m = d.times["maghrib"] {
                return NQFocus(title: title, name: s.t("iftar"), label: m.l, target: maghrib, from: fajr, justIn: false)
            }
            if let isha = d.time("isha"), now >= isha, let fn = d.fajrNext {
                return NQFocus(title: title, name: s.t("suhoor"), label: fn.l, target: fn.date, from: isha, justIn: false)
            }
            if now < fajr, let f = d.times["fajr"] {
                return NQFocus(title: title, name: s.t("suhoor"), label: f.l, target: fajr, from: now.addingTimeInterval(-3600), justIn: false)
            }
        }
        if let j = NQCalc.justIn(s, now) {
            return NQFocus(title: s.t("now"), name: j.name, label: j.label, target: next.date, from: j.date, justIn: true)
        }
        return NQFocus(title: s.t("next"), name: next.name, label: next.label, target: next.date, from: prevDate, justIn: false)
    }
}

struct NQPrayerView: View {
    let entry: NQEntry
    @Environment(\.widgetFamily) var family

    var body: some View {
        let s = entry.snap
        Group {
            if let s = s, let f = NQPrayerFocus.make(s, entry.date) {
                switch family {
                case .accessoryInline: inline(s, f)
                case .accessoryCircular: circular(s, f)
                case .accessoryRectangular: rectangular(s, f)
                case .systemMedium: medium(s, f)
                case .systemLarge: large(s, f)
                default: small(s, f)
                }
            } else {
                if family == .accessoryInline { Text("نور القرآن") } else { NQSetupView(snap: s) }
            }
        }
        .modifier(NQFamilyFrame(snap: s, url: "nuralquran://prayer-times"))
    }

    // MARK: home screen

    func small(_ s: NQSnapshot, _ f: NQFocus) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            NQHeader(icon: "moon.stars.fill", text: f.title)
            Spacer(minLength: 0)
            Text(f.name).font(.system(size: 26, weight: .bold)).lineLimit(1).minimumScaleFactor(0.6)
            Text(f.label).font(.system(size: 15, weight: .medium)).foregroundStyle(NQTheme.muted)
            if f.justIn {
                Text(s.t("now")).font(.system(size: 17, weight: .semibold)).foregroundStyle(NQTheme.gold)
            } else {
                Text(timerInterval: nqRange(entry.date, f.target), countsDown: true)
                    .font(.system(size: 20, weight: .semibold).monospacedDigit())
                    .foregroundStyle(NQTheme.gold)
                    .lineLimit(1)
            }
            Spacer(minLength: 0)
            Text(s.city).font(.system(size: 11)).foregroundStyle(NQTheme.muted).lineLimit(1)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    func prayerRow(_ s: NQSnapshot, sunrise: Bool) -> some View {
        let d = NQCalc.day(s, entry.date)
        let list = d.map { NQCalc.prayers(s, $0, sunrise: sunrise) } ?? []
        let nextKey = NQCalc.next(s, entry.date).flatMap { n in list.contains(n) ? n.key : nil }
        return HStack(spacing: 4) {
            ForEach(list, id: \.key) { p in
                VStack(spacing: 2) {
                    Text(p.name).font(.system(size: 11, weight: .medium)).lineLimit(1).minimumScaleFactor(0.7)
                    Text(p.label).font(.system(size: 12, weight: .semibold).monospacedDigit()).lineLimit(1).minimumScaleFactor(0.6)
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 6)
                .background(RoundedRectangle(cornerRadius: 10).fill(p.key == nextKey ? NQTheme.gold.opacity(0.18) : NQTheme.raise))
                .foregroundStyle(p.key == nextKey ? NQTheme.gold : NQTheme.text)
            }
        }
    }

    func medium(_ s: NQSnapshot, _ f: NQFocus) -> some View {
        let d = NQCalc.day(s, entry.date)
        return VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    NQHeader(icon: "moon.stars.fill", text: f.title)
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Text(f.name).font(.system(size: 22, weight: .bold)).lineLimit(1)
                        Text(f.label).font(.system(size: 14)).foregroundStyle(NQTheme.muted)
                    }
                    if f.justIn {
                        Text(s.t("now")).font(.system(size: 15, weight: .semibold)).foregroundStyle(NQTheme.gold)
                    } else {
                        Text(timerInterval: nqRange(entry.date, f.target), countsDown: true)
                            .font(.system(size: 16, weight: .semibold).monospacedDigit()).foregroundStyle(NQTheme.gold)
                    }
                }
                Spacer(minLength: 8)
                VStack(alignment: .trailing, spacing: 2) {
                    Text(d?.hijri ?? "").font(.system(size: 12, weight: .semibold)).lineLimit(1)
                    Text(s.city).font(.system(size: 11)).foregroundStyle(NQTheme.muted).lineLimit(1)
                    if let note = d?.note, !note.isEmpty {
                        Text(note).font(.system(size: 10)).foregroundStyle(NQTheme.gold).lineLimit(1).minimumScaleFactor(0.8)
                    }
                }
            }
            Spacer(minLength: 0)
            prayerRow(s, sunrise: false)
        }
    }

    func large(_ s: NQSnapshot, _ f: NQFocus) -> some View {
        let d = NQCalc.day(s, entry.date)
        let list = d.map { NQCalc.prayers(s, $0, sunrise: true) } ?? []
        let nextKey = NQCalc.next(s, entry.date).flatMap { n in list.contains(n) ? n.key : nil }
        return VStack(alignment: .leading, spacing: 8) {
            HStack {
                NQHeader(icon: "moon.stars.fill", text: s.city.nonEmpty ?? s.t("next"))
                Spacer()
                Text(d?.hijri ?? "").font(.system(size: 12, weight: .semibold)).foregroundStyle(NQTheme.muted)
            }
            VStack(spacing: 3) {
                ForEach(list, id: \.key) { p in
                    HStack {
                        Text(p.name).font(.system(size: 15, weight: p.key == nextKey ? .bold : .regular))
                        Spacer()
                        if p.key == nextKey && !f.justIn {
                            Text(timerInterval: nqRange(entry.date, p.date), countsDown: true)
                                .font(.system(size: 12).monospacedDigit()).foregroundStyle(NQTheme.gold)
                                .frame(maxWidth: 80)
                        }
                        Text(p.label).font(.system(size: 15, weight: .semibold).monospacedDigit())
                    }
                    .padding(.horizontal, 10).padding(.vertical, 5)
                    .background(RoundedRectangle(cornerRadius: 9).fill(p.key == nextKey ? NQTheme.gold.opacity(0.18) : Color.clear))
                    .foregroundStyle(p.key == nextKey ? NQTheme.gold : NQTheme.text)
                }
            }
            Divider().overlay(NQTheme.line)
            if let a = d?.ayah, !a.text.isEmpty {
                VStack(alignment: .leading, spacing: 4) {
                    NQHeader(icon: "book.closed.fill", text: s.t("ayah"))
                    Text(a.text).font(.system(size: 15)).lineLimit(3).minimumScaleFactor(0.8)
                    Text(a.ref).font(.system(size: 11)).foregroundStyle(NQTheme.muted)
                }
            }
            Spacer(minLength: 0)
        }
    }

    // MARK: lock screen

    func inline(_ s: NQSnapshot, _ f: NQFocus) -> some View {
        let d = NQCalc.day(s, entry.date)
        // «٦ رجب · الظهر ١٢:٠٥» (the month without the year)
        let hijri = d.map { day -> String in
            var parts = day.hMonth.split(separator: " ").map(String.init)
            if parts.count > 1 { parts.removeLast() }
            return "\(day.hDay) \(parts.joined(separator: " "))"
        } ?? ""
        return Text(verbatim: "\(hijri) · \(f.name) \(f.label)")
    }

    func circular(_ s: NQSnapshot, _ f: NQFocus) -> some View {
        ZStack {
            AccessoryWidgetBackground()
            ProgressView(timerInterval: nqRange(f.from, f.target), countsDown: true) {
                Text(f.name)
            } currentValueLabel: {
                VStack(spacing: 0) {
                    Text(f.name).font(.system(size: 10, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.6)
                    Text(f.label).font(.system(size: 10).monospacedDigit()).lineLimit(1).minimumScaleFactor(0.5)
                }
            }
            .progressViewStyle(.circular)
        }
        .widgetAccentable()
    }

    func rectangular(_ s: NQSnapshot, _ f: NQFocus) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(f.title).font(.system(size: 12, weight: .semibold)).widgetAccentable().lineLimit(1)
            Text(verbatim: "\(f.name) · \(f.label)").font(.system(size: 16, weight: .bold)).lineLimit(1).minimumScaleFactor(0.7)
            if f.justIn {
                Text(s.t("now")).font(.system(size: 14))
            } else {
                Text(timerInterval: nqRange(entry.date, f.target), countsDown: true)
                    .font(.system(size: 14, weight: .medium).monospacedDigit())
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Home-screen families get the app background; lock-screen ones stay transparent.
struct NQFamilyFrame: ViewModifier {
    let snap: NQSnapshot?
    let url: String?
    @Environment(\.widgetFamily) var family

    func body(content: Content) -> some View {
        let lock = family == .accessoryInline || family == .accessoryCircular || family == .accessoryRectangular
        return content
            .foregroundStyle(lock ? Color.primary : NQTheme.text)
            .environment(\.layoutDirection, (snap?.rtl ?? true) ? .rightToLeft : .leftToRight)
            .environment(\.locale, Locale(identifier: snap?.localeIdentifier ?? "ar_EG@numbers=arab"))
            .widgetURL(url.flatMap { URL(string: $0) })
            .containerBackground(for: .widget) {
                if lock { Color.clear } else { NQTheme.background }
            }
    }
}
