// "Hear which song is playing" (#49): Apple's song recognition (ShazamKit) for the page's sheet (src/ui/hear.ts).
// ShazamKit records through the microphone, sends a signature of the sound (not the sound) to Apple and answers with
// the song. It needs the ShazamKit app service on the App ID (ios/README.md): without it every attempt ends in an error.

import AVFoundation
import ShazamKit

/// One attempt at a time. Used on the main thread only.
final class SongListener {
  typealias Reply = ([String: Any]) -> Void

  /// ShazamKit does the recording itself from iOS 17; on iOS 16 the page does not offer the button.
  static var available: Bool {
    if #available(iOS 17.0, *) { return true }
    return false
  }

  /// The microphone never stays on longer than this.
  private static let limit: UInt64 = 20

  private let log: (String) -> Void
  private var run = 0
  private var reply: Reply?
  private var stopSession: (() -> Void)?

  init(log: @escaping (String) -> Void) { self.log = log }

  /// Listens until a song is known, nothing was recognised or `stop()`. Replies once, with `song` (title, artist, genre,
  /// page, artwork) or `why`: none, slow (no answer within the limit), blocked, offline, failed or cancelled.
  func start(_ reply: @escaping Reply) {
    stop()
    run += 1
    let mine = run
    self.reply = reply
    guard #available(iOS 17.0, *) else {
      finish(mine, ["why": "failed"])
      return
    }
    Task { @MainActor [weak self] in
      let allowed = await AVAudioApplication.requestRecordPermission()
      guard let self, self.run == mine, self.reply != nil else { return }  // stopped during the question
      guard allowed else {
        self.finish(mine, ["why": "blocked"])
        return
      }
      let session = SHManagedSession()
      self.stopSession = { session.cancel() }
      Task { @MainActor [weak self] in
        try? await Task.sleep(nanoseconds: Self.limit * 1_000_000_000)
        self?.finish(mine, ["why": "slow"])
      }
      let result = await session.result()
      self.finish(mine, self.answer(result))
    }
  }

  func stop() { finish(run, ["why": "cancelled"]) }

  /// Turns the microphone off and answers, unless this attempt was answered already.
  private func finish(_ mine: Int, _ answer: [String: Any]) {
    guard mine == run, let reply else { return }
    self.reply = nil
    stopSession?()
    stopSession = nil
    reply(answer)
  }

  @available(iOS 17.0, *)
  private func answer(_ result: SHSession.Result) -> [String: Any] {
    switch result {
    case .match(let match):
      guard let item = match.mediaItems.first, let title = item.title, let artist = item.artist else {
        return ["why": "none"]
      }
      return [
        "song": [
          "title": title, "artist": artist, "genre": item.genres.first ?? "",
          "page": item.appleMusicURL?.absoluteString ?? "", "artwork": item.artworkURL?.absoluteString ?? "",
        ]
      ]
    case .noMatch:
      return ["why": "none"]
    case .error(let error, _):
      return failure(error)
    @unknown default:
      return ["why": "failed"]
    }
  }

  private func failure(_ error: Error) -> [String: Any] {
    // the reason is in the underlying errors: no connection, or an app without the ShazamKit service
    var chain: [NSError] = []
    var next: NSError? = error as NSError
    while let e = next, chain.count < 5 {
      chain.append(e)
      next = e.userInfo[NSUnderlyingErrorKey] as? NSError
    }
    let detail = chain.map { "\($0.domain) \($0.code)" }.joined(separator: ", ")
    if let code = (error as? SHError)?.code, code == .signatureInvalid || code == .signatureDurationInvalid {
      return ["why": "none"]  // too little sound to recognise
    }
    log("Recognising the song failed: " + detail)
    let network = chain.first { $0.domain == NSURLErrorDomain }?.code
    switch network {
    case NSURLErrorNotConnectedToInternet, NSURLErrorDataNotAllowed:
      return ["why": "offline", "detail": detail]
    case NSURLErrorTimedOut, NSURLErrorNetworkConnectionLost, NSURLErrorCannotFindHost, NSURLErrorCannotConnectToHost,
      NSURLErrorDNSLookupFailed:
      return ["why": "slow", "detail": detail]
    default:
      return ["why": "failed", "detail": detail]
    }
  }
}
