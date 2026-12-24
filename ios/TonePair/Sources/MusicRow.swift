// The song that plays in the Apple Music app, as a row in Find: a tap opens its tone. Reads the title and the artist only,
// after iOS asked for access, and never controls the music.

import MediaPlayer
import SwiftUI
import TonePairCore

struct MusicRow: View {
  @Environment(AppModel.self) private var model
  @Environment(\.scenePhase) private var scene
  private enum Now: Equatable {
    case unasked, denied, nothing
    case song(title: String, artist: String)
  }
  @State private var now = Now.unasked

  var body: some View {
    Group {
      switch now {
      case .unasked: SourceRow(title: t("app.musicAsk"), text: t("app.musicAskText"), symbol: "music.note", action: allow)
      case .denied:
        SourceRow(title: t("app.musicDenied"), text: t("app.musicDeniedText"), symbol: "music.note") {
          if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
        }
      case .nothing: SourceRow(title: t("app.musicNone"), text: t("app.musicNoneText"), symbol: "music.note")
      case .song(let title, let artist):
        SourceRow(title: title, text: t("app.musicNow"), symbol: "music.note") {
          model.open("pickPlaying", ["title": title, "artist": artist], in: .find)
        }
      }
    }
    .listRowBackground(Theme.panel)
    .onAppear(perform: look)
    .onChange(of: scene) { if scene == .active { look() } }
    .onReceive(NotificationCenter.default.publisher(for: .MPMusicPlayerControllerNowPlayingItemDidChange).receive(on: RunLoop.main)) { _ in look() }
    .task(id: allowed) {
      // the player only says that the song changed between these two
      guard allowed else { return }
      MPMusicPlayerController.systemMusicPlayer.beginGeneratingPlaybackNotifications()
      defer { MPMusicPlayerController.systemMusicPlayer.endGeneratingPlaybackNotifications() }
      while !Task.isCancelled { try? await Task.sleep(for: .seconds(3600)) }
    }
  }

  private var allowed: Bool { now != .unasked && now != .denied }

  private func allow() {
    Task {
      _ = await MPMediaLibrary.requestAuthorization()
      look()
    }
  }

  /// Without access this asks for nothing: iOS shows its question only after a tap on the row.
  private func look() {
    #if DEBUG
      if UserDefaults.standard.string(forKey: "screen") == "music" { return now = .song(title: "Little Wing", artist: "Jimi Hendrix") }
    #endif
    switch MPMediaLibrary.authorizationStatus() {
    case .notDetermined: now = .unasked
    case .authorized:
      // a song from Home Sharing has no item, and then its name is not known
      let item = MPMusicPlayerController.systemMusicPlayer.nowPlayingItem
      if let title = item?.title, let artist = item?.artist, !title.isEmpty, !artist.isEmpty {
        now = .song(title: title, artist: artist)
      } else {
        now = .nothing
      }
    default: now = .denied
    }
  }
}
