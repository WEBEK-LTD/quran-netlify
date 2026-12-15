// The radio widget's ▶ / ■ without opening the app (compiled in the app and the widget extension).
// NQRadioToggleIntent is an AudioPlaybackIntent: iOS runs it in the APP's process (launched in
// the background if needed), where NQRadioPlayer plays the last station (snapshot.radio.url, HLS
// or not) with AVPlayer, the lock-screen Now Playing card and its stop button. Its state goes to
// the App Group (the widget shows ■ while it plays) and to the app's JS (src/native/nativeRadio.js),
// which stops it before playing anything itself and whenever a voice room starts.
import Foundation
import AVFoundation
import MediaPlayer
import AppIntents
import WidgetKit

enum NQRadioShared {
    static let key = "nq_radio_native"
    static let changed = Notification.Name("NQRadioChanged")

    struct Info: Codable {
        var playing: Bool
        var connecting: Bool
        var id: String
        var at: Double
    }

    static func read() -> Info? {
        guard let s = NQ.defaults.string(forKey: key), let d = s.data(using: .utf8) else { return nil }
        return try? JSONDecoder().decode(Info.self, from: d)
    }

    static func write(_ i: Info) {
        if let d = try? JSONEncoder().encode(i), let s = String(data: d, encoding: .utf8) { NQ.defaults.set(s, forKey: key) }
    }

    /// a fresh app process: nothing of ours is playing (the last process may have been killed mid-play)
    static func reset() {
        if read()?.playing == true || read()?.connecting == true {
            write(Info(playing: false, connecting: false, id: read()?.id ?? "", at: Date().timeIntervalSince1970 * 1000))
            WidgetCenter.shared.reloadTimelines(ofKind: "NQRadio")
        }
    }
}

@available(iOS 17.0, *)   // the app itself supports iOS 15
struct NQRadioToggleIntent: AudioPlaybackIntent {
    static let title: LocalizedStringResource = "الإذاعة"
    static let isDiscoverable = false

    init() {}

    func perform() async throws -> some IntentResult {
        await NQRadioPlayer.shared.toggle()
        return .result()
    }
}

@MainActor
final class NQRadioPlayer {
    static let shared = NQRadioPlayer()

    private var player: AVPlayer?
    private var statusObs: NSKeyValueObservation?
    private var tokens: [NSObjectProtocol] = []
    private var commands: [(MPRemoteCommand, Any)] = []
    private var watchdog: Timer?
    private(set) var stationId = ""
    private(set) var playing = false

    var active: Bool { player != nil }

    func toggle() {
        if player != nil { stop() } else { play() }
    }

    func play() {
        guard let r = NQStore.rawSnapshot()?.radio, let s = r.url, let url = URL(string: s), url.scheme == "https" else { return }
        stop(notify: false)
        // the category is set at launch (NQAudioSession, .playAndRecord + speaker): only activate it
        try? AVAudioSession.sharedInstance().setActive(true)
        let p = AVPlayer(playerItem: AVPlayerItem(url: url))
        p.automaticallyWaitsToMinimizeStalling = true
        player = p
        stationId = r.id
        playing = false
        statusObs = p.observe(\.timeControlStatus, options: [.new]) { [weak self] p, _ in
            let status = p.timeControlStatus
            Task { @MainActor in self?.onStatus(status) }
        }
        let nc = NotificationCenter.default
        tokens.append(nc.addObserver(forName: .AVPlayerItemFailedToPlayToEndTime, object: p.currentItem, queue: .main) { [weak self] _ in
            Task { @MainActor in self?.stop() }
        })
        tokens.append(nc.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] n in
            let began = (n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt) == AVAudioSession.InterruptionType.began.rawValue
            if began { Task { @MainActor in self?.stop() } }
        })
        tokens.append(nc.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main) { [weak self] n in
            // headphones unplugged: stop, as a live stream can't pause in place
            let reason = (n.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt) ?? 0
            if reason == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue { Task { @MainActor in self?.stop() } }
        })
        // no sound after 25 s: give up (the widget shows ▶ again)
        watchdog = Timer.scheduledTimer(withTimeInterval: 25, repeats: false) { [weak self] _ in
            Task { @MainActor in if let s = self, !s.playing { s.stop() } }
        }
        nowPlaying(r.name)
        p.play()
        publish(connecting: true)
    }

    func stop() { stop(notify: true) }

    private func stop(notify: Bool) {
        let had = player != nil
        watchdog?.invalidate(); watchdog = nil
        statusObs?.invalidate(); statusObs = nil
        tokens.forEach { NotificationCenter.default.removeObserver($0) }
        tokens.removeAll()
        commands.forEach { $0.0.removeTarget($0.1) }
        commands.removeAll()
        player?.pause()
        player?.replaceCurrentItem(with: nil)
        player = nil
        playing = false
        if had {
            MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
            if notify { publish(connecting: false) }
        }
    }

    private func onStatus(_ s: AVPlayer.TimeControlStatus) {
        guard player != nil else { return }
        if s == .playing && !playing {
            playing = true
            watchdog?.invalidate(); watchdog = nil
            publish(connecting: false)
            MPNowPlayingInfoCenter.default().nowPlayingInfo?[MPNowPlayingInfoPropertyPlaybackRate] = 1.0
        }
    }

    private func nowPlaying(_ name: String) {
        MPNowPlayingInfoCenter.default().nowPlayingInfo = [
            MPMediaItemPropertyTitle: name.isEmpty ? "نور القرآن" : name,
            MPMediaItemPropertyArtist: "نور القرآن",
            MPNowPlayingInfoPropertyIsLiveStream: true,
            MPNowPlayingInfoPropertyPlaybackRate: 0.0,
        ]
        let c = MPRemoteCommandCenter.shared()
        let stopIt: (MPRemoteCommandEvent) -> MPRemoteCommandHandlerStatus = { [weak self] _ in
            Task { @MainActor in self?.stop() }
            return .success
        }
        for cmd in [c.pauseCommand, c.stopCommand, c.togglePlayPauseCommand] {
            cmd.isEnabled = true
            commands.append((cmd, cmd.addTarget(handler: stopIt)))
        }
    }

    private func publish(connecting: Bool) {
        let info = NQRadioShared.Info(playing: player != nil && playing, connecting: player != nil && connecting && !playing,
                                      id: stationId, at: Date().timeIntervalSince1970 * 1000)
        NQRadioShared.write(info)
        WidgetCenter.shared.reloadTimelines(ofKind: "NQRadio")
        NotificationCenter.default.post(name: NQRadioShared.changed, object: nil,
                                        userInfo: ["playing": info.playing || info.connecting, "id": info.id])
    }
}
