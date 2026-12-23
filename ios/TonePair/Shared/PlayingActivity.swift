// The setlist that plays on the Lock Screen, in the Dynamic Island and, through that, in the Smart Stack of an Apple Watch. It
// shows; it has no button.

import ActivityKit
import SwiftUI
import TonePairWidgetData

struct PlayingAttributes: ActivityAttributes {
  typealias ContentState = WidgetData.Playing
  /// Id of the setlist.
  let id: String
}

/// How the last send of this song ended: a symbol and a word. Nothing when there is no result, or when it is too old to trust.
struct ResultLine: View {
  let result: WidgetData.Playing.Result
  let old: Bool
  var body: some View {
    if !old && !result.text.isEmpty {
      HStack(spacing: 4) {
        if result.kind == "ok" { Image(systemName: "checkmark") } else if result.kind == "err" { Image(systemName: "exclamationmark.triangle") }
        Text(result.text).lineLimit(1).minimumScaleFactor(0.8)
      }
      .font(.footnote.weight(.semibold))
      .foregroundStyle(result.kind == "ok" ? Theme.verified : result.kind == "err" ? Theme.failed : Theme.secondary)
      .accessibilityElement(children: .combine)
    }
  }
}

struct PlayingBanner: View {
  let playing: WidgetData.Playing
  let old: Bool
  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      HStack {
        Text(playing.position).foregroundStyle(Theme.accentText)
        Spacer(minLength: 8)
        Text(playing.name).foregroundStyle(Theme.secondary)
      }
      .font(.caption.weight(.semibold)).lineLimit(1)
      Text(playing.title).font(.title(22, .title3)).lineLimit(2).minimumScaleFactor(0.7)
      HStack(alignment: .firstTextBaseline) {
        Text(playing.type).font(.footnote).foregroundStyle(Theme.secondary).lineLimit(1)
        Spacer(minLength: 8)
        ResultLine(result: playing.result, old: old)
      }
      if !playing.next.isEmpty { Text(w("Next: \(playing.next)")).font(.footnote).foregroundStyle(Theme.secondary).lineLimit(1) }
    }
    .foregroundStyle(Theme.text)
    .padding(16)
    .frame(maxWidth: .infinity, alignment: .leading)
    .environment(\.colorScheme, .dark)
  }
}

/// In the Smart Stack: the song has the room.
struct PlayingSmall: View {
  let playing: WidgetData.Playing
  let old: Bool
  var body: some View {
    VStack(alignment: .leading, spacing: 1) {
      Text(playing.position).font(.caption2.weight(.semibold)).foregroundStyle(Theme.accentText)
      Text(playing.title).font(.title(16, .headline)).minimumScaleFactor(0.7)
      if !old && !playing.result.text.isEmpty {
        ResultLine(result: playing.result, old: old)
      } else if !playing.next.isEmpty {
        Text(w("Next: \(playing.next)")).font(.caption).foregroundStyle(Theme.secondary)
      }
    }
    .lineLimit(1)
    .foregroundStyle(Theme.text)
    .padding(10)
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}
