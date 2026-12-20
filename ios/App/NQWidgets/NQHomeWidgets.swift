import SwiftUI
import WidgetKit
import AppIntents

// MARK: - Verse of the day (medium)

struct NQAyahWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "NQAyah", provider: NQProvider()) { e in
            let s = e.snap
            let d = NQCalc.day(s, e.date)
            Group {
                if let s = s, let a = d?.ayah, !a.text.isEmpty {
                    VStack(alignment: .leading, spacing: 6) {
                        NQHeader(icon: "book.closed.fill", text: s.t("ayah"))
                        Spacer(minLength: 0)
                        Text(a.text)
                            .font(.system(size: 17, weight: .medium))
                            .lineSpacing(4)
                            .multilineTextAlignment(.center)
                            .frame(maxWidth: .infinity)
                            .minimumScaleFactor(0.65)
                        Spacer(minLength: 0)
                        Text(a.ref).font(.system(size: 11)).foregroundStyle(NQTheme.muted).frame(maxWidth: .infinity)
                    }
                } else { NQSetupView(snap: s) }
            }
            .modifier(NQFamilyFrame(snap: s, url: d?.ayah?.url ?? "nuralquran://daily-ayah"))
        }
        .configurationDisplayName("آية اليوم")
        .description("آية جديدة كل يوم")
        .supportedFamilies([.systemMedium, .systemLarge])
    }
}

// MARK: - Khatma (small + lock circular)

struct NQKhatmaWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "NQKhatma", provider: NQProvider()) { e in
            NQKhatmaView(entry: e)
        }
        .configurationDisplayName("الختمة")
        .description("تابع القراءة من حيث توقفت")
        .supportedFamilies([.systemSmall, .accessoryCircular])
    }
}

struct NQKhatmaView: View {
    let entry: NQEntry
    @Environment(\.widgetFamily) var family

    var body: some View {
        let s = entry.snap
        let k = s?.khatma
        Group {
            if let s = s {
                if family == .accessoryCircular {
                    Gauge(value: Double(k?.pct ?? 0), in: 0...100) {
                        Image(systemName: "book.fill")
                    } currentValueLabel: {
                        Text(k?.pctLabel ?? s.num(0))
                    }
                    .gaugeStyle(.accessoryCircularCapacity)
                    .widgetAccentable()
                } else {
                    VStack(alignment: .leading, spacing: 6) {
                        NQHeader(icon: "book.fill", text: s.t("khatma"))
                        Spacer(minLength: 0)
                        ZStack {
                            NQRing(fraction: Double(k?.pct ?? 0) / 100, width: 7)
                            Text(k?.pctLabel ?? s.num(0)).font(.system(size: 20, weight: .bold).monospacedDigit())
                        }
                        .frame(width: 70, height: 70)
                        .frame(maxWidth: .infinity)
                        Spacer(minLength: 0)
                        Text(k?.resume ?? s.t("start")).font(.system(size: 12, weight: .medium))
                            .lineLimit(1).minimumScaleFactor(0.7).frame(maxWidth: .infinity)
                    }
                }
            } else { NQSetupView(snap: s) }
        }
        .modifier(NQFamilyFrame(snap: s, url: k?.url ?? "nuralquran://reader"))
    }
}

// MARK: - Tasbih (small, interactive: +1 without opening the app)

