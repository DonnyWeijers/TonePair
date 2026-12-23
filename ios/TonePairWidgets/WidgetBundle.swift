// TonePair's widgets, Live Activity and control. They show what the app stored and open the app at the right place: this extension
// has no script, no device code and no network, so it cannot send anything (test/unit/widgets.test.ts, ios/mac-check.sh).

import ActivityKit
import AppIntents
import SwiftUI
import TonePairWidgetData
import WidgetKit

@main
struct TonePairWidgets: WidgetBundle {
  var body: some Widget {
    SetlistWidget()
    KnobsWidget()
    PlayingWidget()
    HearControl()
  }
}

struct Entry: TimelineEntry {
  let date: Date
  let data: WidgetData
  var chosen: String?
}

enum Stored {
  /// The moments at which a widget changes by itself: now, and when a setlist that plays is not believed any more.
  static func entries(_ chosen: String? = nil) -> [Entry] {
    let now = Date()
    guard let file = WidgetFile.read(Shared.folder) else { return [Entry(date: now, data: .empty, chosen: chosen)] }
    let first = Entry(date: now, data: file.data(at: now), chosen: chosen)
    guard first.data.playing != nil else { return [first] }
    return [first, Entry(date: file.playingEnds, data: file.data(at: file.playingEnds), chosen: chosen)]
  }
  /// In the gallery: the player's own, or an example.
  static func preview(_ has: (WidgetData) -> Bool) -> WidgetData { WidgetFile.read(Shared.folder).map(\.data).flatMap { has($0) ? $0 : nil } ?? .sample }
}

extension WidgetFamily {
  var size: WidgetSize {
    switch self {
    case .systemMedium: .medium
    case .systemLarge: .large
    case .systemExtraLarge: .extraLarge
    default: .small
    }
  }
}

// MARK: a setlist

struct SetlistEntity: AppEntity {
  let id: String
  let name: String
  static let typeDisplayRepresentation = TypeDisplayRepresentation(name: LocalizedStringResource("Setlist", table: "Widgets"))
  static let defaultQuery = SetlistQuery()
  var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }
}

struct SetlistQuery: EntityQuery {
  private var all: [SetlistEntity] { (WidgetFile.read(Shared.folder)?.data.setlists ?? []).map { SetlistEntity(id: $0.id, name: $0.name) } }
  func entities(for ids: [String]) async throws -> [SetlistEntity] { all.filter { ids.contains($0.id) } }
  func suggestedEntities() async throws -> [SetlistEntity] { all }
}

struct ChooseSetlist: WidgetConfigurationIntent {
  static let title = LocalizedStringResource("Choose a setlist", table: "Widgets")
  @Parameter(title: LocalizedStringResource("Setlist", table: "Widgets"))
  var setlist: SetlistEntity?
}

struct SetlistProvider: AppIntentTimelineProvider {
  func placeholder(in context: Context) -> Entry { Entry(date: .now, data: .sample) }
  func snapshot(for choice: ChooseSetlist, in context: Context) async -> Entry {
    context.isPreview ? Entry(date: .now, data: Stored.preview { !$0.setlists.isEmpty }, chosen: choice.setlist?.id) : Stored.entries(choice.setlist?.id)[0]
  }
  func timeline(for choice: ChooseSetlist, in context: Context) async -> Timeline<Entry> {
    Timeline(entries: Stored.entries(choice.setlist?.id), policy: .never)
  }
}

struct SetlistWidget: Widget {
  var body: some WidgetConfiguration {
    AppIntentConfiguration(kind: "setlist", intent: ChooseSetlist.self, provider: SetlistProvider()) { SetlistEntry(entry: $0) }
      .configurationDisplayName(Text("A setlist", tableName: "Widgets"))
      .description(Text("Your setlist one tap away. Without a choice it shows the one you played last.", tableName: "Widgets"))
      .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .systemExtraLarge])
  }
}

private struct SetlistEntry: View {
  @Environment(\.widgetFamily) private var family
  let entry: Entry
  var body: some View {
    let face = SetlistFace(data: entry.data, chosen: entry.chosen, size: family.size)
    face.widgetURL(face.link.url).containerBackground(for: .widget) { WidgetBackground() }
  }
}

