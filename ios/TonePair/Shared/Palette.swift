// TonePair's colours and type (DESIGN.md), for the app, its widgets and the Watch app, which is always dark.

import SwiftUI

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
  /// The Live Activity is dark in both appearances: iOS draws its text for the Lock Screen, whatever the background is.
  static let activity = Color(uiColor: ui(0x15171b))
  static let radius: CGFloat = 14

  private static func color(_ dark: UInt32, _ light: UInt32) -> Color {
    #if os(watchOS)
      Color(uiColor: ui(dark))
    #else
      Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? ui(dark) : ui(light) })
    #endif
  }
  private static func ui(_ hex: UInt32) -> UIColor {
    UIColor(red: CGFloat(hex >> 16 & 255) / 255, green: CGFloat(hex >> 8 & 255) / 255, blue: CGFloat(hex & 255) / 255, alpha: 1)
  }
}

extension Font {
  static func title(_ size: CGFloat, _ style: TextStyle) -> Font { .custom("SpaceGrotesk-Bold", size: size, relativeTo: style) }
  static func value(_ size: CGFloat, _ style: TextStyle) -> Font { .custom("JetBrainsMono-Medium", size: size, relativeTo: style) }
}