struct NQTasbihWidget: Widget {
    var body: some WidgetConfiguration {
        // long-press → Edit Widget → Dhikr (NQConfig.swift); the custom dhikr shows its own words
        AppIntentConfiguration(kind: "NQTasbih", intent: NQTasbihConfig.self, provider: NQTasbihProvider()) { e in
            let s = e.snap
            Group {
                if let s = s, let info = s.tasbih {
                    let tb = info.item(e.dhikr)
                    let count = NQStore.tasbihCount(info, e.state, e.dhikr)
                    let target = max(1, tb.target)
                    let shown = count % target == 0 ? (count > 0 ? target : 0) : count % target
                    VStack(spacing: 4) {
                        Text(tb.text).font(.system(size: 13, weight: .semibold)).lineLimit(2).minimumScaleFactor(0.6)
                            .multilineTextAlignment(.center)
                        Button(intent: NQTasbihIntent(dhikr: e.dhikr)) {
                            ZStack {
                                NQRing(fraction: Double(shown) / Double(target), width: 7)
                                VStack(spacing: 0) {
                                    Text(s.num(shown)).font(.system(size: 24, weight: .bold).monospacedDigit())
                                        .contentTransition(.numericText())
                                    Text(s.num(target)).font(.system(size: 10)).foregroundStyle(NQTheme.muted)
                                }
                            }
                            .frame(width: 74, height: 74)
                        }
                        .buttonStyle(.plain)
                        Text(s.t("plus")).font(.system(size: 10)).foregroundStyle(NQTheme.gold)
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else { NQSetupView(snap: s) }
            }
            .modifier(NQFamilyFrame(snap: s, url: "nuralquran://tasbih"))
        }
        .configurationDisplayName("المسبحة")
        .description("سبّح من الشاشة الرئيسية")
        .supportedFamilies([.systemSmall])
    }
}

// MARK: - Adhkar (small: morning / evening / sleep by the time)

struct NQAdhkarWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "NQAdhkar", provider: NQProvider()) { e in
            let s = e.snap
            let slot = NQCalc.adhkarSlot(s, e.date)
            Group {
                if let s = s {
                    VStack(alignment: .leading, spacing: 6) {
                        NQHeader(icon: slot == "morning" ? "sun.max.fill" : slot == "evening" ? "sunset.fill" : "moon.fill", text: s.t(slot))
                        Spacer(minLength: 0)
                        Text(s.t("\(slot)Text")).font(.system(size: 15, weight: .medium)).lineSpacing(3).minimumScaleFactor(0.7)
                        Spacer(minLength: 0)
                        Text(s.t("start"))
                            .font(.system(size: 12, weight: .semibold))
                            .padding(.horizontal, 12).padding(.vertical, 5)
                            .background(Capsule().fill(NQTheme.gold.opacity(0.18)))
                            .foregroundStyle(NQTheme.gold)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                } else { NQSetupView(snap: s) }
            }
            .modifier(NQFamilyFrame(snap: s, url: "nuralquran://adhkar?cat=\(slot)"))
        }
        .configurationDisplayName("الأذكار")
        .description("أذكار الصباح والمساء والنوم حسب الوقت")
        .supportedFamilies([.systemSmall])
    }
}

// MARK: - Hijri calendar (small)

struct NQHijriWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "NQHijri", provider: NQProvider()) { e in
            let s = e.snap
            let d = NQCalc.day(s, e.date)
            Group {
                if let s = s, let d = d {
                    VStack(spacing: 2) {
                        NQHeader(icon: "calendar", text: s.t("hijri"))
                        Spacer(minLength: 0)
                        Text(d.hDay).font(.system(size: 40, weight: .bold)).foregroundStyle(NQTheme.gold)
                        Text(d.hMonth).font(.system(size: 14, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.7)
                        Spacer(minLength: 0)
                        if !d.note.isEmpty {
                            Text(d.note).font(.system(size: 11)).foregroundStyle(NQTheme.muted)
                                .multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.8)
                        }
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else { NQSetupView(snap: s) }
            }
            .modifier(NQFamilyFrame(snap: s, url: "nuralquran://prayer-times"))
        }
        .configurationDisplayName("التقويم الهجري")
        .description("التاريخ الهجري وأقرب مناسبة")
        .supportedFamilies([.systemSmall])
    }
}

// MARK: - Shortcuts (medium)

struct NQShortcutsWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "NQShortcuts", provider: NQProvider()) { e in
            let s = e.snap
            let items = NQShortcut.all
            HStack(spacing: 8) {
                ForEach(items, id: \.key) { it in
                    Link(destination: URL(string: it.url)!) {
                        VStack(spacing: 6) {
                            Image(systemName: it.icon).font(.system(size: 22, weight: .semibold)).foregroundStyle(NQTheme.gold)
                            Text(s?.t(it.key).nonEmpty ?? it.fallback).font(.system(size: 12, weight: .medium)).lineLimit(1).minimumScaleFactor(0.7)
                        }
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                        .background(RoundedRectangle(cornerRadius: 14).fill(NQTheme.raise))
                    }
                }
            }
            .modifier(NQFamilyFrame(snap: s, url: nil))
        }
        .configurationDisplayName("اختصارات")
        .description("المصحف والقبلة والإذاعة والأذكار")
        .supportedFamilies([.systemMedium])
    }
}

