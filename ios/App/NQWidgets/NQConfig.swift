import AppIntents
import WidgetKit

// Widget settings (long-press a widget → Edit Widget, iOS 17+):
//   • prayer widgets: the city — the app's city (default) or one of snapshot.cities;
//   • tasbih widget: the dhikr — the tasbih's current one (default) or any of snapshot.tasbih.list.
// The choices come from the snapshot, already in the visitor's language.

// MARK: - City

struct NQCityEntity: AppEntity {
    /// "app", or the city itself ("lat|lon|tz|fajr|isha|ishaMins|maghrib|asr|name"): the widget keeps
    /// working even when the app's list changes
    let id: String
    let name: String

    static let typeDisplayRepresentation: TypeDisplayRepresentation = "المدينة"
    static let defaultQuery = NQCityQuery()
    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }

    static func app(_ snap: NQSnapshot?) -> NQCityEntity {
        NQCityEntity(id: "app", name: snap?.t("myCity").nonEmpty ?? "مدينتي في التطبيق")
    }

    init(id: String, name: String) { self.id = id; self.name = name }

    init(_ c: NQCity) {
        let f = { (v: Double) in String(v) }
        id = [f(c.lat), f(c.lon), c.tz, f(c.m.fajr), f(c.m.isha), f(c.m.ishaMins), f(c.m.maghrib), f(c.m.asr ?? 1), c.name].joined(separator: "|")
        name = c.name
    }

    /// nil: the app's city
    var city: NQCity? {
        let p = id.split(separator: "|", maxSplits: 8, omittingEmptySubsequences: false).map(String.init)
        guard p.count == 9, let asr = Double(p[7]), let lat = Double(p[0]), let lon = Double(p[1]), let fa = Double(p[3]), let is_ = Double(p[4]),
              let im = Double(p[5]), let mg = Double(p[6]), !p[2].isEmpty else { return nil }
        return NQCity(id: id, name: p[8], lat: lat, lon: lon, tz: p[2], m: NQMethod(fajr: fa, isha: is_, ishaMins: im, maghrib: mg, asr: asr))
    }
}

struct NQCityQuery: EntityStringQuery {
    func all() -> [NQCityEntity] {
        let snap = NQStore.rawSnapshot()
        return [NQCityEntity.app(snap)] + (snap?.cities ?? []).map(NQCityEntity.init)
    }
    func entities(for identifiers: [NQCityEntity.ID]) async throws -> [NQCityEntity] {
        let snap = NQStore.rawSnapshot()
        return identifiers.compactMap { id in
            if id == "app" { return NQCityEntity.app(snap) }
            let e = NQCityEntity(id: id, name: "")
            guard let c = e.city else { return nil }
            return NQCityEntity(id: id, name: c.name)
        }
    }
    func entities(matching string: String) async throws -> [NQCityEntity] {
        let q = string.trimmingCharacters(in: .whitespaces)
        if q.isEmpty { return all() }
        return all().filter { $0.name.localizedCaseInsensitiveContains(q) }
    }
    func suggestedEntities() async throws -> [NQCityEntity] { all() }
    func defaultResult() async -> NQCityEntity? { NQCityEntity.app(NQStore.rawSnapshot()) }
}

struct NQPrayerConfig: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "مواقيت الصلاة"
    static let description = IntentDescription("اختر المدينة")

    @Parameter(title: "المدينة")
    var city: NQCityEntity?

    init() {}
}

// MARK: - Dhikr

struct NQDhikrEntity: AppEntity {
    /// "" = the tasbih's current dhikr, else a preset id (src/tasbihPresets.js)
    let id: String
    let name: String

    static let typeDisplayRepresentation: TypeDisplayRepresentation = "الذكر"
    static let defaultQuery = NQDhikrQuery()
    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }

    static func current(_ snap: NQSnapshot?) -> NQDhikrEntity {
        NQDhikrEntity(id: "current", name: snap?.t("currentDhikr").nonEmpty ?? "ذكر المسبحة الحالي")
    }
}

struct NQDhikrQuery: EntityQuery {
    func all() -> [NQDhikrEntity] {
        let snap = NQStore.rawSnapshot()
        return [NQDhikrEntity.current(snap)] + (snap?.tasbih?.list ?? []).map { NQDhikrEntity(id: $0.id, name: $0.text) }
    }
    func entities(for identifiers: [NQDhikrEntity.ID]) async throws -> [NQDhikrEntity] {
        let list = all()
        return identifiers.map { id in list.first { $0.id == id } ?? NQDhikrEntity(id: id, name: id) }
    }
    func suggestedEntities() async throws -> [NQDhikrEntity] { all() }
    func defaultResult() async -> NQDhikrEntity? { NQDhikrEntity.current(NQStore.rawSnapshot()) }
}

struct NQTasbihConfig: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "المسبحة"
    static let description = IntentDescription("اختر الذكر")

    @Parameter(title: "الذكر")
    var dhikr: NQDhikrEntity?

    init() {}
}

// MARK: - Timelines with a setting

/// The prayer widgets' timeline: the app's snapshot, or the same snapshot for the chosen city.
struct NQPrayerProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> NQEntry {
        NQEntry(date: Date(), snap: NQStore.snapshot(), state: NQState())
    }

    private func snap(_ config: NQPrayerConfig, _ now: Date) -> NQSnapshot? {
        guard let base = NQStore.rawSnapshot() else { return nil }
        if let c = config.city?.city { return base.forCity(c, now) }
        return base.extended(now)
    }

    func snapshot(for configuration: NQPrayerConfig, in context: Context) async -> NQEntry {
        let now = Date()
        return NQEntry(date: now, snap: snap(configuration, now), state: NQStore.state())
    }

    func timeline(for configuration: NQPrayerConfig, in context: Context) async -> Timeline<NQEntry> {
        let now = Date()
        let s = snap(configuration, now)
        return NQProvider.timeline(now: now, snap: s, state: NQStore.state())
    }
}

/// The tasbih widget's timeline: which dhikr it counts.
struct NQTasbihProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> NQEntry {
        NQEntry(date: Date(), snap: NQStore.snapshot(), state: NQState())
    }

    private func dhikr(_ c: NQTasbihConfig) -> String {
        guard let id = c.dhikr?.id, id != "current" else { return "" }
        return id
    }

    func snapshot(for configuration: NQTasbihConfig, in context: Context) async -> NQEntry {
        NQEntry(date: Date(), snap: NQStore.snapshot(), state: NQStore.state(), dhikr: dhikr(configuration))
    }

    func timeline(for configuration: NQTasbihConfig, in context: Context) async -> Timeline<NQEntry> {
        let e = NQEntry(date: Date(), snap: NQStore.snapshot(), state: NQStore.state(), dhikr: dhikr(configuration))
        return Timeline(entries: [e], policy: .after(Date().addingTimeInterval(6 * 3600)))
    }
}
