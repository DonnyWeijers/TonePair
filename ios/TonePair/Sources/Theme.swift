// The few shapes that are TonePair's own (DESIGN.md); the colours and type are in Shared/Palette.swift. Everything else is the system's.

import SwiftUI
import TonePairCore

extension Theme {
  /// The large titles of the system's navigation bar in our own type.
  @MainActor static func setUp() {
    let bar = UINavigationBar.appearance()
    if let font = UIFont(name: "SpaceGrotesk-Bold", size: 34) {
      bar.largeTitleTextAttributes = [.font: UIFontMetrics(forTextStyle: .largeTitle).scaledFont(for: font, maximumPointSize: 52)]
    }
  }
}

extension String {
  /// With a capital, for a name that the shared texts use in the middle of a sentence ("any amp").
  var sentence: String { prefix(1).uppercased() + dropFirst() }
  /// Without its first sentence when the line above already says that.
  func after(_ title: String) -> String {
    hasPrefix(title + ". ") ? String(dropFirst(title.count + 2)) : self
  }
}

extension View {
  /// A card on the background.
  func card(_ padding: CGFloat = 12) -> some View {
    self.padding(padding)
      .frame(maxWidth: .infinity, alignment: .leading)
      .background(Theme.panel, in: .rect(cornerRadius: Theme.radius))
      .overlay(RoundedRectangle(cornerRadius: Theme.radius).strokeBorder(Theme.line))
  }

  /// A list on our background, with our panels as rows.
  func themedList() -> some View {
    scrollContentBackground(.hidden).background(Theme.background)
  }
}

/// The one main action of a screen.
struct MainButtonStyle: ButtonStyle {
  @Environment(\.isEnabled) private var enabled
  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .font(.headline)
      .multilineTextAlignment(.center)
      .foregroundStyle(enabled ? Theme.onAccent : Theme.secondary)
      .padding(.horizontal, 16).padding(.vertical, 8)
      .frame(maxWidth: .infinity, minHeight: 52)
      .background(enabled ? Theme.accent : Theme.raised, in: .rect(cornerRadius: Theme.radius))
      .opacity(configuration.isPressed ? 0.75 : 1)
      .contentShape(.rect(cornerRadius: Theme.radius))
  }
}

struct SecondButtonStyle: ButtonStyle {
  @Environment(\.isEnabled) private var enabled
  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .font(.body.weight(.semibold))
      .multilineTextAlignment(.center)
      .foregroundStyle(enabled ? Theme.text : Theme.secondary)
      .padding(.horizontal, 12).padding(.vertical, 8)
      .frame(maxWidth: .infinity, minHeight: 48)
      .background(Theme.panel, in: .rect(cornerRadius: Theme.radius))
      .overlay(RoundedRectangle(cornerRadius: Theme.radius).strokeBorder(Theme.line))
      .opacity(configuration.isPressed ? 0.7 : 1)
      .contentShape(.rect(cornerRadius: Theme.radius))
  }
}

/// A button of only a few words or a symbol. The room around it is part of the button: a frame outside a button does not take taps.
struct SmallButtonStyle: ButtonStyle {
  var alignment = Alignment.center
  var color: Color?
  @Environment(\.isEnabled) private var enabled
  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .foregroundStyle(color.map(AnyShapeStyle.init) ?? (configuration.role == .destructive ? AnyShapeStyle(Theme.failed) : AnyShapeStyle(.tint)))
      .frame(minWidth: 44, minHeight: 44, alignment: alignment)
      .contentShape(.rect)
      .opacity(!enabled ? 0.4 : configuration.isPressed ? 0.6 : 1)
  }
}

extension ButtonStyle where Self == SmallButtonStyle {
  static func small(_ alignment: Alignment = .center, color: Color? = nil) -> SmallButtonStyle { .init(alignment: alignment, color: color) }
}
extension ButtonStyle where Self == MainButtonStyle { static var main: MainButtonStyle { .init() } }
extension ButtonStyle where Self == SecondButtonStyle { static var second: SecondButtonStyle { .init() } }

/// A status line: a symbol and words, never colour alone.
struct StatusLine: View {
  let status: Status
  var body: some View {
    if !status.text.isEmpty {
      Label {
        Text(status.text).foregroundStyle(status.kind == "err" ? Theme.failed : Theme.secondary)
      } icon: {
        Image(systemName: status.kind == "err" ? "exclamationmark.triangle" : status.kind == "ok" ? "checkmark" : "info.circle")
          .foregroundStyle(status.kind == "err" ? Theme.failed : status.kind == "ok" ? Theme.verified : Theme.secondary)
          .accessibilityHidden(true)
      }
      .font(.footnote)
      .frame(maxWidth: .infinity, alignment: .leading)
      .accessibilityElement(children: .combine)
    }
  }
}

@MainActor
enum Haptics {
  private static let tick = UISelectionFeedbackGenerator()
  static func step() { tick.selectionChanged() }
  /// The end of a send, and nothing else.
  static func sent(_ state: String) {
    switch state {
    case "verified": UINotificationFeedbackGenerator().notificationOccurred(.success)
    case "unconfirmed": UINotificationFeedbackGenerator().notificationOccurred(.warning)
    case "lost", "stopped": UINotificationFeedbackGenerator().notificationOccurred(.error)
    default: break
    }
  }
}
