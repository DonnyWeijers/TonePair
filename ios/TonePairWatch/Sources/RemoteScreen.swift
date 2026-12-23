// The Watch's one screen: the song that plays, Previous, Send and a large Next. The Digital Crown goes down to the list of songs,
// which only shows. Board: docs/design/review/screens/RvWatch.png.

import SwiftUI
import TonePairRemote

struct RemoteScreen: View {
  let remote: Remote
  @Environment(\.isLuminanceReduced) private var dimmed

  var body: some View {
    switch remote.screen {
    case .playing(let playing):
      if dimmed { Song(playing: playing, note: nil).opacity(0.6) } else { Pages(remote: remote, playing: playing) }
    case _ where dimmed:
      // a connection that rests while the wrist is down is no news
      if let playing = remote.state?.playing { Song(playing: playing, note: nil).opacity(0.6) } else { Color.clear }
    case .looking: ProgressView()
    case .outOfReach: Message(symbol: "iphone.slash", title: "iPhone out of reach", text: "Nothing is kept for later, so nothing is sent by surprise.")
    case .closed: Message(symbol: "iphone", title: "Open TonePair on your iPhone", text: "It has to be on the screen to take a press.")
    case .noSetlist: Message(symbol: "iphone", title: "Open a setlist in TonePair on your iPhone", text: "The iPhone holds the cable to the amp.")
    }
  }
}

private struct Message: View {
  let symbol: String
  let title: LocalizedStringKey
  let text: LocalizedStringKey
  var body: some View {
    ScrollView {
      VStack(spacing: 6) {
        Image(systemName: symbol).font(.title2).foregroundStyle(Theme.secondary).accessibilityHidden(true)
        Text(title).font(.headline)
        Text(text).font(.footnote).foregroundStyle(Theme.secondary)
      }
      .multilineTextAlignment(.center)
      .frame(maxWidth: .infinity)
      .padding(.horizontal, 4)
    }
    .defaultScrollAnchor(.center)
  }
}

private struct Pages: View {
  let remote: Remote
  let playing: RemoteState.Playing
  @State private var page = Pages.first

  private static var first: Int {
    #if DEBUG
      if UserDefaults.standard.string(forKey: "screen") == "list" { return 1 }
    #endif
    return 0
  }

  var body: some View {
    // The stack puts the song's place next to the clock, so the smallest Watch has room for the song and all buttons
    NavigationStack {
      TabView(selection: $page) {
        Controls(remote: remote, playing: playing).tag(0)
        Songs(playing: playing).tag(1)
      }
      .tabViewStyle(.verticalPage)
      .navigationTitle(Text("\(playing.at + 1) of \(playing.songs.count)"))
      .navigationBarTitleDisplayMode(.inline)
    }
    .onChange(of: playing.at) { page = 0 }
  }
}

private struct Controls: View {
  let remote: Remote
  let playing: RemoteState.Playing

  var body: some View {
    // First the text gives way, then it scrolls (very large text). No button gets smaller
    ViewThatFits(in: .vertical) {
      content(tight: false)
      content(tight: true)
      ScrollView { content(tight: false) }
    }
    .padding(.bottom, 4)
    .ignoresSafeArea(edges: .bottom) // the round button follows the corners; the smallest Watch needs the room
  }

  private func content(tight: Bool) -> some View {
    VStack(spacing: tight ? 4 : 6) {
      Song(playing: playing, note: note, place: false, tight: tight)
      Spacer(minLength: 0)
      HStack(spacing: 6) {
        Button { press(.previous) } label: {
          HStack(spacing: 3) {
            Image(systemName: "backward.end")
            if playing.auto { Image(systemName: "paperplane").font(.caption2) }
          }
        }
        .buttonStyle(Key(wide: playing.auto ? 56 : 44))
        .accessibilityLabel(playing.auto ? Text("Previous + send") : Text("Previous"))
        .disabled(!remote.can(.previous))
        Button { press(.send) } label: {
          if playing.auto { Label("As I go", systemImage: "checkmark") } else { Label("Send", systemImage: "paperplane") }
        }
        .buttonStyle(Key())
        .accessibilityLabel(playing.auto ? Text("Send as I go is on") : Text("Send"))
        .disabled(!remote.can(.send))
      }
      Button { press(.next) } label: {
        if playing.at + 1 >= playing.songs.count { Text("Last song") } else if playing.auto { Text("Next + send") } else { Text("Next") }
      }
      .buttonStyle(Key(main: true))
      .disabled(!remote.can(.next))
    }
    .padding(.horizontal, 2)
  }

  private func press(_ what: RemoteRequest.What) { Task { await remote.press(what) } }

  /// What is worth knowing more than the tone type.
  private var note: Song.Note? {
    if playing.busy { return .init(text: Text(verbatim: playing.result.text), color: Theme.accentText) }
    if let refused = remote.refused {
      return .init(text: refused.isEmpty ? Text("No answer from the iPhone") : Text(verbatim: refused), symbol: "exclamationmark", color: Theme.failed)
    }
    switch playing.result.kind {
    case "ok": return .init(text: Text(verbatim: playing.result.text), symbol: "checkmark", color: Theme.verified)
    case "err": return .init(text: Text("\(playing.result.text) · see iPhone"), symbol: "exclamationmark", color: Theme.failed)
    default: break
    }
    if !playing.result.text.isEmpty { return .init(text: Text(verbatim: playing.result.text), color: Theme.secondary) }
    if !playing.note.isEmpty { return .init(text: Text(verbatim: playing.note), symbol: "exclamationmark", color: Theme.failed) }
    switch playing.link {
    case "off": return .init(text: Text("Not connected · see iPhone"), color: Theme.secondary)
    case "target": return .init(text: Text("No rig chosen · see iPhone"), color: Theme.secondary)
    default: return nil
    }
  }
}