struct NQShortcut: Hashable {
    let icon: String
    let key: String
    let fallback: String
    let url: String
    static let all = [
        NQShortcut(icon: "book.closed.fill", key: "mushaf", fallback: "المصحف", url: "nuralquran://reader"),
        NQShortcut(icon: "location.north.line.fill", key: "qibla", fallback: "القبلة", url: "nuralquran://qibla"),
        NQShortcut(icon: "dot.radiowaves.left.and.right", key: "radio", fallback: "الإذاعة", url: "nuralquran://radio"),
        NQShortcut(icon: "text.book.closed.fill", key: "adhkar", fallback: "الأذكار", url: "nuralquran://adhkar"),
    ]
}

// MARK: - Sunnah reminder (small: the sunnah of the moment; medium: the rawatib + witr; lock rectangular)

struct NQSunnahWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "NQSunnah", provider: NQProvider()) { e in
            NQSunnahView(entry: e)
        }
        .configurationDisplayName("تذكير بالسنن")
        .description("السنن الرواتب والوتر والضحى وسنن الجمعة")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular])
    }
}

struct NQSunnahView: View {
    let entry: NQEntry
    @Environment(\.widgetFamily) var family

    /// Friday before Maghrib: Al-Kahf, and the hour of response in its last hour
    func friday(_ s: NQSnapshot) -> (title: String, sub: String, url: String)? {
        guard let d = NQCalc.day(s, entry.date), d.friday, let maghrib = d.time("maghrib"), entry.date < maghrib else { return nil }
        if let asr = d.time("asr"), entry.date >= asr { return (s.t("ijaba"), s.t("ijabaSub"), "nuralquran://adhkar") }
        let n = (s.kahf?.day == NQCalc.localKey(entry.date)) ? (s.kahf?.n ?? 0) : 0
        if n >= 110 { return (s.t("friday"), s.t("salawat"), "nuralquran://adhkar") }
        let sub = n > 0 ? s.t("kahfRead", ["n": s.num(n), "m": s.num(110)]) : s.t("fridaySunan")
        return (s.t("kahf"), sub, "nuralquran://reader?surah=18&ayah=\(max(1, n))")
    }

    var body: some View {
        let s = entry.snap
        Group {
            if let s = s {
                switch family {
                case .systemMedium: medium(s)
                case .accessoryRectangular: rectangular(s)
                default: small(s)
                }
            } else { NQSetupView(snap: s) }
        }
        .modifier(NQFamilyFrame(snap: s, url: s.flatMap { friday($0)?.url } ?? "nuralquran://prayer-times#tracker"))
    }

