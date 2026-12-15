// The days the widgets work out by themselves (compiled in the app and the widget extension):
// after the app's 31 days (the app not opened for a month), and for a prayer widget set to
// another city. Prayer times: src/praytimes.js ported line by line (checked against
// scripts/fixtures/widget-calc.json). Hijri: the system's Umm al-Qura calendar (the app's own
// table matches it) with the visitor's adjustment. The verse: snapshot.ayahs by day of the year.
import Foundation

enum NQAstro {
    // MARK: src/praytimes.js

    private static func dtr(_ d: Double) -> Double { d * .pi / 180 }
    private static func rtd(_ r: Double) -> Double { r * 180 / .pi }
    private static func dsin(_ d: Double) -> Double { Foundation.sin(dtr(d)) }
    private static func dcos(_ d: Double) -> Double { Foundation.cos(dtr(d)) }
    private static func dtan(_ d: Double) -> Double { Foundation.tan(dtr(d)) }
    private static func arcsin(_ x: Double) -> Double { rtd(Foundation.asin(x)) }
    private static func arccos(_ x: Double) -> Double { rtd(Foundation.acos(x)) }
    private static func arccot(_ x: Double) -> Double { rtd(Foundation.atan(1 / x)) }
    private static func fix(_ a: Double, _ b: Double) -> Double {
        let r = a - b * Foundation.floor(a / b)
        return r < 0 ? r + b : r
    }
    private static func fixAngle(_ a: Double) -> Double { fix(a, 360) }
    private static func fixHour(_ a: Double) -> Double { fix(a, 24) }

    private static func julianDate(_ year: Int, _ month: Int, _ day: Int) -> Double {
        var y = Double(year), m = Double(month)
        if month <= 2 { y -= 1; m += 12 }
        let a = Foundation.floor(y / 100)
        let b = 2 - a + Foundation.floor(a / 4)
        return Foundation.floor(365.25 * (y + 4716)) + Foundation.floor(30.6001 * (m + 1)) + Double(day) + b - 1524.5
    }

    private static func sunPosition(_ jd: Double) -> (decl: Double, eqt: Double) {
        let d = jd - 2451545
        let g = fixAngle(357.529 + 0.98560028 * d)
        let q = fixAngle(280.459 + 0.98564736 * d)
        let l = fixAngle(q + 1.915 * dsin(g) + 0.02 * dsin(2 * g))
        let e = 23.439 - 0.00000036 * d
        let ra = rtd(Foundation.atan2(dcos(e) * dsin(l), dcos(l))) / 15
        let eqt = q / 15 - fix(ra, 24)
        let decl = arcsin(dsin(e) * dsin(l))
        return (decl, eqt)
    }

    private static func midDay(_ t: Double, _ jd: Double) -> Double {
        fixHour(12 - sunPosition(jd + t / 24).eqt)
    }

    private static func sunAngleTime(_ jd: Double, _ lat: Double, _ angle: Double, _ time: Double, ccw: Bool) -> Double {
        let decl = sunPosition(jd + time / 24).decl
        let noon = midDay(time, jd)
        let cosVal = (-dsin(angle) - dsin(decl) * dsin(lat)) / (dcos(decl) * dcos(lat))
        if abs(cosVal) > 1 || cosVal.isNaN { return .nan }
        let t = arccos(cosVal) / 15
        return noon + (ccw ? -t : t)
    }

    private static func asrTime(_ jd: Double, _ lat: Double, _ factor: Double, _ time: Double) -> Double {
        let decl = sunPosition(jd + time / 24).decl
        let angle = -arccot(factor + dtan(abs(lat - decl)))
        return sunAngleTime(jd, lat, angle, time, ccw: false)
    }

