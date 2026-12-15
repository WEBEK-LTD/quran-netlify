// Shared by the app (NQWidgetsPlugin) and the widget extension (NQWidgets).
// The app writes one snapshot (src/native/widgets.js → buildSnapshot) with everything ready to
// draw for the next 31 days, every label already in the visitor's language; the widgets only pick
// what fits "now". After those days (the app not opened for a month) and for a widget set to
// another city, the days are worked out here (NQAstro: the same formulas as src/praytimes.js,
// the Hijri date from the system's Umm al-Qura calendar). The interactive widgets (tasbih +1,
// prayer / sunnah ticks) write a small state that the app merges back (the newer change wins).
import Foundation
#if canImport(ActivityKit)
import ActivityKit
#endif

enum NQ {
    static let group = "group.net.nuralquran.app"
    static let snapshotKey = "nq_snapshot"
    static let stateKey = "nq_state"
    static let keepDays = 120
    static var defaults: UserDefaults { UserDefaults(suiteName: group) ?? .standard }

    static let salah = ["fajr", "dhuhr", "asr", "maghrib", "isha"]
    /// the twelve rawatib + witr (the medium sunnah widget's grid)
    static let rawatib: [NQRakat] = [
        NQRakat(key: "fajr_before", rakat: 2), NQRakat(key: "dhuhr_before", rakat: 4), NQRakat(key: "dhuhr_after", rakat: 2),
        NQRakat(key: "maghrib_after", rakat: 2), NQRakat(key: "isha_after", rakat: 2), NQRakat(key: "witr", rakat: 1),
    ]
}

struct NQRakat: Hashable {
    let key: String
    let rakat: Int
}

// MARK: - Snapshot (written by the app)

struct NQTime: Codable, Hashable {
    let t: Double
    let l: String
    var date: Date { Date(timeIntervalSince1970: t / 1000) }
}

struct NQAyah: Codable, Hashable {
    let text: String
    let ref: String
    let url: String
}

struct NQDay: Codable, Hashable {
    let d: String
    let start: Double
    let end: Double
    let wd: Int
    let hijri: String
    let hDay: String
    let hMonth: String
    let note: String
    let ramadan: String
    let friday: Bool
    let times: [String: NQTime]
    let lastThird: NQTime?
    let fajrNext: NQTime?
    let duha: NQTime?
    let ayah: NQAyah?

    var startDate: Date { Date(timeIntervalSince1970: start / 1000) }
    var endDate: Date { Date(timeIntervalSince1970: end / 1000) }
    func time(_ k: String) -> Date? { times[k]?.date }
}

struct NQKhatma: Codable { let pct: Int; let pctLabel: String; let resume: String; let url: String }
struct NQKahf: Codable { let day: String; let n: Int; let m: Int }
struct NQHifz: Codable { let title: String; let range: String; let doneDay: String }
struct NQTasbihItem: Codable, Hashable { let id: String; let text: String; let target: Int; let count: Int }
struct NQTasbihInfo: Codable {
    let id: String; let text: String; let target: Int; let count: Int
    /// every dhikr (v2); a tasbih widget can be set to any of them
    let list: [NQTasbihItem]?
    func item(_ id: String?) -> NQTasbihItem {
        if let id = id, !id.isEmpty, let hit = list?.first(where: { $0.id == id }) { return hit }
        return NQTasbihItem(id: self.id, text: text, target: target, count: count)
    }
}
struct NQRadio: Codable {
    let id: String; let name: String; let playing: Bool
    let url: String?
    let hls: Bool?
}
struct NQLive: Codable { let enabled: Bool }

/// calculation angles (src/praytimes.js METHODS)
struct NQMethod: Codable, Hashable {
    let fajr: Double; let isha: Double; let ishaMins: Double; let maghrib: Double
    /// Asr shadow factor: 1 (majority), 2 (Hanafi); absent in older snapshots
    var asr: Double?
}
/// the app's prayer city (the days after the snapshot's)
struct NQLoc: Codable, Hashable { let lat: Double; let lon: Double; let tz: String; let m: NQMethod; let adjust: Int }
/// a city a prayer widget can be set to
struct NQCity: Codable, Hashable { let id: String; let name: String; let lat: Double; let lon: Double; let tz: String; let m: NQMethod }

