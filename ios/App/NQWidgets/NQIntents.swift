import AppIntents
import WidgetKit

// The interactive widgets' buttons (iOS 17+). They change the state in the App Group; the app
// merges it when it opens (src/native/widgets.js → adoptState).

struct NQTasbihIntent: AppIntent {
    static let title: LocalizedStringResource = "تسبيحة"
    static let isDiscoverable = false

    /// "" = the tasbih's current dhikr
    @Parameter(title: "الذكر")
    var dhikr: String

    init() { dhikr = "" }
    init(dhikr: String) { self.dhikr = dhikr }

    func perform() async throws -> some IntentResult {
        NQStore.tasbihIncrement(id: dhikr)
        return .result()
    }
}

struct NQToggleSalahIntent: AppIntent {
    static let title: LocalizedStringResource = "صلّيتها"
    static let isDiscoverable = false

    @Parameter(title: "الصلاة")
    var prayer: String

    init() { prayer = "" }
    init(prayer: String) { self.prayer = prayer }

    func perform() async throws -> some IntentResult {
        if NQ.salah.contains(prayer) { NQStore.toggle(kind: "salah", item: prayer) }
        WidgetCenter.shared.reloadAllTimelines()
        return .result()
    }
}

struct NQToggleSunnahIntent: AppIntent {
    static let title: LocalizedStringResource = "صلّيت السنة"
    static let isDiscoverable = false

    @Parameter(title: "السنة")
    var sunnah: String

    init() { sunnah = "" }
    init(sunnah: String) { self.sunnah = sunnah }

    func perform() async throws -> some IntentResult {
        if !sunnah.isEmpty { NQStore.toggle(kind: "sunnah", item: sunnah) }
        WidgetCenter.shared.reloadAllTimelines()
        return .result()
    }
}
