// What the widgets show, stored for them, and the Live Activity of the setlist that plays. Everything comes from the script's
// "widgets" view; nothing here can start a send.

import ActivityKit
import SwiftUI
import TonePairWidgetData
import WidgetKit

@MainActor
final class WidgetFeed {
  private let log: AppLog
  private var latest: WidgetData?
  private var stored: WidgetData?
  private var waiting: Task<Void, Never>?
  private var activity: Activity<PlayingAttributes>?
  private var shown: WidgetData.Playing?
  /// The changes of the Live Activity, one after the other.
  private var changes: Task<Void, Never>?

  init(log: AppLog) {
    self.log = log
    stored = WidgetFile.read(Shared.folder)?.data
    // left behind by a run that was stopped: that setlist does not play any more
    let old = Activity<PlayingAttributes>.activities
    after { for one in old { await one.end(nil, dismissalPolicy: .immediate) } }
    let center = NotificationCenter.default
    center.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in
      MainActor.assumeIsolated { self?.store() }
    }
    center.addObserver(forName: UIApplication.willTerminateNotification, object: nil, queue: .main) { [weak self] _ in
      MainActor.assumeIsolated { self?.stop() }
    }
  }

  func show(_ data: WidgetData) {
    latest = data
    follow(data.playing)
    guard data != stored else { return }
    // a knob that turns changes this many times a second
    waiting?.cancel()
    waiting = Task { [weak self] in
      try? await Task.sleep(for: .seconds(1))
      if !Task.isCancelled { self?.store() }
    }
  }

  private func store() {
    waiting?.cancel()
    guard let latest, latest != stored, let folder = Shared.folder else { return }
    do {
      try WidgetFile(written: .now, data: latest).write(folder)
      stored = latest
      WidgetCenter.shared.reloadAllTimelines()
    } catch { log.add("Widgets: \(error.localizedDescription)") }
  }

  private func follow(_ playing: WidgetData.Playing?) {
    guard playing != shown else { return }
    let before = shown
    shown = playing
    if let activity, playing == nil || playing?.id != before?.id {
      self.activity = nil
      after { await activity.end(nil, dismissalPolicy: .immediate) }
    }
    guard let playing else { return }
    let content = ActivityContent(state: playing, staleDate: .now.addingTimeInterval(WidgetFile.playingFor))
    if let activity {
      after { await activity.update(content) }
    } else if playing.id != before?.id, ActivityAuthorizationInfo().areActivitiesEnabled {
      do { activity = try Activity.request(attributes: PlayingAttributes(id: playing.id), content: content) } catch { log.add("Live Activity: \(error.localizedDescription)") }
    }
  }

  private func after(_ change: @escaping @Sendable () async -> Void) {
    let before = changes
    changes = Task.detached {
      await before?.value
      await change()
    }
  }

  /// iOS stops the app: the setlist ends with it.
  private func stop() {
    if let latest { self.latest = latest.with(playing: nil) }
    store()
    let all = Activity<PlayingAttributes>.activities
    guard !all.isEmpty else { return }
    let done = DispatchSemaphore(value: 0)
    Task.detached {
      for one in all { await one.end(nil, dismissalPolicy: .immediate) }
      done.signal()
    }
    _ = done.wait(timeout: .now() + 2)
  }
}

// MARK: a tap on a widget

extension AppModel {
  /// Opens what a widget, the Live Activity or the control asks for. It never sends, and never leaves a setlist that plays.
  func open(_ link: WidgetLink) {
    guard phase == .ready else { return arrived = { $0.open(link) } }
    guard clear({ $0.open(link) }) else { return }
    switch link {
    case .setlist(let id, let song):
      if showSetlist(id), let song { songToShow = SongPlace(setlist: id, song: song) }
    case .start(let id):
      if showSetlist(id) { startPlaying(id) }
    case .newSetlist:
      tab = .setlists
      paths[.setlists] = []
      makingSetlist = true
    case .playing: break // it has ended
    case .find: tab = .find
    case .tone:
      Task {
        if await ask(Bool.self, "openLast") == true { showTone(in: .find) } else { tab = .find }
      }
    }
  }

  func openHearing() {
    guard phase == .ready else { return arrived = { $0.openHearing() } }
    guard sheet != .hear, clear({ $0.openHearing() }) else { return }
    tab = .find
    sheet = .hear
  }

  /// Whether the main screens are free. A setlist that plays and the first questions stay; what is open on top closes first,
  /// also a sheet a screen opened by itself.
  private func clear(_ again: @escaping (AppModel) -> Void) -> Bool {
    if firstRun { return false }
    if play != nil {
      playing = true
      return false
    }
    guard sheet != nil || Share.depth() > 0 else { return true }
    guard !clearing else { return false }
    clearing = true
    sheet = nil
    Task {
      try? await Task.sleep(for: .milliseconds(700))
      if Share.depth() > 0 {
        Share.close()
        try? await Task.sleep(for: .milliseconds(700))
      }
      clearing = false
      if sheet == nil && Share.depth() == 0 { again(self) }
    }
    return false
  }

  /// False when it is not there any more: then the list of setlists shows.
  @discardableResult
  private func showSetlist(_ id: String) -> Bool {
    let there = setlists.contains { $0.id == id }
    tab = .setlists
    paths[.setlists] = there ? [.setlist(id)] : []
    return there
  }
}