    /// "HH:MM" (minutes of the day) for Fajr … Isha on a civil day in `tz`, nil when the sun never
    /// reaches the angle (far north in summer) — exactly calcPrayerTimes().
    static func times(y: Int, m: Int, d: Int, lat: Double, lon: Double, tz: String, method: NQMethod) -> [String: Int] {
        // the zone's UTC offset at the device's local noon of that day (as tzOffsetHours)
        var local = Calendar(identifier: .gregorian)
        local.timeZone = TimeZone.current
        let noon = local.date(from: DateComponents(year: y, month: m, day: d, hour: 12)) ?? Date()
        let zone = TimeZone(identifier: tz)
        let offset: Double
        if let z = zone {
            offset = Double(z.secondsFromGMT(for: noon)) / 3600
        } else {
            let midnight = local.date(from: DateComponents(year: y, month: m, day: d)) ?? Date()
            offset = Double(TimeZone.current.secondsFromGMT(for: midnight)) / 3600
        }
        let jd = julianDate(y, m, d) - lon / (15 * 24)

        var fajr = 5.0, sunrise = 6.0, dhuhr = 12.0, asr = 13.0, sunset = 18.0, maghrib = 18.0, isha = 18.0
        for _ in 0..<4 {
            fajr = sunAngleTime(jd, lat, method.fajr, fajr, ccw: true)
            sunrise = sunAngleTime(jd, lat, 0.833, sunrise, ccw: true)
            dhuhr = midDay(dhuhr, jd)
            asr = asrTime(jd, lat, method.asr ?? 1, asr)
            sunset = sunAngleTime(jd, lat, 0.833, sunset, ccw: false)
            maghrib = method.maghrib > 0 ? sunAngleTime(jd, lat, method.maghrib, maghrib, ccw: false) : sunset
            isha = method.ishaMins > 0 ? maghrib + method.ishaMins / 60 : sunAngleTime(jd, lat, method.isha, isha, ccw: false)
        }
        func minutes(_ t: Double) -> Int? {
            if t.isNaN { return nil }
            let v = fixHour(t + offset - lon / 15) * 60
            return Int(v.rounded(.toNearestOrAwayFromZero)) % 1440
        }
        var out: [String: Int] = [:]
        for (k, t) in [("fajr", fajr), ("sunrise", sunrise), ("dhuhr", dhuhr), ("asr", asr), ("maghrib", maghrib), ("isha", isha)] {
            if let v = minutes(t) { out[k] = v }
        }
        return out
    }

    // MARK: days

    private static let utc: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "UTC")!
        return c
    }()

    /// the civil day (y, m, d) of an instant in a zone
    static func civil(_ date: Date, _ tz: String) -> (y: Int, m: Int, d: Int) {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: tz) ?? .current
        let p = c.dateComponents([.year, .month, .day], from: date)
        return (p.year ?? 2000, p.month ?? 1, p.day ?? 1)
    }

    static func addDays(_ day: (y: Int, m: Int, d: Int), _ n: Int) -> (y: Int, m: Int, d: Int) {
        let base = utc.date(from: DateComponents(year: day.y, month: day.m, day: day.d, hour: 12)) ?? Date()
        let p = utc.dateComponents([.year, .month, .day], from: base.addingTimeInterval(Double(n) * 86400))
        return (p.year ?? 2000, p.month ?? 1, p.day ?? 1)
    }

    private static func instant(_ day: (y: Int, m: Int, d: Int), minutes: Int, _ tz: String) -> Date {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: tz) ?? .current
        return c.date(from: DateComponents(year: day.y, month: day.m, day: day.d, hour: minutes / 60, minute: minutes % 60))
            ?? Date(timeIntervalSince1970: 0)
    }

    static func key(_ day: (y: Int, m: Int, d: Int)) -> String { String(format: "%04d-%02d-%02d", day.y, day.m, day.d) }

    /// a clock time the way the app writes it (src/native/adhan/format.js fmtPrayerTime)
    static func label(minutes: Int, _ s: NQSnapshot) -> String {
        let h = minutes / 60, mm = minutes % 60
        if s.L["h12"] == "1" {
            let txt = String(format: "%d:%02d", h % 12 == 0 ? 12 : h % 12, mm)
            return "\(NQFormat.digits(txt, s.digits)) \(h < 12 ? s.t("am") : s.t("pm"))"
        }
        return NQFormat.digits(String(format: "%02d:%02d", h, mm), s.digits)
    }

    static func label(_ date: Date, _ tz: String, _ s: NQSnapshot) -> String {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: tz) ?? .current
        let p = c.dateComponents([.hour, .minute], from: date)
        return label(minutes: (p.hour ?? 0) * 60 + (p.minute ?? 0), s)
    }

    /// Hijri (y, m, d) of a civil day, with the visitor's adjustment (src/hijri.js hijriParts)
    static func hijri(_ day: (y: Int, m: Int, d: Int), adjust: Int) -> (y: Int, m: Int, d: Int) {
        let base = utc.date(from: DateComponents(year: day.y, month: day.m, day: day.d, hour: 12)) ?? Date()
        var cal = Calendar(identifier: .islamicUmmAlQura)
        cal.timeZone = TimeZone(identifier: "UTC")!
        let p = cal.dateComponents([.year, .month, .day], from: base.addingTimeInterval(Double(adjust) * 86400))
        return (p.year ?? 1448, p.month ?? 1, p.day ?? 1)
    }

    /// the day note (src/native/widgets.js hijriNote, without the "in N days" countdowns)
    static func note(_ h: (y: Int, m: Int, d: Int), weekday: Int, _ s: NQSnapshot) -> String {
        if h.m == 12 && h.d == 9 { return s.t("n_arafa") }
        if h.m == 10 && h.d <= 3 { return s.t("n_fitr") }
        if h.m == 12 && h.d >= 10 && h.d <= 13 { return s.t("n_adha") }
        if h.m == 1 && h.d == 10 { return s.t("n_ashura") }
        if h.m != 9 && h.d >= 13 && h.d <= 15 { return s.t("n_white") }
        if h.m != 9 && h.m != 12 && h.d == 12 { return s.t("n_whiteSoon") }
        if h.m != 9 && weekday == 0 { return s.t("n_mon") }
        if h.m != 9 && weekday == 3 { return s.t("n_thu") }
        return ""
    }

    /// One day, built like buildSnapshot() builds it.
    static func day(_ day: (y: Int, m: Int, d: Int), lat: Double, lon: Double, tz: String, method: NQMethod, adjust: Int, _ s: NQSnapshot) -> NQDay? {
        let mins = times(y: day.y, m: day.m, d: day.d, lat: lat, lon: lon, tz: tz, method: method)
        guard mins["fajr"] != nil, mins["isha"] != nil else { return nil }
        var tt: [String: NQTime] = [:]
        for (k, v) in mins {
            tt[k] = NQTime(t: instant(day, minutes: v, tz).timeIntervalSince1970 * 1000, l: label(minutes: v, s))
        }
        let next = addDays(day, 1)
        var lastThird: NQTime?, fajrNext: NQTime?, duha: NQTime?
        if let nf = times(y: next.y, m: next.m, d: next.d, lat: lat, lon: lon, tz: tz, method: method)["fajr"], let mg = tt["maghrib"] {
            let fn = instant(next, minutes: nf, tz).timeIntervalSince1970 * 1000
            let lt = mg.t + ((fn - mg.t) * 2 / 3).rounded()
            lastThird = NQTime(t: lt, l: label(Date(timeIntervalSince1970: lt / 1000), tz, s))
            fajrNext = NQTime(t: fn, l: label(minutes: nf, s))
        }
        if let sr = tt["sunrise"] {
            let du = sr.t + 15 * 60000
            duha = NQTime(t: du, l: label(Date(timeIntervalSince1970: du / 1000), tz, s))
        }
        let weekday = (utc.dateComponents([.weekday], from: utc.date(from: DateComponents(year: day.y, month: day.m, day: day.d, hour: 12)) ?? Date()).weekday ?? 1) - 1
        let h = hijri(day, adjust: adjust)
        let month = s.t("hm_\(h.m)")
        var ayah: NQAyah?
        if let list = s.ayahs, !list.isEmpty {
            // getDailyIndex(): local midnights apart, floored (a DST day counts as JS counts it)
            var local = Calendar(identifier: .gregorian)
            local.timeZone = TimeZone.current
            let a = local.date(from: DateComponents(year: day.y, month: day.m, day: day.d)) ?? Date()
            let b = local.date(from: DateComponents(year: day.y - 1, month: 12, day: 31)) ?? Date()
            let doy = max(0, Int(Foundation.floor(a.timeIntervalSince(b) / 86400)))
            ayah = list[doy % list.count]
        }
        return NQDay(
            d: key(day),
            start: instant(day, minutes: 0, tz).timeIntervalSince1970 * 1000,
            end: instant(next, minutes: 0, tz).timeIntervalSince1970 * 1000,
            wd: weekday,
            hijri: "\(s.num(h.d)) \(month) \(s.num(h.y))",
            hDay: s.num(h.d),
            hMonth: "\(month) \(s.num(h.y))",
            note: note(h, weekday: weekday, s),
            ramadan: h.m == 9 ? s.num(h.d) : "",
            friday: weekday == 5,
            times: tt, lastThird: lastThird, fajrNext: fajrNext, duha: duha, ayah: ayah)
    }
}

