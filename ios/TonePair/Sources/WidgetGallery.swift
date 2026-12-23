// Every widget in every state on one screen, for the screenshots of the checks (`-screen widgets` and `widgets-more`, Shots.swift).

#if DEBUG
  import SwiftUI
  import TonePairWidgetData
  import WidgetKit

  struct WidgetGallery: View {
    @Environment(AppModel.self) private var model
    @Environment(\.horizontalSizeClass) private var width
    private var data: WidgetData { model.widgetData }
    private var more: Bool { UserDefaults.standard.string(forKey: "screen") == "widgets-more" }

    var body: some View {
      ScrollView {
        VStack(spacing: 12) { if more { knobs } else { setlists } }.padding(.vertical, 8).frame(maxWidth: .infinity)
      }
      .background(Color.gray.opacity(0.35))
    }

    @ViewBuilder private var setlists: some View {
      HStack(spacing: 12) {
        frame(.small) { SetlistFace(data: data, chosen: nil, size: .small) }
        frame(.small) { SetlistFace(data: data.with(playing: playing("ok")), chosen: nil, size: .small) }
      }
      frame(.medium) { SetlistFace(data: data, chosen: nil, size: .medium) }
      if width == .regular { frame(.extraLarge) { SetlistFace(data: data, chosen: nil, size: .extraLarge) } }
      frame(.large) { SetlistFace(data: data, chosen: nil, size: .large) }
      HStack(spacing: 12) {
        frame(.small) { SetlistFace(data: .empty, chosen: nil, size: .small) }
        frame(.small, tinted: true) { SetlistFace(data: data, chosen: nil, size: .small) }
      }
      frame(.medium, tinted: true) { SetlistFace(data: data, chosen: nil, size: .medium) }
    }

    @ViewBuilder private var knobs: some View {
      HStack(spacing: 12) {
        frame(.small) { KnobsFace(tone: data.tone, size: .small) }
        frame(.small) { KnobsFace(tone: nil, size: .small) }
      }
      frame(.medium) { KnobsFace(tone: data.tone, size: .medium) }
      HStack(spacing: 12) {
        frame(.small, tinted: true) { KnobsFace(tone: data.tone, size: .small) }
        KnobsFace(tone: data.tone, size: .small, far: true).padding(12).frame(width: 170, height: 170).background(.black).environment(\.colorScheme, .dark)
      }
      ForEach(["ok", "err", ""], id: \.self) { kind in
        PlayingBanner(playing: playing(kind), old: false).background(Theme.activity, in: .rect(cornerRadius: 24)).frame(width: 364)
      }
      PlayingSmall(playing: playing(""), old: true).frame(width: 190).background(.black, in: .rect(cornerRadius: 20)).environment(\.colorScheme, .dark)
    }

    private func playing(_ kind: String) -> WidgetData.Playing {
      let songs = data.setlists.first?.songs ?? []
      let song = songs.dropFirst(2).first
      return .init(
        id: data.setlists.first?.id ?? "", name: data.setlists.first?.name ?? "", n: 3, total: songs.count, position: t("play.pos", ["n": 3, "total": songs.count]),
        title: song?.title ?? "", type: song?.type ?? "", next: songs.dropFirst(3).first?.title ?? "",
        result: .init(kind: kind, text: kind == "ok" ? t("app.playSent") : kind == "err" ? t("app.playPartly") : ""))
    }

    private func frame<V: View>(_ size: WidgetSize, tinted: Bool = false, @ViewBuilder _ face: () -> V) -> some View {
      face()
        .padding(16)
        .frame(width: size == .small ? 170 : size == .extraLarge ? 700 : 364, height: size == .small || size == .medium ? 170 : 376)
        .background { if tinted { Color(white: 0.12) } else { WidgetBackground() } }
        .clipShape(.rect(cornerRadius: 24))
        .environment(\.widgetRenderingMode, tinted ? .accented : .fullColor)
        .environment(\.colorScheme, tinted ? .dark : scheme)
        .grayscale(tinted ? 1 : 0)
    }
    @Environment(\.colorScheme) private var scheme
  }
#endif
