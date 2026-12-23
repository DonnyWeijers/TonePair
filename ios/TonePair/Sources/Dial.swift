// The knob of TonePair: drag up or down (or sideways) to turn, tap the value to type it, double-tap for the starting value. For VoiceOver
// it is adjustable. From the first accessibility text size on, KnobRow takes its place.

import SwiftUI
import TonePairCore

struct Dial: View {
  let knob: ToneView.Knob
  var size: CGFloat = 52
  let turn: (Double) -> Void
  let reset: () -> Void
  let type: () -> Void

  @Environment(\.accessibilityReduceMotion) private var still
  @State private var from: Double?
  @GestureState private var held = false

  var body: some View {
    VStack(spacing: 4) {
      DialFace(value: knob.value)
        .frame(width: size, height: size)
        .animation(from != nil || still ? nil : .spring(duration: 0.6, bounce: 0.25), value: knob.value)
        .contentShape(.rect)
        .onTapGesture(count: 2, perform: reset)
        .gesture(
          DragGesture(minimumDistance: 6)
            .updating($held) { _, held, _ in held = true }
            .onChanged { drag in
              let start = from ?? knob.value
              if from == nil { from = start }
              let moved = Double(drag.translation.width - drag.translation.height)
              let value = min(10.0, max(0.0, start + moved / 16))
              let step = (value * 10).rounded() / 10
              guard step != knob.value else { return }
              Haptics.step()
              turn(step)
            }
            .onEnded { _ in from = nil }
        )
        .onChange(of: held) { if !held { from = nil } }
      Button(action: type) {
        Text(knob.text).font(.value(16, .callout)).foregroundStyle(Theme.accentText).lineLimit(1).minimumScaleFactor(0.6)
      }
      .buttonStyle(.plain)
      Text(knob.label).font(.caption).foregroundStyle(Theme.secondary).lineLimit(1).minimumScaleFactor(0.5)
    }
    .frame(maxWidth: .infinity)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(knob.label)
    .accessibilityValue(knob.text)
    .accessibilityAdjustableAction { turn(stepped(knob.value, $0 == .increment ? 0.5 : -0.5)) }
    .accessibilityAction(named: t("app.typeValue"), type)
    .accessibilityAction(named: t("app.startValue"), reset)
  }
}

func stepped(_ value: Double, _ by: Double) -> Double { min(10, max(0, ((value + by) * 10).rounded() / 10)) }

struct DialFace: View, @preconcurrency Animatable {
  var value: Double
  var animatableData: Double {
    get { value }
    set { value = newValue }
  }

  var body: some View {
    Canvas { context, size in
      let width = max(3, size.width * 0.075)
      let middle = CGPoint(x: size.width / 2, y: size.height / 2)
      let radius = size.width / 2 - width / 2
      // from 7 o'clock to 5 o'clock
      let end = 135 + 270 * min(1.04, max(0, value / 10))
      func arc(_ to: Double) -> Path {
        Path { $0.addArc(center: middle, radius: radius, startAngle: .degrees(135), endAngle: .degrees(to), clockwise: false) }
      }
      let stroke = StrokeStyle(lineWidth: width, lineCap: .round)
      context.stroke(arc(405), with: .color(Theme.line), style: stroke)
      if value > 0.02 { context.stroke(arc(end), with: .color(Theme.accent), style: stroke) }
      let face = Path(ellipseIn: CGRect(x: middle.x, y: middle.y, width: 0, height: 0).insetBy(dx: -radius * 0.68, dy: -radius * 0.68))
      context.fill(face, with: .color(Theme.raised))
      context.stroke(face, with: .color(Theme.line), lineWidth: 1)
      let angle = Angle.degrees(end).radians
      var hand = Path()
      hand.move(to: CGPoint(x: middle.x + cos(angle) * radius * 0.12, y: middle.y + sin(angle) * radius * 0.12))
      hand.addLine(to: CGPoint(x: middle.x + cos(angle) * radius * 0.52, y: middle.y + sin(angle) * radius * 0.52))
      context.stroke(hand, with: .color(Theme.text), style: StrokeStyle(lineWidth: max(2, width * 0.7), lineCap: .round))
    }
    .accessibilityHidden(true)
  }
}

/// A knob as a row with minus and plus, for large text.
struct KnobRow: View {
  let knob: ToneView.Knob
  let turn: (Double) -> Void
  let type: () -> Void

  var body: some View {
    ViewThatFits(in: .horizontal) {
      HStack(spacing: 8) {
        name
        Spacer(minLength: 8)
        buttons
      }
      VStack(alignment: .leading, spacing: 8) {
        name
        buttons
      }
    }
    .padding(.vertical, 8)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(knob.label)
    .accessibilityValue(knob.text)
    .accessibilityAdjustableAction { turn(stepped(knob.value, $0 == .increment ? 0.5 : -0.5)) }
    .accessibilityAction(named: t("app.typeValue"), type)
  }

  private var name: some View { Text(knob.label).foregroundStyle(Theme.text).lineLimit(1) }
  private var buttons: some View {
    HStack(spacing: 12) {
      button("minus", -0.1)
      Button(knob.text, action: type).buttonStyle(.plain).font(.value(17, .body)).foregroundStyle(Theme.accentText).lineLimit(1)
      button("plus", 0.1)
    }
  }
  private func button(_ symbol: String, _ by: Double) -> some View {
    Button {
      turn(stepped(knob.value, by))
    } label: {
      Image(systemName: symbol).frame(width: 48, height: 48).background(Theme.raised, in: .circle).overlay(Circle().strokeBorder(Theme.line))
    }
    .buttonStyle(.plain)
    .buttonRepeatBehavior(.enabled)
  }
}

/// A knob in a block's panel.
struct KnobSlider: View {
  let knob: ToneView.Knob
  let turn: (Double) -> Void
  let type: () -> Void
  @Environment(\.dynamicTypeSize) private var size

  var body: some View {
    if size.isAccessibilitySize {
      KnobRow(knob: knob, turn: turn, type: type)
    } else {
      HStack(spacing: 12) {
        Text(knob.label).font(.subheadline).frame(width: 96, alignment: .leading).lineLimit(2).minimumScaleFactor(0.8).accessibilityHidden(true)
        Slider(value: Binding { knob.value } set: { let v = ($0 * 10).rounded() / 10; if v != knob.value { turn(v) } }, in: 0...10)
          .tint(Theme.accent)
          .accessibilityLabel(knob.label)
          .accessibilityValue(knob.text)
        Button(knob.text, action: type).buttonStyle(.plain).font(.value(16, .callout)).foregroundStyle(Theme.accentText)
          .frame(minWidth: 44, minHeight: 44, alignment: .trailing)
      }
    }
  }
}
