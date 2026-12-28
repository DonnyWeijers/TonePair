// The sound input of the tone check: the device's own USB audio when it is there, or the microphone. The sound goes through the
// Analyser and is gone; only its frames go to the script.

import AVFoundation
import TonePairCore

@MainActor
final class AudioInput {
  var onFrames: ([Frame]) -> Void = { _ in }
  /// The spectrum of this moment, for the graph.
  var onCurve: (Curve) -> Void = { _ in }
  /// Another input is in use from now on.
  var onInput: (String) -> Void = { _ in }
  /// The input is gone: "lost" or "busy".
  var onLost: (String) -> Void = { _ in }

  /// A new one for each input: an engine keeps the sound format of the input it started with.
  private var engine = AVAudioEngine()
  private var own: NSRegularExpression?
  private var listeners: [NSObjectProtocol] = []
  private var running = false
  /// Counts the starts, so a permission that is given after the screen closed opens nothing.
  private var attempt = 0
  #if DEBUG
    private var riff: Timer?
  #endif

  /// Answers with `input`, or `why` as in src/native/check.ts.
  func start(own pattern: String) async -> [String: Any] {
    stop()
    attempt += 1
    let mine = attempt
    #if DEBUG
      if UserDefaults.standard.string(forKey: "screen")?.hasPrefix("check") == true { return playRiff() }
    #endif
    guard await AVAudioApplication.requestRecordPermission() else { return ["why": "blocked"] }
    guard mine == attempt else { return ["why": "other"] }
    own = pattern == "." ? nil : try? NSRegularExpression(pattern: pattern, options: .caseInsensitive)
    let session = AVAudioSession.sharedInstance()
    do {
      // measurement: no processing of the voice kind, which would change the tone
      try session.setCategory(.record, mode: .measurement)
      try session.setActive(true)
      guard session.isInputAvailable else {
        try? session.setActive(false, options: .notifyOthersOnDeactivation)
        return ["why": "none"]
      }
      choose()
      try run()
    } catch {
      try? session.setActive(false, options: .notifyOthersOnDeactivation)
      return ["why": "busy", "detail": error.localizedDescription]
    }
    running = true
    watch()
    return ["input": name]
  }

  func stop() {
    attempt += 1
    #if DEBUG
      riff?.invalidate()
      riff = nil
    #endif
    for listener in listeners { NotificationCenter.default.removeObserver(listener) }
    listeners = []
    guard running else { return }
    running = false
    engine.inputNode.removeTap(onBus: 0)
    engine.stop()
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
  }

  private var name: String { AVAudioSession.sharedInstance().currentRoute.inputs.first?.portName ?? "" }

  /// The device's own input, or else a USB input when no device has a name to go by.
  private func choose() {
    let session = AVAudioSession.sharedInstance()
    let inputs = session.availableInputs ?? []
    let best = inputs.first { port in
      guard let own else { return port.portType == .usbAudio }
      return own.firstMatch(in: port.portName, range: NSRange(port.portName.startIndex..., in: port.portName)) != nil
    }
    if let best { try? session.setPreferredInput(best) }
  }

  private func run() throws {
    engine = AVAudioEngine()
    let node = engine.inputNode
    let format = node.outputFormat(forBus: 0)
    guard format.sampleRate > 0, format.channelCount > 0 else { throw BridgeError(text: "No sound format") }
    Self.tap(node, format) { [weak self] frames, curve in
      self?.onFrames(frames)
      self?.onCurve(curve)
    }
    engine.prepare()
    do { try engine.start() } catch {
      node.removeTap(onBus: 0)
      throw error
    }
  }

  /// Outside the main actor: the block runs on the thread of the sound.
  nonisolated private static func tap(_ node: AVAudioInputNode, _ format: AVAudioFormat, _ heard: @escaping @MainActor ([Frame], Curve) -> Void) {
    let analyser = Analyser(rate: format.sampleRate)
    node.installTap(onBus: 0, bufferSize: 2048, format: format) { buffer, _ in
      let frames = analyser.add(mono(buffer))
      guard !frames.isEmpty else { return }
      let curve = analyser.curve()
      DispatchQueue.main.async { MainActor.assumeIsolated { heard(frames, curve) } }
    }
  }