    func small(_ s: NQSnapshot) -> some View {
        let fr = friday(s)
        let now = NQCalc.sunnahNow(s, entry.state, entry.date)
        return VStack(alignment: .leading, spacing: 4) {
            NQHeader(icon: fr != nil ? "sun.haze.fill" : "leaf.fill", text: fr != nil ? s.t("friday") : s.t("sunnahNow"))
            Spacer(minLength: 0)
            if let fr = fr {
                Text(fr.title).font(.system(size: 18, weight: .bold)).lineLimit(2).minimumScaleFactor(0.7)
                Text(fr.sub).font(.system(size: 12)).foregroundStyle(NQTheme.muted).lineLimit(3).minimumScaleFactor(0.8)
            } else if let n = now {
                Text(n.title).font(.system(size: 18, weight: .bold)).lineLimit(2).minimumScaleFactor(0.7)
                if !n.sub.isEmpty { Text(n.sub).font(.system(size: 12)).foregroundStyle(NQTheme.muted) }
                Spacer(minLength: 0)
                if let key = n.key {
                    Button(intent: NQToggleSunnahIntent(sunnah: key)) {
                        Text(s.t("prayed"))
                            .font(.system(size: 13, weight: .semibold))
                            .frame(maxWidth: .infinity).padding(.vertical, 6)
                            .background(Capsule().fill(NQTheme.gold.opacity(0.2)))
                            .foregroundStyle(NQTheme.gold)
                    }
                    .buttonStyle(.plain)
                }
            }
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    func medium(_ s: NQSnapshot) -> some View {
        let day = NQCalc.done(entry.state, NQCalc.worshipKey(s, entry.date))
        let rakat = NQCalc.rakatDone(day)
        let fr = friday(s)
        let cols = [GridItem(.flexible(), spacing: 6), GridItem(.flexible(), spacing: 6), GridItem(.flexible(), spacing: 6)]
        return VStack(alignment: .leading, spacing: 6) {
            HStack {
                NQHeader(icon: "leaf.fill", text: s.t("rawatib"))
                Spacer()
                Text(s.t("rakatOf", ["n": s.num(rakat)])).font(.system(size: 11, weight: .semibold)).foregroundStyle(NQTheme.muted)
            }
            LazyVGrid(columns: cols, spacing: 6) {
                ForEach(NQ.rawatib, id: \.key) { r in
                    let on = day.sunnah[r.key] != nil
                    Button(intent: NQToggleSunnahIntent(sunnah: r.key)) {
                        HStack(spacing: 4) {
                            Image(systemName: on ? "checkmark.circle.fill" : "circle")
                                .font(.system(size: 12))
                            VStack(alignment: .leading, spacing: 0) {
                                Text(s.t("slot_\(r.key)")).font(.system(size: 11, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.7)
                                Text(s.t("r_\(r.rakat)")).font(.system(size: 9)).lineLimit(1).minimumScaleFactor(0.7).opacity(0.75)
                            }
                            Spacer(minLength: 0)
                        }
                        .padding(.horizontal, 6).padding(.vertical, 5)
                        .frame(maxWidth: .infinity)
                        .background(RoundedRectangle(cornerRadius: 9).fill(on ? NQTheme.emerald.opacity(0.22) : NQTheme.raise))
                        .foregroundStyle(on ? NQTheme.emerald : NQTheme.text)
                    }
                    .buttonStyle(.plain)
                }
            }
            Spacer(minLength: 0)
            if let fr = fr {
                Text(verbatim: "\(fr.title) · \(fr.sub)").font(.system(size: 10, weight: .medium)).foregroundStyle(NQTheme.gold).lineLimit(1).minimumScaleFactor(0.7)
            } else {
                Text(s.t("hadith")).font(.system(size: 9)).foregroundStyle(NQTheme.muted).lineLimit(2).minimumScaleFactor(0.7)
            }
        }
    }

    func rectangular(_ s: NQSnapshot) -> some View {
        let fr = friday(s)
        let now = NQCalc.sunnahNow(s, entry.state, entry.date)
        return VStack(alignment: .leading, spacing: 1) {
            Text(fr != nil ? s.t("friday") : s.t("sunnahNow")).font(.system(size: 12, weight: .semibold)).widgetAccentable()
            Text(fr?.title ?? now?.title ?? "").font(.system(size: 15, weight: .bold)).lineLimit(1).minimumScaleFactor(0.7)
            Text(fr?.sub ?? now?.sub ?? "").font(.system(size: 12)).lineLimit(1).minimumScaleFactor(0.7)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// MARK: - My prayers today (medium, interactive; lock circular 2/5)

struct NQTrackerWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "NQTracker", provider: NQProvider()) { e in
            NQTrackerView(entry: e)
        }
        .configurationDisplayName("صلواتي اليوم")
        .description("سجّل صلواتك الخمس")
        .supportedFamilies([.systemMedium, .accessoryCircular])
    }
}

struct NQTrackerView: View {
    let entry: NQEntry
    @Environment(\.widgetFamily) var family

    var body: some View {
        let s = entry.snap
        Group {
            if let s = s {
                let day = NQCalc.done(entry.state, NQCalc.worshipKey(s, entry.date))
                let n = NQ.salah.filter { day.salah[$0] != nil }.count
                if family == .accessoryCircular {
                    Gauge(value: Double(n), in: 0...5) {
                        Image(systemName: "checkmark")
                    } currentValueLabel: {
                        Text(verbatim: "\(s.num(n))/\(s.num(5))")
                    }
                    .gaugeStyle(.accessoryCircularCapacity)
                    .widgetAccentable()
                } else {
                    medium(s, day, n)
                }
            } else { NQSetupView(snap: s) }
        }
        .modifier(NQFamilyFrame(snap: s, url: "nuralquran://prayer-times#tracker"))
    }

    func medium(_ s: NQSnapshot, _ day: NQTrackerDay, _ n: Int) -> some View {
        let streak = NQCalc.streak(s, entry.state, entry.date)
        let today = NQCalc.day(s, entry.date)
        return VStack(alignment: .leading, spacing: 8) {
            HStack {
                NQHeader(icon: "checkmark.seal.fill", text: s.t("myPrayers"))
                Spacer()
                Text(s.t("ofFive", ["n": s.num(n)])).font(.system(size: 12, weight: .semibold)).foregroundStyle(NQTheme.gold)
            }
            HStack(spacing: 6) {
                ForEach(NQ.salah, id: \.self) { k in
                    let on = day.salah[k] != nil
                    let due = today?.time(k).map { $0 <= entry.date } ?? true
                    Button(intent: NQToggleSalahIntent(prayer: k)) {
                        VStack(spacing: 4) {
                            ZStack {
                                Circle().fill(on ? NQTheme.emerald : NQTheme.raise)
                                Circle().stroke(on ? NQTheme.emerald : NQTheme.line, lineWidth: 1.5)
                                if on { Image(systemName: "checkmark").font(.system(size: 15, weight: .bold)).foregroundStyle(.white) }
                            }
                            .frame(width: 34, height: 34)
                            Text(s.t("p_\(k)")).font(.system(size: 11, weight: .medium)).lineLimit(1).minimumScaleFactor(0.7)
                        }
                        .frame(maxWidth: .infinity)
                        .opacity(due || on ? 1 : 0.55)
                    }
                    .buttonStyle(.plain)
                }
            }
            Spacer(minLength: 0)
            Text(streak > 0 ? s.t("streak", ["d": s.daysPhrase(streak)]) : s.t("tapHint"))
                .font(.system(size: 11)).foregroundStyle(NQTheme.muted).lineLimit(1)
        }
    }
}

// MARK: - Memorization review (small)

struct NQHifzWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "NQHifz", provider: NQProvider()) { e in
            let s = e.snap
            Group {
                if let s = s {
                    let h = s.hifz
                    let doneToday = h.map { $0.doneDay == NQCalc.localKey(e.date) } ?? false
                    VStack(alignment: .leading, spacing: 4) {
                        NQHeader(icon: "brain.head.profile", text: s.t("hifz"))
                        Spacer(minLength: 0)
                        Text(h?.title ?? s.t("hifzNone")).font(.system(size: 19, weight: .bold)).lineLimit(2).minimumScaleFactor(0.7)
                        if let h = h { Text(h.range).font(.system(size: 12)).foregroundStyle(NQTheme.muted) }
                        Spacer(minLength: 0)
                        Text(doneToday ? s.t("hifzDone") : s.t("hifzStart"))
                            .font(.system(size: 12, weight: .semibold))
                            .padding(.horizontal, 10).padding(.vertical, 5)
                            .background(Capsule().fill((doneToday ? NQTheme.emerald : NQTheme.gold).opacity(0.18)))
                            .foregroundStyle(doneToday ? NQTheme.emerald : NQTheme.gold)
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
                } else { NQSetupView(snap: s) }
            }
            .modifier(NQFamilyFrame(snap: s, url: "nuralquran://hifz"))
        }
        .configurationDisplayName("مراجعة الحفظ")
        .description("وردك اليومي للمراجعة")
        .supportedFamilies([.systemSmall])
    }
}

// MARK: - Radio (small: the last station; play / stop through the app)

struct NQRadioWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "NQRadio", provider: NQProvider()) { e in
            NQRadioView(entry: e)
        }
        .configurationDisplayName("الإذاعة")
        .description("آخر محطة استمعت لها")
        .supportedFamilies([.systemSmall])
    }
}

