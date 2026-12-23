// The two questions of a first visit: the device and the guitar. Both can be skipped and changed later.

import SwiftUI
import TonePairCore

struct FirstRunView: View {
  @Environment(AppModel.self) private var model
  @State private var step = 1
  @State private var device = ""
  @State private var guitar = ""

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 16) {
        HStack(spacing: 6) {
          Capsule().fill(Theme.accent).frame(height: 4)
          Capsule().fill(step == 2 ? Theme.accent : Theme.line).frame(height: 4)
          Button(t("first.skip")) { finish(skip: true) }.buttonStyle(.small(.leading)).padding(.leading, 8)
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel(t("first.step", ["n": step]))
        VStack(alignment: .leading, spacing: 4) {
          Text(t(step == 1 ? "first.device" : "first.guitar")).font(.title(28, .title)).accessibilityAddTraits(.isHeader)
          Text(t(step == 1 ? "first.deviceSub" : "first.guitarSub")).foregroundStyle(Theme.secondary)
        }
        VStack(spacing: 0) {
          if step == 1 {
            ForEach(model.devices) { x in
              if x != model.devices.first { Divider() }
              Choice(title: x.name.sentence, note: x.blurb, chosen: device == x.id) { device = x.id }
            }
          } else if let types = model.guitars?.types {
            ForEach(types) { x in
              if x != types.first { Divider() }
              Choice(title: x.name, note: x.blurb, chosen: guitar == x.id) { guitar = x.id }
            }
          }
        }
        .background(Theme.panel)
        .clipShape(.rect(cornerRadius: Theme.radius))
        .overlay(RoundedRectangle(cornerRadius: Theme.radius).strokeBorder(Theme.line))
      }
      .padding(16)
      .frame(maxWidth: 560)
      .frame(maxWidth: .infinity)
    }
    .background(Theme.background)
    .safeAreaInset(edge: .bottom, spacing: 0) {
      VStack(spacing: 10) {
        Button(t(step == 1 ? "first.next" : "first.go")) { if step == 1 { step = 2 } else { finish(skip: false) } }.buttonStyle(.main)
        Text(t("first.later")).font(.footnote).foregroundStyle(Theme.secondary).multilineTextAlignment(.center)
      }
      .frame(maxWidth: 528)
      .padding(16)
      .frame(maxWidth: .infinity)
      .background(.bar)
    }
    .foregroundStyle(Theme.text)
    .tint(Theme.accentText)
    .interactiveDismissDisabled()
    .onAppear {
      device = model.device?.id ?? "kemper"
      guitar = model.guitars?.chosen ?? ""
    }
  }

  private func finish(skip: Bool) {
    model.act("onboarded", skip ? [:] : ["device": device, "guitar": guitar])
    model.tab = .find
    model.firstRun = false
  }
}

/// A row with a name, one line of what it can do and a mark when it is chosen.
struct Choice: View {
  let title: String
  var note = ""
  let chosen: Bool
  let choose: () -> Void

  var body: some View {
    Button(action: choose) {
      HStack(spacing: 12) {
        VStack(alignment: .leading, spacing: 2) {
          Text(title).font(.body.weight(.semibold)).foregroundStyle(Theme.text)
          if !note.isEmpty { Text(note).font(.subheadline).foregroundStyle(Theme.secondary) }
        }
        .multilineTextAlignment(.leading)
        Spacer(minLength: 8)
        Image(systemName: chosen ? "largecircle.fill.circle" : "circle").font(.title2).foregroundStyle(chosen ? Theme.accentText : Theme.secondary).accessibilityHidden(true)
      }
      .padding(14)
      .frame(maxWidth: .infinity, minHeight: 60, alignment: .leading)
      .background(chosen ? Theme.accent.opacity(0.16) : .clear)
      .contentShape(.rect)
    }
    .buttonStyle(.plain)
    .accessibilityElement(children: .combine)
    .accessibilityAddTraits(chosen ? [.isButton, .isSelected] : .isButton)
  }
}