  nonisolated private static func mono(_ buffer: AVAudioPCMBuffer) -> [Float] {
    guard let data = buffer.floatChannelData else { return [] }
    let channels = Int(buffer.format.channelCount)
    let step = buffer.stride
    return (0..<Int(buffer.frameLength)).map { i in (0..<channels).reduce(Float(0)) { $0 + data[$1][i * step] } / Float(channels) }
  }

  // MARK: what happens to the input

  private func watch() {
    let center = NotificationCenter.default
    listeners = [
      center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] note in
        let began = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt == AVAudioSession.InterruptionType.began.rawValue
        MainActor.assumeIsolated { if began { self?.lose("busy") } }
      },
      center.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main) { [weak self] note in
        let why = (note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt).flatMap(AVAudioSession.RouteChangeReason.init)
        MainActor.assumeIsolated {
          switch why {
          case .oldDeviceUnavailable: self?.lose("lost")
          case .newDeviceAvailable: self?.choose()
          default: self.map { $0.onInput($0.name) }
          }
        }
      },
      // the format of another input is another one, so the engine stopped by itself
      center.addObserver(forName: .AVAudioEngineConfigurationChange, object: nil, queue: .main) { [weak self] _ in
        MainActor.assumeIsolated { self?.restart() }
      },
    ]
  }

  private func restart() {
    guard running else { return }
    engine.inputNode.removeTap(onBus: 0)
    engine.stop()
    do {
      try run()
      onInput(name)
    } catch { lose("lost") }
  }

  private func lose(_ why: String) {
    guard running else { return }
    stop()
    onLost(why)
  }

  // MARK: a recording

  /// The frames of a recording, at most 90 seconds from its start; nil when it is no sound file. The loudest sample is put at
  /// 0.9: a mastered recording sits at full scale, which is not clipping here.
  nonisolated static func frames(of url: URL) async -> [Frame]? {
    let open = url.startAccessingSecurityScopedResource()
    defer { if open { url.stopAccessingSecurityScopedResource() } }
    guard let file = try? AVAudioFile(forReading: url), file.length > 0 else { return nil }
    let length = AVAudioFrameCount(min(Double(file.length), 90 * file.processingFormat.sampleRate))
    guard let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: length), (try? file.read(into: buffer, frameCount: length)) != nil
    else { return nil }
    let sound = mono(buffer)
    let peak = sound.reduce(Float(0)) { max($0, abs($1)) }
    return frames(peak > 0 ? sound.map { $0 * 0.9 / peak } : sound, rate: file.processingFormat.sampleRate)
  }

  nonisolated private static func frames(_ sound: [Float], rate: Double) -> [Frame] {
    // the first ones still hold the silence from before
    Array(Analyser(rate: rate).add(sound).dropFirst(Analyser.size / 1024))
  }

  // MARK: the screenshots of the checks

  #if DEBUG
    /// Sound for the simulator, which has no guitar: a chord every half second. `bright` turns up what is above the third overtone.
    nonisolated private static func riff(_ seconds: Double, bright: Double) -> [Float] {
      (0..<Int(seconds * 48000)).map { i in
        let time = Double(i) / 48000
        let beat = time.truncatingRemainder(dividingBy: 0.5)
        var sum = 0.0
        for root in [110.0, 164.8, 220.0] {
          for h in 1...24 { sum += sin(2 * Double.pi * root * Double(h) * time) / Double(h) * (h > 3 ? bright : 1) }
        }
        return Float(0.12 * sum * exp(-2 * beat))
      }
    }
    nonisolated static func example(bright: Double) -> [Frame] { frames(riff(8, bright: bright), rate: 48000) }

    private func playRiff() -> [String: Any] {
      let analyser = Analyser(rate: 48000)
      let sound = Self.riff(2, bright: 1)
      var at = 0
      // For the App Store the meter stands still in the picture, not halfway to another number. The graph stands still after its two
      // snapshots: Xcode's audit does not finish on a screen that keeps changing.
      var left = StoreShots.on ? 80 : UserDefaults.standard.string(forKey: "screen") == "checkgraph" ? 150 : .max
      riff = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] _ in
        MainActor.assumeIsolated {
          guard left > 0 else { return }
          left -= 1
          self?.onFrames(analyser.add(sound[at..<at + 4800]))
          self?.onCurve(analyser.curve())
          at = (at + 4800) % sound.count
        }
      }
      return ["input": "iPhone Microphone"]
    }
  #endif
}
