// The cover of a song from Apple Music, and the colour it gives the header.

import CoreImage.CIFilterBuiltins
import SwiftUI

@Observable @MainActor
final class Covers {
  struct Cover {
    let image: UIImage
    let tint: Color
  }
  private var known: [String: Cover] = [:]
  @ObservationIgnored private var asked: Set<String> = []

  func cover(_ address: String) -> Cover? { known[address] }

  func load(_ address: String) async {
    guard known[address] == nil, let url = URL(string: address), url.scheme == "https", asked.insert(address).inserted else { return }
    defer { asked.remove(address) }
    guard let (data, _) = try? await URLSession.shared.data(from: url), let image = UIImage(data: data) else { return }
    if known.count > 60 { known.removeAll() }
    known[address] = Cover(image: image, tint: Self.average(image))
  }

  private static func average(_ image: UIImage) -> Color {
    guard let input = CIImage(image: image) else { return Theme.accent }
    let filter = CIFilter.areaAverage()
    filter.inputImage = input
    filter.extent = input.extent
    var pixel = [UInt8](repeating: 0, count: 4)
    guard let output = filter.outputImage else { return Theme.accent }
    CIContext().render(
      output, toBitmap: &pixel, rowBytes: 4, bounds: CGRect(x: 0, y: 0, width: 1, height: 1), format: .RGBA8,
      colorSpace: CGColorSpaceCreateDeviceRGB())
    let (r, g, b) = (Double(pixel[0]) / 255, Double(pixel[1]) / 255, Double(pixel[2]) / 255)
    let high = max(r, g, b)
    // a grey cover gives no colour
    return high - min(r, g, b) < 0.06 ? Theme.accent : Color(red: r / high * 0.9, green: g / high * 0.9, blue: b / high * 0.9)
  }
}

struct CoverImage: View {
  @Environment(AppModel.self) private var model
  let address: String
  let size: CGFloat

  var body: some View {
    ZStack {
      Theme.raised
      if let cover = model.covers.cover(address) {
        Image(uiImage: cover.image).resizable().scaledToFill()
      } else {
        Image(systemName: "music.note").font(.system(size: size * 0.4)).foregroundStyle(Theme.secondary)
      }
    }
    .frame(width: size, height: size)
    .clipShape(.rect(cornerRadius: size > 60 ? 12 : 8))
    .accessibilityHidden(true)
    .task(id: address) { await model.covers.load(address) }
  }
}