struct NQSnapshot: Codable {
    let v: Int
    let lang: String
    let rtl: Bool
    let digits: String
    var city: String
    var days: [NQDay]
    let loc: NQLoc?
    let ayahs: [NQAyah]?
    let cities: [NQCity]?
    let khatma: NQKhatma?
    let kahf: NQKahf?
    let hifz: NQHifz?
    let tasbih: NQTasbihInfo?
    let radio: NQRadio?
    let live: NQLive?
    let L: [String: String]

    /// a label from the app; `{name}` placeholders filled
    func t(_ key: String, _ vars: [String: String] = [:]) -> String {
        var s = L[key] ?? ""
        for (k, v) in vars { s = s.replacingOccurrences(of: "{\(k)}", with: v) }
        return s
    }

    /// digits as the app shows them (Arabic-Indic / Extended / Latin)
    func num(_ n: Int) -> String { NQFormat.digits(String(n), digits) }

    /// «يوم / يومين / ٣ أيام / ١١ يومًا» — the Arabic forms follow the number
    func daysPhrase(_ n: Int) -> String {
        if n == 1 { return t("days1") }
        if lang == "ar" {
            if n == 2 { return t("days2") }
            if n >= 3 && n <= 10 { return t("daysFew", ["n": num(n)]) }
        }
        return t("daysMany", ["n": num(n)])
    }

    var localeIdentifier: String {
        switch lang {
        case "ar": return "ar_EG@numbers=arab"
        case "ur": return "ur_PK@numbers=arabext"
        case "tr": return "tr_TR"
        case "fr": return "fr_FR"
        case "id": return "id_ID"
        default: return "en_US"
        }
    }
}

enum NQFormat {
    static func digits(_ s: String, _ system: String) -> String {
        let table: [Character]
        switch system {
        case "arab": table = Array("٠١٢٣٤٥٦٧٨٩")
        case "arabext": table = Array("۰۱۲۳۴۵۶۷۸۹")
        default: return s
        }
        return String(s.map { ch in
            if let v = ch.wholeNumberValue, ch.isASCII { return table[v] }
            return ch
        })
    }
}

// MARK: - State (changed by the widgets and by the app)

struct NQTrackerDay: Codable {
    var salah: [String: Int]
    var sunnah: [String: Int]
    var at: Double

    init(salah: [String: Int] = [:], sunnah: [String: Int] = [:], at: Double = 0) {
        self.salah = salah; self.sunnah = sunnah; self.at = at
    }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        salah = (try? c.decodeIfPresent([String: Int].self, forKey: .salah)) ?? [:]
        sunnah = (try? c.decodeIfPresent([String: Int].self, forKey: .sunnah)) ?? [:]
        at = (try? c.decodeIfPresent(Double.self, forKey: .at)) ?? 0
    }
}

struct NQTracker: Codable {
    var days: [String: NQTrackerDay] = [:]
    init(days: [String: NQTrackerDay] = [:]) { self.days = days }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        days = (try? c.decodeIfPresent([String: NQTrackerDay].self, forKey: .days)) ?? [:]
    }
}

struct NQTasbihState: Codable {
    var id: String
    var count: Int
    var at: Double
}

struct NQTasbihCount: Codable {
    var count: Int
    var at: Double
}

struct NQState: Codable {
    var v: Int = 2
    var tracker = NQTracker()
    /// the app's current dhikr (state v1)
    var tasbih: NQTasbihState?
    /// every dhikr's count; per dhikr the newer change wins
    var tasbihs: [String: NQTasbihCount] = [:]

    init() {}
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        v = (try? c.decodeIfPresent(Int.self, forKey: .v)) ?? 1
        tracker = (try? c.decodeIfPresent(NQTracker.self, forKey: .tracker)) ?? NQTracker()
        tasbih = try? c.decodeIfPresent(NQTasbihState.self, forKey: .tasbih)
        tasbihs = (try? c.decodeIfPresent([String: NQTasbihCount].self, forKey: .tasbihs)) ?? [:]
        // a v1 state only knows its one dhikr
        if let tb = tasbih, tasbihs[tb.id] == nil { tasbihs[tb.id] = NQTasbihCount(count: tb.count, at: tb.at) }
    }
}

