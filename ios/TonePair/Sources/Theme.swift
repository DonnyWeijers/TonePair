// Colours, type and the few shapes that are TonePair's own (DESIGN.md). Everything else is the system's.

import SwiftUI
import TonePairCore

enum Theme {
  static let background = color(0x0b0c0e, 0xf6f4ef)
  static let panel = color(0x15171b, 0xffffff)
  static let raised = color(0x1b1e23, 0xefece5)
  static let text = color(0xeceae6, 0x17181b)
  static let secondary = color(0xa2a6ad, 0x5c6068)
  static let line = color(0x262a31, 0xdedad1)
  static let accent = color(0xf2a93b, 0xf2a93b)
  static let onAccent = color(0x1a1206, 0x1a1206)
  static let accentText = color(0xffcf7a, 0x8a5300)
  static let verified = color(0x43d68a, 0x12804a)
  static let failed = color(0xff7a6b, 0xc4321f)
  static let radius: CGFloat = 14

  private static func color(_ dark: UInt32, _ light: UInt32) -> Color {
    Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? ui(dark) : ui(light) })
  }
  private static func ui(_ hex: UInt32) -> UIColor {
    UIColor(red: CGFloat(hex >> 16 & 255) / 255, green: CGFloat(hex >> 8 & 255) / 255, blue: CGFloat(hex & 255) / 255, alpha: 1)
  }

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

extension Font {
  static func title(_ size: CGFloat, _ style: TextStyle) -> Font { .custom("SpaceGrotesk-Bold", size: size, relativeTo: style) }
  static func value(_ size: CGFloat, _ style: TextStyle) -> Font { .custom("JetBrainsMono-Medium", size: size, relativeTo: style) }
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
