// What a widget shows in the gallery while the player has no setlist or tone yet.

extension WidgetData {
  public static let sample = WidgetData(
    setlists: [
      Setlist(
        id: "sample", name: "Setlist", count: "",
        songs: [
          Song(title: "Sultans of Swing", type: "Clean"), Song(title: "Back in Black", type: "Rhythm drive"),
          Song(title: "Under the Bridge", type: "Edge of breakup"), Song(title: "Smoke on the Water", type: "Crunch"),
          Song(title: "Little Wing", type: "Edge of breakup"), Song(title: "Enter Sandman", type: "High gain"),
        ])
    ],
    last: "sample", playing: nil,
    tone: Tone(
      title: "Under the Bridge", type: "Edge of breakup", pickup: "",
      knobs: [("Gain", 1.4), ("Bass", 4.7), ("Mid", 5), ("Treble", 6.8), ("Presence", 5.8)].map { name, value in
        let text = "\(Double(value))"
        return Knob(label: name, value: value, text: text, said: text)
      }))
}