extension NQSnapshot {
    /// The app's days, carried on with computed ones so that yesterday … the day after tomorrow
    /// are always there (the timelines look 30 hours ahead).
    func extended(_ now: Date) -> NQSnapshot {
        guard let loc = loc else { return self }
        let tz = loc.tz.isEmpty ? TimeZone.current.identifier : loc.tz
        let today = NQAstro.civil(now, tz)
        var out = self
        var have = Set(days.map { $0.d })
        var added = false
        for i in -1...3 {
            let d = NQAstro.addDays(today, i)
            let k = NQAstro.key(d)
            if have.contains(k) { continue }
            if let day = NQAstro.day(d, lat: loc.lat, lon: loc.lon, tz: tz, method: loc.m, adjust: loc.adjust, self) {
                out.days.append(day); have.insert(k); added = true
            }
        }
        if added { out.days.sort { $0.start < $1.start } }
        return out
    }

    /// The same snapshot for another city (a prayer widget set to it): its own days and name.
    func forCity(_ c: NQCity, _ now: Date) -> NQSnapshot {
        var out = self
        let adjust = loc?.adjust ?? 0
        let today = NQAstro.civil(now, c.tz)
        out.days = (-1...3).compactMap { i in
            NQAstro.day(NQAstro.addDays(today, i), lat: c.lat, lon: c.lon, tz: c.tz, method: c.m, adjust: adjust, self)
        }
        out.city = c.name
        return out
    }
}
