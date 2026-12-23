// The widgets as they look. Plain views of the stored texts, so the app can show them too: a debug build puts them side by side
// for the screenshots of the checks (Sources/WidgetGallery.swift).

import SwiftUI
import TonePairWidgetData
import WidgetKit

/// A text of the widgets: English here, Dutch in nl.lproj/Widgets.strings.
func w(_ key: String.LocalizationValue) -> String { String(localized: key, table: "Widgets") }

enum WidgetSize { case small, medium, large, extraLarge }

/// The panel with the amber light at the top. iOS leaves it out on a tinted Home Screen and in StandBy.
struct WidgetBackground: View {
  var body: some View {
    ZStack(alignment: .top) {
      Theme.panel
      LinearGradient(colors: [Theme.accent.opacity(0.28), Theme.accent.opacity(0)], startPoint: .top, endPoint: .bottom).frame(height: 96)
    }
  }
}

/// The small line on top that says what this is.
private struct Eyebrow: View {
  let text: String
  let symbol: String
  var body: some View {
    Label { Text(text) } icon: { Image(systemName: symbol).imageScale(.small) }
      .labelStyle(TightLabel())
      .font(.caption.weight(.semibold)).foregroundStyle(Theme.accentText).lineLimit(1).minimumScaleFactor(0.8).widgetAccentable()
  }
}

private struct TightLabel: LabelStyle {
  func makeBody(configuration: Configuration) -> some View {
    HStack(spacing: 5) {
      configuration.icon
      configuration.title
    }
  }
}

/// A state with one action: the whole widget is the link.
private struct EmptyFace: View {
  let eyebrow: (String, String)
  let title: String
  let action: (String, String)
  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      Eyebrow(text: eyebrow.0, symbol: eyebrow.1)
      Text(title).font(.title(18, .headline)).lineLimit(3).minimumScaleFactor(0.8)
      Spacer(minLength: 0)
      Label { Text(action.0) } icon: { Image(systemName: action.1) }
        .labelStyle(TightLabel()).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.accentText).lineLimit(1).minimumScaleFactor(0.7)
        .widgetAccentable()
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    .accessibilityElement(children: .combine)
  }
}

// MARK: a setlist

struct SetlistFace: View {
  let data: WidgetData
  /// Id of the setlist the player chose for this widget.
  let chosen: String?
  let size: WidgetSize

  private var set: WidgetData.Setlist? { data.setlist(chosen) }
  /// Only when it is this setlist that plays, or the widget has no choice of its own.
  private var playing: WidgetData.Playing? { data.playing.flatMap { chosen == nil || $0.id == set?.id ? $0 : nil } }

  /// Where a tap next to the buttons goes.
  var link: WidgetLink { playing != nil ? .playing : set.map { .setlist($0.id, song: nil) } ?? .newSetlist }

  var body: some View {
    Group {
      if let playing {
        PlayingFace(playing: playing)
      } else if let set {
        switch size {
        case .small: small(set)
        case .medium: medium(set)
        case .large: large(set)
        case .extraLarge: extraLarge(set)
        }
      } else {
        EmptyFace(eyebrow: (w("Setlist"), "list.bullet"), title: w("No setlist yet"), action: (w("Make one"), "plus"))
      }
    }
    .foregroundStyle(Theme.text)
  }