private struct Song: View {
  struct Note {
    let text: Text
    var symbol: String?
    let color: Color
  }
  let playing: RemoteState.Playing
  let note: Note?
  var place = true
  var tight = false

  var body: some View {
    VStack(alignment: .leading, spacing: tight ? 0 : 1) {
      if place { Text(playing.position).font(.caption2.weight(.semibold)).foregroundStyle(Theme.secondary).lineLimit(1) }
      Text(playing.title).font(.title(tight ? 15 : 18, .headline)).foregroundStyle(Theme.text).lineLimit(tight ? 1 : 2).minimumScaleFactor(tight ? 0.6 : 0.75)
      Group {
        if let note {
          HStack(alignment: .firstTextBaseline, spacing: 3) {
            if let symbol = note.symbol { Image(systemName: symbol).imageScale(.small).accessibilityHidden(true) }
            note.text.lineLimit(tight ? 1 : 2).minimumScaleFactor(tight ? 0.7 : 0.8)
          }
          .foregroundStyle(note.color)
        } else {
          Text(playing.type).foregroundStyle(Theme.accentText).lineLimit(1)
        }
      }
      .font(.footnote.weight(.semibold))
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .accessibilityElement(children: .combine)
  }
}

/// The songs, from the one that plays. A row is not a button: looking ahead never changes or sends anything.
private struct Songs: View {
  let playing: RemoteState.Playing
  var body: some View {
    ScrollViewReader { scroll in
      List(Array(playing.songs.enumerated()), id: \.offset) { n, title in
        HStack(spacing: 8) {
          Text(verbatim: "\(n + 1)").foregroundStyle(Theme.secondary).monospacedDigit()
          Text(title).foregroundStyle(Theme.text).lineLimit(2)
        }
        .font(.footnote.weight(.medium))
        .listRowBackground(RoundedRectangle(cornerRadius: 10).fill(n == playing.at ? Theme.accent.opacity(0.22) : Theme.raised))
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(n == playing.at ? .isSelected : [])
      }
      .onAppear { scroll.scrollTo(playing.at, anchor: .top) }
      .onChange(of: playing.at) { scroll.scrollTo(playing.at, anchor: .top) }
    }
  }
}

/// A button of the remote: at least 44 points high, Next larger where the screen has the room.
private struct Key: ButtonStyle {
  var main = false
  var wide: CGFloat?
  @Environment(\.isEnabled) private var enabled

  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .font(main ? .title3.weight(.semibold) : .footnote.weight(.semibold))
      .lineLimit(1).minimumScaleFactor(0.7)
      .foregroundStyle(!enabled ? AnyShapeStyle(Theme.text.opacity(0.35)) : main ? AnyShapeStyle(Theme.onAccent) : AnyShapeStyle(Theme.text))
      .padding(.horizontal, 6)
      .frame(minWidth: wide, maxWidth: wide ?? .infinity, minHeight: 44, maxHeight: main ? 64 : 44)
      .background(
        !enabled ? AnyShapeStyle(Theme.raised.opacity(0.7)) : main ? AnyShapeStyle(Theme.accent.gradient) : AnyShapeStyle(Color.white.opacity(0.16)),
        in: RoundedRectangle(cornerRadius: main ? 20 : 16))
      .opacity(configuration.isPressed ? 0.7 : 1)
  }
}

#if DEBUG
  extension Remote {
    /// For the screenshots (ios/watch-shots.sh): `-screen <name>` shows a state without an iPhone.
    func shot(_ screen: String) {
      typealias Playing = RemoteState.Playing
      let songs = ["Come as You Are", "Seven Nation Army", "Under the Bridge", "Smoke on the Water", "Little Wing", "Enter Sandman", "Smells Like Teen Spirit"]
      func play(_ at: Int = 2, auto: Bool = false, busy: Bool = false, kind: String = "", text: String = "", link: String = "ready", note: String = "")
        -> Playing
      {
        Playing(
          id: "gig", name: "Gig", at: at, songs: songs, position: "Song \(at + 1) of \(songs.count)", title: songs[at], type: at == 6 ? "Rhythm drive" : "Edge of breakup",
          link: link, auto: auto, busy: busy, can: link == "ready" && !auto && !busy, result: .init(kind: kind, text: text), ended: 0,
          note: note)
      }
      let playing: Playing? =
        switch screen {
        case "none", "closed", "away": nil
        case "auto": play(auto: true)
        case "sending": play(busy: true, text: "Sending…")
        case "sent": play(kind: "ok", text: "Sent and verified")
        case "failed": play(kind: "err", text: "Not confirmed")
        case "off": play(link: "off")
        case "autooff": play(note: "Send as I go went off.")
        case "last": play(6)
        default: play()
        }
      guard screen != "away" else { return }
      Task {
        await setReachable(true)
        if let data = try? JSONEncoder().encode(RemoteState(run: UUID(), number: 1, open: screen != "closed", playing: playing)) { receive(data) }
      }
    }
  }
#endif