// MARK: the knobs

struct KnobsProvider: TimelineProvider {
  func placeholder(in context: Context) -> Entry { Entry(date: .now, data: .sample) }
  func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
    completion(context.isPreview ? Entry(date: .now, data: Stored.preview { $0.tone != nil }) : Stored.entries()[0])
  }
  func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
    completion(Timeline(entries: [Stored.entries()[0]], policy: .never))
  }
}

struct KnobsWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "knobs", provider: KnobsProvider()) { KnobsEntry(entry: $0) }
      .configurationDisplayName(Text("The knobs of your last tone", tableName: "Widgets"))
      .description(Text("The values to turn to on your amp, also in StandBy.", tableName: "Widgets"))
      .supportedFamilies([.systemSmall, .systemMedium])
  }
}

private struct KnobsEntry: View {
  @Environment(\.widgetFamily) private var family
  @Environment(\.widgetRenderingMode) private var mode
  @Environment(\.showsWidgetContainerBackground) private var background
  let entry: Entry
  var body: some View {
    // without a background in its own colours: StandBy
    let face = KnobsFace(tone: entry.data.tone, size: family.size, far: !background && mode != .accented)
    face.widgetURL(face.link.url).containerBackground(for: .widget) { WidgetBackground() }
  }
}

// MARK: the setlist that plays

struct PlayingWidget: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: PlayingAttributes.self) { context in
      PlayingContent(playing: context.state, old: context.isStale)
        .activityBackgroundTint(Theme.activity).widgetURL(WidgetLink.playing.url)
    } dynamicIsland: { context in
      let playing = context.state
      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          Text(playing.position).font(.caption.weight(.semibold)).foregroundStyle(Theme.accentText).lineLimit(1).padding(.leading, 4)
        }
        DynamicIslandExpandedRegion(.trailing) {
          Text(playing.name).font(.caption).foregroundStyle(Theme.secondary).lineLimit(1).padding(.trailing, 4)
        }
        DynamicIslandExpandedRegion(.bottom) {
          VStack(alignment: .leading, spacing: 2) {
            Text(playing.title).font(.title(20, .title3)).lineLimit(1).minimumScaleFactor(0.7)
            HStack {
              Text(playing.type).font(.footnote).foregroundStyle(Theme.secondary).lineLimit(1)
              Spacer(minLength: 8)
              ResultLine(result: playing.result, old: context.isStale)
            }
            if !playing.next.isEmpty { Text(w("Next: \(playing.next)")).font(.footnote).foregroundStyle(Theme.secondary).lineLimit(1) }
          }
          .foregroundStyle(Theme.text)
          .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 4)
        }
      } compactLeading: {
        Image(systemName: "music.note.list").foregroundStyle(Theme.accentText)
      } compactTrailing: {
        Text("\(playing.n)/\(playing.total)").font(.value(13, .caption)).foregroundStyle(Theme.accentText).accessibilityLabel(playing.position)
      } minimal: {
        Text("\(playing.n)").font(.value(13, .caption)).foregroundStyle(Theme.accentText).accessibilityLabel(playing.position)
      }
      .widgetURL(WidgetLink.playing.url)
    }
    .supplementalActivityFamilies([.small]) // the Smart Stack of an Apple Watch
  }
}

private struct PlayingContent: View {
  @Environment(\.activityFamily) private var family
  let playing: WidgetData.Playing
  let old: Bool
  var body: some View {
    if family == .small { PlayingSmall(playing: playing, old: old) } else { PlayingBanner(playing: playing, old: old) }
  }
}

// MARK: hear which song is playing

struct HearControl: ControlWidget {
  var body: some ControlWidgetConfiguration {
    StaticControlConfiguration(kind: "hear") {
      ControlWidgetButton(action: HearSongIntent()) {
        Label { Text("Hear the song", tableName: "Widgets") } icon: { Image(systemName: "ear") }
      }
      .tint(Theme.accent)
    }
    .displayName(LocalizedStringResource("Hear which song is playing", table: "Widgets"))
    .description(LocalizedStringResource("Opens TonePair and listens for the song.", table: "Widgets"))
  }
}