  private func head(_ set: WidgetData.Setlist, count: Bool, size: CGFloat = 18) -> some View {
    VStack(alignment: .leading, spacing: 2) {
      Eyebrow(text: w("Setlist"), symbol: "list.bullet").padding(.bottom, 4)
      Text(set.name).font(.title(size, .headline)).lineLimit(2).minimumScaleFactor(0.75)
      if count { Text(set.count).font(.caption).foregroundStyle(Theme.secondary).lineLimit(1) }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel([w("Setlist"), set.name, set.count].joined(separator: ", "))
  }

  private func small(_ set: WidgetData.Setlist) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      head(set, count: set.songs.isEmpty)
      Spacer(minLength: 4)
      if let first = set.songs.first {
        Text([set.count, w("starts with")].filter { !$0.isEmpty }.joined(separator: " · "))
          .font(.caption).foregroundStyle(Theme.secondary).lineLimit(1).minimumScaleFactor(0.7)
        Text(first.title).font(.subheadline.weight(.semibold)).lineLimit(1)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(
      ([w("Setlist"), set.name, set.count] + (set.songs.first.map { ["\(w("starts with")) \($0.title)"] } ?? [])).filter { !$0.isEmpty }.joined(separator: ", "))
  }

  private func medium(_ set: WidgetData.Setlist) -> some View {
    HStack(alignment: .top, spacing: 14) {
      VStack(alignment: .leading, spacing: 0) {
        head(set, count: true)
        Spacer(minLength: 4)
        if !set.songs.isEmpty { StartLink(id: set.id) }
      }
      .frame(width: 112, alignment: .leading)
      // fewer rows with larger text
      ViewThatFits(in: .vertical) {
        ForEach([3, 2, 1], id: \.self) { rows(set, 0..<$0, spread: true) }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }

  private func large(_ set: WidgetData.Setlist) -> some View {
    VStack(alignment: .leading, spacing: 8) {
      HStack(alignment: .top) {
        head(set, count: true)
        Spacer(minLength: 8)
        if !set.songs.isEmpty { StartLink(id: set.id) }
      }
      ViewThatFits(in: .vertical) {
        ForEach([6, 5, 4, 3, 2, 1], id: \.self) { n in
          VStack(alignment: .leading, spacing: 8) {
            rows(set, 0..<n, spread: false)
            more(set, n)
          }
        }
      }
      Spacer(minLength: 0)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }

  private func extraLarge(_ set: WidgetData.Setlist) -> some View {
    HStack(alignment: .top, spacing: 24) {
      VStack(alignment: .leading, spacing: 0) {
        head(set, count: true, size: 24)
        Spacer(minLength: 8)
        if !set.songs.isEmpty { StartLink(id: set.id) }
      }
      .frame(width: 170, alignment: .leading)
      ViewThatFits(in: .vertical) {
        ForEach(columnLengths(set), id: \.self) { n in twoColumns(set, n) }
      }
      .frame(maxWidth: .infinity)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }

  /// A short setlist fills the left column first.
  private func columnLengths(_ set: WidgetData.Setlist) -> [Int] {
    let half = (set.songs.count + 1) / 2
    return Array((1...min(8, max(4, half))).reversed())
  }

  private func twoColumns(_ set: WidgetData.Setlist, _ n: Int) -> some View {
    VStack(alignment: .leading, spacing: 8) {
      HStack(alignment: .top, spacing: 20) {
        rows(set, 0..<n, spread: false).frame(maxWidth: .infinity, alignment: .leading)
        rows(set, n..<(2 * n), spread: false).frame(maxWidth: .infinity, alignment: .leading)
      }
      more(set, 2 * n)
    }
  }

  @ViewBuilder private func more(_ set: WidgetData.Setlist, _ shown: Int) -> some View {
    if set.songs.count > shown { Text(w("and \(set.songs.count - shown) more")).font(.caption).foregroundStyle(Theme.secondary) }
  }

  private func rows(_ set: WidgetData.Setlist, _ range: Range<Int>, spread: Bool) -> some View {
    VStack(alignment: .leading, spacing: spread ? 0 : 9) {
      ForEach(Array(range.clamped(to: 0..<set.songs.count)), id: \.self) { n in
        if spread && n > range.lowerBound { Spacer(minLength: 4) }
        Link(destination: WidgetLink.setlist(set.id, song: n).url) {
          HStack(spacing: 9) {
            Text("\(n + 1)").font(.value(12, .caption)).foregroundStyle(Theme.secondary).frame(minWidth: 16, alignment: .trailing)
            VStack(alignment: .leading, spacing: 0) {
              Text(set.songs[n].title).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.text)
              Text(set.songs[n].type).font(.caption).foregroundStyle(Theme.secondary)
            }
            .lineLimit(1)
          }
          .accessibilityElement(children: .combine)
        }
      }
    }
  }
}

/// Opens the setlist ready to play. It sends nothing, and says so by not saying Send.
private struct StartLink: View {
  @Environment(\.widgetRenderingMode) private var mode
  let id: String
  var body: some View {
    Link(destination: WidgetLink.start(id).url) {
      Label { Text(w("Start")) } icon: { Image(systemName: "play.fill").imageScale(.small) }
        .labelStyle(TightLabel()).font(.subheadline.weight(.semibold)).lineLimit(1)
        // on a tinted Home Screen every colour becomes the same one: then a light fill, so the word stays readable
        .foregroundStyle(mode == .fullColor ? Theme.onAccent : Color.white)
        .padding(.horizontal, 13).frame(minHeight: 30)
        .background(mode == .fullColor ? Theme.accent : Color.white.opacity(0.2), in: .capsule)
    }
  }
}

/// The song and the next one, while the setlist plays.
private struct PlayingFace: View {
  let playing: WidgetData.Playing
  var body: some View {
    VStack(alignment: .leading, spacing: 2) {
      Eyebrow(text: playing.position, symbol: "play.fill").padding(.bottom, 4)
      Text(playing.title).font(.title(18, .headline)).lineLimit(2).minimumScaleFactor(0.75)
      Text(playing.type).font(.caption).foregroundStyle(Theme.secondary).lineLimit(1)
      Spacer(minLength: 4)
      if !playing.next.isEmpty {
        Text(w("Next")).font(.caption).foregroundStyle(Theme.secondary)
        Text(playing.next).font(.subheadline.weight(.semibold)).lineLimit(1)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    .accessibilityElement(children: .combine)
  }
}

// MARK: the knobs

struct KnobsFace: View {
  let tone: WidgetData.Tone?
  let size: WidgetSize
  /// StandBy: black, seen from a distance.
  var far = false

  var link: WidgetLink { tone == nil ? .find : .tone }

  var body: some View {
    Group {
      if let tone {
        if size == .small { small(tone) } else { medium(tone) }
      } else {
        EmptyFace(eyebrow: (w("Knobs"), "dial.medium"), title: w("No tone open yet"), action: (w("Find a song"), "magnifyingglass"))
      }
    }
    .foregroundStyle(Theme.text)
  }

  private func small(_ tone: WidgetData.Tone) -> some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(tone.title).font(.caption.weight(.semibold)).foregroundStyle(Theme.accentText).lineLimit(1).widgetAccentable()
      if far { Text(tone.type).font(.caption2).foregroundStyle(Theme.secondary).lineLimit(1) }
      let four = Array(tone.knobs.prefix(4))
      Grid(horizontalSpacing: 8, verticalSpacing: 4) {
        ForEach(Array(stride(from: 0, to: four.count, by: 2)), id: \.self) { n in
          GridRow {
            ForEach(four[n..<min(n + 2, four.count)], id: \.label) { WidgetDial(knob: $0) }
          }
        }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
  }

  private func medium(_ tone: WidgetData.Tone) -> some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(tone.title).font(.title(17, .headline)).lineLimit(1).minimumScaleFactor(0.8)
      Text([tone.type, tone.pickup].filter { !$0.isEmpty }.joined(separator: " · "))
        .font(.caption).foregroundStyle(Theme.secondary).lineLimit(1).minimumScaleFactor(0.8)
      HStack(spacing: 8) { ForEach(tone.knobs, id: \.label) { WidgetDial(knob: $0) } }
        .padding(.top, 6)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
  }
}

/// The dial of the app with its value in the middle and its name below.
struct WidgetDial: View {
  let knob: WidgetData.Knob

  var body: some View {
    VStack(spacing: 1) {
      ZStack {
        GeometryReader { space in
          let side = min(space.size.width, space.size.height)
          let line = max(3, side * 0.085)
          let style = StrokeStyle(lineWidth: line, lineCap: .round)
          ZStack {
            arc(1).stroke(Theme.text.opacity(0.18), style: style)
            if knob.value > 0.02 { arc(min(1, knob.value / 10)).stroke(Theme.accent, style: style).widgetAccentable() }
            Text(knob.text).font(.custom("JetBrainsMono-Medium", fixedSize: side * 0.3)).lineLimit(1).minimumScaleFactor(0.5)
              .frame(width: side * 0.7)
          }
          .padding(line / 2)
          .frame(width: side, height: side)
          .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
      }
      Text(knob.label).font(.caption2).foregroundStyle(Theme.secondary).lineLimit(1).minimumScaleFactor(0.6)
    }
    .frame(maxWidth: .infinity)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(knob.label)
    .accessibilityValue(knob.said)
  }

  /// From 7 o'clock to 5 o'clock.
  private func arc(_ part: Double) -> some Shape { Circle().trim(from: 0, to: 0.75 * part).rotation(.degrees(135)) }
}