/// ▶ plays the last station right from the widget (NQRadioPlayer, no need to open the app);
/// ■ stops it. While the app's own radio page plays, ■ opens the app to stop it there.
struct NQRadioView: View {
    let entry: NQEntry

    var body: some View {
        let s = entry.snap
        let r = s?.radio
        let has = !(r?.id ?? "").isEmpty
        let native = NQRadioShared.read()
        let nativeOn = (native?.playing ?? false) || (native?.connecting ?? false)
        let connecting = !(native?.playing ?? false) && (native?.connecting ?? false)
        let appOn = !nativeOn && (r?.playing ?? false)
        let playing = nativeOn || appOn
        let canNative = has && !(r?.url ?? "").isEmpty
        let url = !has ? "nuralquran://radio" : appOn ? "nuralquran://radio?stop=1" : canNative ? "nuralquran://radio" : "nuralquran://radio?play=\(r?.id ?? "")"
        return Group {
            if let s = s {
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        NQHeader(icon: "dot.radiowaves.left.and.right", text: s.t("radio"))
                        Spacer(minLength: 0)
                        if playing && !connecting {
                            Text(s.t("live")).font(.system(size: 10, weight: .bold))
                                .padding(.horizontal, 6).padding(.vertical, 2)
                                .background(Capsule().fill(Color.red.opacity(0.85))).foregroundStyle(.white)
                        }
                    }
                    Spacer(minLength: 0)
                    Text(connecting ? s.t("connecting") : playing ? s.t("playing") : has ? s.t("lastStation") : s.t("chooseStation"))
                        .font(.system(size: 11)).foregroundStyle(NQTheme.muted)
                    Text(r?.name.nonEmpty ?? s.t("radio")).font(.system(size: 17, weight: .bold)).lineLimit(2).minimumScaleFactor(0.7)
                    Spacer(minLength: 0)
                    if canNative && !appOn {
                        Button(intent: NQRadioToggleIntent()) { pill(s, playing: playing) }
                            .buttonStyle(.plain)
                    } else {
                        pill(s, playing: playing)
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            } else { NQSetupView(snap: s) }
        }
        .modifier(NQFamilyFrame(snap: s, url: url))
    }