// MARK: - Store (App Group)

enum NQStore {
    /// the app's snapshot as written (`days` = the 31 days it computed)
    static func rawSnapshot() -> NQSnapshot? {
        guard let s = NQ.defaults.string(forKey: NQ.snapshotKey), let data = s.data(using: .utf8) else { return nil }
        return try? JSONDecoder().decode(NQSnapshot.self, from: data)
    }

    /// the snapshot with its days carried on past the app's 31 (NQAstro) — what the widgets draw
    static func snapshot(now: Date = Date()) -> NQSnapshot? {
        rawSnapshot()?.extended(now)
    }

    static func state() -> NQState {
        guard let s = NQ.defaults.string(forKey: NQ.stateKey), let data = s.data(using: .utf8),
              let st = try? JSONDecoder().decode(NQState.self, from: data) else { return NQState() }
        return st
    }

    @discardableResult
    static func save(_ st: NQState) -> String {
        var st = st
        let keys = st.tracker.days.keys.sorted()
        if keys.count > NQ.keepDays { for k in keys.prefix(keys.count - NQ.keepDays) { st.tracker.days[k] = nil } }
        let json = (try? JSONEncoder().encode(st)).flatMap { String(data: $0, encoding: .utf8) } ?? "{}"
        NQ.defaults.set(json, forKey: NQ.stateKey)
        return json
    }

    /// per day the newer change wins; the tasbih likewise
    static func merge(_ a: NQState, _ b: NQState) -> NQState {
        var out = a
        for (k, d) in b.tracker.days {
            if let mine = out.tracker.days[k], mine.at >= d.at { continue }
            out.tracker.days[k] = d
        }
        if let tb = b.tasbih, tb.at > (out.tasbih?.at ?? -1) { out.tasbih = tb }
        for (id, c) in b.tasbihs {
            if let mine = out.tasbihs[id], mine.at >= c.at { continue }
            out.tasbihs[id] = c
        }
        if let tb = out.tasbih, let c = out.tasbihs[tb.id], c.at > tb.at {
            out.tasbih = NQTasbihState(id: tb.id, count: c.count, at: c.at)
        }
        return out
    }

    /// The app's push: stores the snapshot, merges the state both ways and returns the merged JSON.
    /// `changed` is false when nothing the widgets draw has changed (no reload needed).
    static func syncFromApp(snapshotJSON: String, stateJSON: String) -> (state: String, changed: Bool) {
        var changed = false
        if !snapshotJSON.isEmpty, NQ.defaults.string(forKey: NQ.snapshotKey) != snapshotJSON {
            NQ.defaults.set(snapshotJSON, forKey: NQ.snapshotKey)
            changed = true
        }
        let before = NQ.defaults.string(forKey: NQ.stateKey) ?? ""
        var fromApp = NQState()
        if let data = stateJSON.data(using: .utf8), let st = try? JSONDecoder().decode(NQState.self, from: data) { fromApp = st }
        let merged = merge(state(), fromApp)
        let json = save(merged)
        if json != before { changed = true }
        return (json, changed)
    }

    // MARK: widget actions

    static func toggle(kind: String, item: String, now: Date = Date()) {
        var st = state()
        let key = NQCalc.worshipKey(snapshot(), now)
        var d = st.tracker.days[key] ?? NQTrackerDay()
        if kind == "salah" {
            if d.salah[item] != nil { d.salah[item] = nil } else { d.salah[item] = 1 }
        } else {
            if d.sunnah[item] != nil { d.sunnah[item] = nil } else { d.sunnah[item] = 1 }
        }
        d.at = now.timeIntervalSince1970 * 1000
        st.tracker.days[key] = d
        save(st)
    }

    /// +1 on a dhikr (`id` empty: the app's current one)
    static func tasbihIncrement(id: String = "", now: Date = Date()) {
        guard let info = rawSnapshot()?.tasbih else { return }
        let item = info.item(id)
        var st = state()
        let at = now.timeIntervalSince1970 * 1000
        let n = tasbihCount(info, st, item.id) + 1
        st.tasbihs[item.id] = NQTasbihCount(count: n, at: at)
        if item.id == info.id { st.tasbih = NQTasbihState(id: item.id, count: n, at: at) }
        save(st)
    }

    static func tasbihCount(_ info: NQTasbihInfo?, _ st: NQState, _ id: String = "") -> Int {
        guard let info = info else { return 0 }
        let item = info.item(id)
        if let c = st.tasbihs[item.id] { return c.count }
        if let tb = st.tasbih, tb.id == item.id { return tb.count }
        return item.count
    }
}

// MARK: - Time logic (the same rules as the app)

struct NQPrayerPoint: Hashable {
    let key: String
    let name: String
    let label: String
    let date: Date
}

struct NQSunnahNow {
    let key: String?      // a sunnah that can be ticked (nil: a hint only)
    let title: String
    let sub: String
}

enum NQCalc {
    static let dayFormatter: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    static func previousKey(_ key: String) -> String {
        guard let d = dayFormatter.date(from: key) else { return key }
        return dayFormatter.string(from: d.addingTimeInterval(-86400))
    }

    static func localKey(_ date: Date) -> String {
        let c = Calendar(identifier: .gregorian).dateComponents(in: TimeZone.current, from: date)
        return String(format: "%04d-%02d-%02d", c.year ?? 2000, c.month ?? 1, c.day ?? 1)
    }

    static func day(_ snap: NQSnapshot?, _ now: Date) -> NQDay? {
        guard let snap = snap else { return nil }
        let ms = now.timeIntervalSince1970 * 1000
        return snap.days.first { $0.start <= ms && ms < $0.end }
    }

    static func nextDay(_ snap: NQSnapshot?, after day: NQDay) -> NQDay? {
        guard let snap = snap, let i = snap.days.firstIndex(of: day), i + 1 < snap.days.count else { return nil }
        return snap.days[i + 1]
    }

    /// The worship day runs from Fajr to the next Fajr (src/tracker.js → dayKey).
    static func worshipKey(_ snap: NQSnapshot?, _ now: Date) -> String {
        if let d = day(snap, now), let fajr = d.time("fajr") {
            return now < fajr ? previousKey(d.d) : d.d
        }
        return localKey(now.addingTimeInterval(-3 * 3600))
    }

    static func prayers(_ snap: NQSnapshot, _ day: NQDay, sunrise: Bool = false) -> [NQPrayerPoint] {
        let keys = sunrise ? ["fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"] : NQ.salah
        return keys.compactMap { k in
            guard let t = day.times[k] else { return nil }
            return NQPrayerPoint(key: k, name: snap.t("p_\(k)"), label: t.l, date: t.date)
        }
    }

    /// the next of the five prayers (today, else tomorrow)
    static func next(_ snap: NQSnapshot?, _ now: Date) -> NQPrayerPoint? {
        guard let snap = snap else { return nil }
        for d in snap.days where d.endDate > now {
            if let p = prayers(snap, d).first(where: { $0.date > now }) { return p }
        }
        return nil
    }

    /// the last prayer that has come in (today, else yesterday's isha when the snapshot has it)
    static func previous(_ snap: NQSnapshot?, _ now: Date) -> NQPrayerPoint? {
        guard let snap = snap else { return nil }
        var best: NQPrayerPoint?
        for d in snap.days where d.startDate <= now {
            if let p = prayers(snap, d).last(where: { $0.date <= now }) { best = p }
        }
        return best
    }

    /// a prayer whose time came in during the last 10 minutes («حان الآن»)
    static func justIn(_ snap: NQSnapshot?, _ now: Date) -> NQPrayerPoint? {
        guard let p = previous(snap, now), now.timeIntervalSince(p.date) < 600 else { return nil }
        return p
    }

    static func done(_ st: NQState, _ key: String) -> NQTrackerDay {
        st.tracker.days[key] ?? NQTrackerDay()
    }

    static func streak(_ snap: NQSnapshot?, _ st: NQState, _ now: Date) -> Int {
        func full(_ k: String) -> Bool {
            guard let d = st.tracker.days[k] else { return false }
            return NQ.salah.allSatisfy { d.salah[$0] != nil }
        }
        var k = worshipKey(snap, now)
        if !full(k) { k = previousKey(k) }
        var n = 0
        while full(k) && n < 10000 { n += 1; k = previousKey(k) }
        return n
    }