    func pill(_ s: NQSnapshot, playing: Bool) -> some View {
        HStack(spacing: 6) {
            Image(systemName: playing ? "stop.fill" : "play.fill")
            Text(playing ? s.t("stop") : s.t("play"))
        }
        .font(.system(size: 13, weight: .semibold))
        .padding(.horizontal, 12).padding(.vertical, 6)
        .background(Capsule().fill(NQTheme.gold.opacity(0.2)))
        .foregroundStyle(NQTheme.gold)
    }
}

// MARK: - Qiyam / Duha (small)

struct NQQiyamWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "NQQiyam", provider: NQProvider()) { e in
            NQQiyamView(entry: e)
        }
        .configurationDisplayName("قيام الليل والضحى")
        .description("الثلث الأخير من الليل ووقت الضحى")
        .supportedFamilies([.systemSmall])
    }
}

struct NQQiyamView: View {
    let entry: NQEntry

    var body: some View {
        let s = entry.snap
        Group {
            if let s = s, let d = NQCalc.day(s, entry.date) {
                content(s, d)
            } else { NQSetupView(snap: s) }
        }
        .modifier(NQFamilyFrame(snap: s, url: "nuralquran://adhkar"))
    }

    @ViewBuilder
    func content(_ s: NQSnapshot, _ d: NQDay) -> some View {
        let now = entry.date
        let fajr = d.time("fajr") ?? d.startDate
        let dhuhr = d.time("dhuhr") ?? fajr
        if now >= fajr && now < dhuhr, let du = d.duha {
            // the forenoon: Duha
            VStack(alignment: .leading, spacing: 4) {
                NQHeader(icon: "sun.max.fill", text: s.t("s_duha"))
                Spacer(minLength: 0)
                Text(s.t("duhaFrom", ["t": du.l])).font(.system(size: 17, weight: .bold)).minimumScaleFactor(0.7)
                if now < du.date {
                    Text(timerInterval: nqRange(now, du.date), countsDown: true)
                        .font(.system(size: 15, weight: .semibold).monospacedDigit()).foregroundStyle(NQTheme.gold)
                } else if let dh = d.times["dhuhr"] {
                    Text(verbatim: "\(s.t("p_dhuhr")) \(dh.l)").font(.system(size: 12)).foregroundStyle(NQTheme.muted)
                }
                Spacer(minLength: 0)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        } else {
            // the night: before Fajr it is last night's (from yesterday's Maghrib), else tonight's
            let lt: NQTime? = now < fajr ? prevLastThird(s, d) : d.lastThird
            let end = now < fajr ? d.times["fajr"] : d.fajrNext
            VStack(alignment: .leading, spacing: 4) {
                NQHeader(icon: "moon.stars.fill", text: s.t("qiyam"))
                Spacer(minLength: 0)
                Text(s.t("lastThird")).font(.system(size: 12)).foregroundStyle(NQTheme.muted)
                Text(lt?.l ?? "—").font(.system(size: 24, weight: .bold).monospacedDigit()).foregroundStyle(NQTheme.gold)
                if let lt = lt, now < lt.date {
                    Text(timerInterval: nqRange(now, lt.date), countsDown: true)
                        .font(.system(size: 13, weight: .medium).monospacedDigit())
                } else if let end = end {
                    Text(verbatim: "\(s.t("p_fajr")) \(end.l)").font(.system(size: 12)).foregroundStyle(NQTheme.muted)
                }
                Spacer(minLength: 0)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        }
    }

    func prevLastThird(_ s: NQSnapshot, _ d: NQDay) -> NQTime? {
        guard let i = s.days.firstIndex(of: d), i > 0 else { return nil }
        return s.days[i - 1].lastThird
    }
}