    static func rakatDone(_ d: NQTrackerDay) -> Int {
        NQ.rawatib.filter { $0.key != "witr" && d.sunnah[$0.key] != nil }.reduce(0) { $0 + $1.rakat }
    }

    /// The sunnah of this moment (src/native/widgets.js has the same rules in its docs).
    static func sunnahNow(_ snap: NQSnapshot, _ st: NQState, _ now: Date) -> NQSunnahNow? {
        guard let d = day(snap, now), let fajr = d.time("fajr") else { return nil }
        let done = self.done(st, worshipKey(snap, now)).sunnah
        func item(_ k: String, _ rakat: Int) -> NQSunnahNow {
            NQSunnahNow(key: k, title: snap.t("s_\(k)"), sub: snap.t("r_\(rakat)"))
        }
        func hint(_ text: String) -> NQSunnahNow { NQSunnahNow(key: nil, title: text, sub: "") }
        func night() -> NQSunnahNow {
            if done["isha_after"] == nil { return item("isha_after", 2) }
            if done["witr"] == nil { return item("witr", 1) }
            return hint(snap.t("mulk"))
        }
        let sunrise = d.time("sunrise") ?? fajr.addingTimeInterval(90 * 60)
        let duha = d.duha?.date ?? sunrise.addingTimeInterval(15 * 60)
        guard let dhuhr = d.time("dhuhr"), let asr = d.time("asr"), let maghrib = d.time("maghrib"), let isha = d.time("isha") else { return nil }
        if now < fajr { return night() }
        if now < sunrise { return done["fajr_before"] == nil ? item("fajr_before", 2) : hint(snap.t("duhaHint")) }
        if now < duha { return hint(snap.t("duhaHint")) }
        if now < dhuhr { return done["duha"] == nil ? item("duha", 2) : hint(snap.t("s_dhuhr_before")) }
        if now < asr {
            if done["dhuhr_before"] == nil { return item("dhuhr_before", 4) }
            if done["dhuhr_after"] == nil { return item("dhuhr_after", 2) }
            return hint(snap.t("maghribHint"))
        }
        if now < maghrib { return hint(d.note.isEmpty ? snap.t("maghribHint") : d.note) }
        if now < isha { return done["maghrib_after"] == nil ? item("maghrib_after", 2) : hint(snap.t("s_isha_after")) }
        return night()
    }

    /// morning (Fajr → Asr), evening (Asr → Isha), sleep (Isha → Fajr)
    static func adhkarSlot(_ snap: NQSnapshot?, _ now: Date) -> String {
        if let d = day(snap, now), let fajr = d.time("fajr"), let asr = d.time("asr"), let isha = d.time("isha") {
            if now < fajr || now >= isha { return "sleep" }
            return now < asr ? "morning" : "evening"
        }
        let h = Calendar.current.component(.hour, from: now)
        if h >= 4 && h < 15 { return "morning" }
        return h < 20 ? "evening" : "sleep"
    }

    /// The moments a widget's look changes, for the timeline.
    static func boundaries(_ snap: NQSnapshot, from now: Date, hours: Double) -> [Date] {
        let until = now.addingTimeInterval(hours * 3600)
        var out = Set<Date>()
        for d in snap.days where d.endDate > now && d.startDate < until {
            out.insert(d.startDate); out.insert(d.endDate)
            for t in d.times.values { out.insert(t.date); out.insert(t.date.addingTimeInterval(600)) }
            for t in [d.duha, d.lastThird] { if let t = t { out.insert(t.date) } }
        }
        return out.filter { $0 > now && $0 <= until }.sorted()
    }
}

// MARK: - Live Activity (the countdown before the adhan)

#if canImport(ActivityKit)
@available(iOS 16.1, *)
struct NQPrayerAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        var key: String
        var name: String
        var label: String
        var time: Double        // ms
        var title: String       // «الأذان القادم»
        var nowText: String     // «حان الآن»
        var city: String
    }
    var lang: String
    var rtl: Bool
}
#endif
