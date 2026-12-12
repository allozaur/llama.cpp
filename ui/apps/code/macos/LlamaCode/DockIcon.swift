import AppKit

/// The Dock icon while the app runs: the Llama icon on the sky at this hour. Ten key skies
/// (`DayCycle.json`) turn into one another through the day; the bundle's own icon is the midnight
/// sky, shown while the app is not running. A port of the drawing in llama-code's identity preview.
@MainActor
enum DockIcon {
  private static var timer: Timer?

  /// Draws the icon now and again every few minutes, as the sky moves on.
  static func start() {
    guard timer == nil, DayCycle.bundled != nil else { return }
    update()
    timer = Timer.scheduledTimer(withTimeInterval: 5 * 60, repeats: true) { _ in
      MainActor.assumeIsolated { update() }
    }
  }

  private static func update() {
    guard let cycle = DayCycle.bundled else { return }
    NSApp.applicationIconImage = image(of: cycle.sky(at: hourNow()))
  }

  private static func hourNow() -> Double {
    let parts = Calendar.current.dateComponents([.hour, .minute, .second], from: Date())
    return Double(parts.hour ?? 0) + Double(parts.minute ?? 0) / 60 + Double(parts.second ?? 0) / 3600
  }

  // MARK: Drawing

  /// The macOS icon grid's 1024 canvas: the tile is 824 wide at (100, 100).
  private static let canvas = 1024
  private static let tileOrigin: CGFloat = 100
  private static let tileSize: CGFloat = 824
  /// Where the 600-wide Llama icon sits on the canvas.
  private static let markOffset = CGPoint(x: 229.599, y: 221.293)
  private static let markScale: CGFloat = 0.92288
  /// A light's opacity at its centre, halfway out and at its edge.
  private static let lightFalloff: [CGFloat] = [1, 0.42, 0]

  private static let tilePath = SVGPath.parse("M383.414 100.000L640.586 100.000C722.194 100.000 762.997 100.000 799.795 112.144L806.922 113.888C854.879 131.344 892.656 169.121 910.112 217.078L911.856 224.205C924.000 261.003 924.000 301.806 924.000 383.414L924.000 640.586C924.000 722.194 924.000 762.997 911.856 799.795L910.112 806.922C892.656 854.879 854.879 892.656 806.922 910.112L799.795 911.856C762.997 924.000 722.194 924.000 640.586 924.000L383.414 924.000C301.806 924.000 261.003 924.000 224.205 911.856L217.078 910.112C169.121 892.656 131.344 854.879 113.888 806.922L112.144 799.795C100.000 762.997 100.000 722.194 100.000 640.586L100.000 383.414C100.000 301.806 100.000 261.003 112.144 224.205L113.888 217.078C131.344 169.121 169.121 131.344 217.078 113.888L224.205 112.144C261.003 100.000 301.806 100.000 383.414 100.000Z")
  private static let rimPath = SVGPath.parse("M382.941 100.750L641.059 100.750C722.315 100.750 762.942 100.750 799.581 112.841L806.677 114.578C854.427 131.958 892.042 169.573 909.422 217.323L911.159 224.419C923.250 261.058 923.250 301.685 923.250 382.941L923.250 641.059C923.250 722.315 923.250 762.942 911.159 799.581L909.422 806.677C892.042 854.427 854.427 892.042 806.677 909.422L799.581 911.159C762.942 923.250 722.315 923.250 641.059 923.250L382.941 923.250C301.685 923.250 261.058 923.250 224.419 911.159L217.323 909.422C169.573 892.042 131.958 854.427 114.578 806.677L112.841 799.581C100.750 762.942 100.750 722.315 100.750 641.059L100.750 382.941C100.750 301.685 100.750 261.058 112.841 224.419L114.578 217.323C131.958 169.573 169.573 131.958 217.323 114.578L224.419 112.841C261.058 100.750 301.685 100.750 382.941 100.750Z")
  private static let markPath: CGPath = {
    let path = CGMutablePath()
    for d in ["M600 392L504.249 558L504.137 557.929C487.252 584.069 458.193 600 426.864 600H120L240 392H600Z", "M240 392H0L199.602 46.0254C216.032 17.5463 246.411 3.25756e-05 279.29 0H466.154L240 392Z"] {
      path.addPath(SVGPath.parse(d))
    }
    return path
  }()

  static func image(of sky: DayCycle.Sky) -> NSImage {
    let srgb = CGColorSpace(name: CGColorSpace.sRGB)!
    guard
      let context = CGContext(
        data: nil, width: canvas, height: canvas, bitsPerComponent: 8, bytesPerRow: 0, space: srgb,
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
    else { return NSApp.applicationIconImage }

    // SVG's coordinates: y runs down
    context.translateBy(x: 0, y: CGFloat(canvas))
    context.scaleBy(x: 1, y: -1)

    context.saveGState()
    context.addPath(tilePath)
    context.clip()

    // the sky, top to bottom across the tile
    let gradient = CGGradient(
      colorsSpace: srgb, colors: sky.stops.map(\.cgColor) as CFArray,
      locations: sky.offsets.map { CGFloat($0) })!
    context.drawLinearGradient(
      gradient, start: CGPoint(x: 0, y: tileOrigin), end: CGPoint(x: 0, y: tileOrigin + tileSize), options: [])

    // its three lights: soft ellipses placed in the tile's box
    for light in sky.lights where light.opacity > 0 {
      let colours = lightFalloff.map { light.colour.cgColor(opacity: light.opacity * $0) }
      let glow = CGGradient(colorsSpace: srgb, colors: colours as CFArray, locations: [0, 0.5, 1])!
      context.saveGState()
      context.translateBy(x: tileOrigin + light.cx * tileSize, y: tileOrigin + light.cy * tileSize)
      context.scaleBy(x: light.rx * tileSize, y: light.ry * tileSize)
      context.drawRadialGradient(
        glow, startCenter: .zero, startRadius: 0, endCenter: .zero, endRadius: 1, options: [])
      context.restoreGState()
    }
    context.restoreGState()

    // a hairline rim: white on a dark sky, black on a light one
    context.addPath(rimPath)
    context.setLineWidth(1.5)
    context.setStrokeColor(sky.isInk ? CGColor(gray: 0, alpha: 0.07) : CGColor(gray: 1, alpha: 0.1))
    context.strokePath()

    context.saveGState()
    context.translateBy(x: markOffset.x, y: markOffset.y)
    context.scaleBy(x: markScale, y: markScale)
    context.addPath(markPath)
    context.setFillColor(sky.mark.cgColor)
    context.fillPath()
    context.restoreGState()

    guard let image = context.makeImage() else { return NSApp.applicationIconImage }
    return NSImage(cgImage: image, size: NSSize(width: canvas, height: canvas))
  }
}

/// The day as data: the hours, the key sky at each, and every key sky's gradient and lights.
struct DayCycle: Decodable {
  struct Key: Decodable {
    let hour: Double
    let sky: String
  }

  struct Light: Decodable {
    let cx, cy, rx, ry: CGFloat
    let colour: Colour
    let opacity: CGFloat
  }

  struct KeySky: Decodable {
    let icon: String
    let stops: [Colour]
    let lights: [Light]
  }

  /// A sky as drawn: two key skies mixed.
  struct Sky {
    let offsets: [Double]
    let stops: [Colour]
    let lights: [Light]
    let isInk: Bool
    let mark: Colour
  }

  let offsets: [Double]
  let day: [Key]
  let skies: [String: KeySky]
  let ink: Colour
  let paper: Colour

  static let bundled: DayCycle? = {
    guard let url = Bundle.main.url(forResource: "DayCycle", withExtension: "json"),
      let data = try? Data(contentsOf: url)
    else { return nil }
    return try? JSONDecoder().decode(DayCycle.self, from: data)
  }()

  /// The sky at an hour (0 to 24): the two key skies around it, mixed in OKLab with an eased step.
  func sky(at hour: Double) -> Sky {
    var index = 0
    while index < day.count - 2 && hour >= day[index + 1].hour { index += 1 }
    let from = day[index], to = day[index + 1]
    let a = skies[from.sky]!, b = skies[to.sky]!
    var t = min(1, max(0, (hour - from.hour) / (to.hour - from.hour)))
    t = from.sky == to.sky ? 0 : t * t * (3 - 2 * t)

    let stops = zip(a.stops, b.stops).map { $0.mixed(with: $1, t) }
    let lights = zip(a.lights, b.lights).map { l, m in
      Light(
        cx: l.cx.mixed(with: m.cx, t), cy: l.cy.mixed(with: m.cy, t),
        rx: l.rx.mixed(with: m.rx, t), ry: l.ry.mixed(with: m.ry, t),
        colour: l.colour.mixed(with: m.colour, t), opacity: l.opacity.mixed(with: m.opacity, t))
    }
    // each key sky has its icon colour; between an ink sky and a paper one, whichever stands out
    // more against the sky behind the mark (they are level at a luminance of 0.186)
    let behind = stops[3...6].map(\.luminance).reduce(0, +) / 4
    let isInk = a.icon == b.icon ? a.icon == "ink" : behind > 0.186
    return Sky(offsets: offsets, stops: stops, lights: lights, isInk: isInk, mark: isInk ? ink : paper)
  }
}

/// A colour kept in OKLab, so a sky turning into the next keeps its lightness and never greys out.
struct Colour: Decodable {
  let lab: (l: Double, a: Double, b: Double)

  init(lab: (l: Double, a: Double, b: Double)) {
    self.lab = lab
  }

  init(from decoder: Decoder) throws {
    let hex = try decoder.singleValueContainer().decode(String.self)
    guard hex.count == 7, let value = UInt32(hex.dropFirst(), radix: 16) else {
      throw DecodingError.dataCorrupted(.init(codingPath: decoder.codingPath, debugDescription: "Not a colour: \(hex)"))
    }
    let linear = [value >> 16, value >> 8, value].map { channel -> Double in
      let c = Double(channel & 0xFF) / 255
      return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4)
    }
    let l = cbrt(0.4122214708 * linear[0] + 0.5363325363 * linear[1] + 0.0514459929 * linear[2])
    let m = cbrt(0.2119034982 * linear[0] + 0.6806995451 * linear[1] + 0.1073969566 * linear[2])
    let s = cbrt(0.0883024619 * linear[0] + 0.2817188376 * linear[1] + 0.6299787005 * linear[2])
    lab = (
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
    )
  }

  /// Linear sRGB, clamped.
  var linear: [Double] {
    let l = pow(lab.l + 0.3963377774 * lab.a + 0.2158037573 * lab.b, 3)
    let m = pow(lab.l - 0.1055613458 * lab.a - 0.0638541728 * lab.b, 3)
    let s = pow(lab.l - 0.0894841775 * lab.a - 1.291485548 * lab.b, 3)
    return [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ].map { min(1, max(0, $0)) }
  }

  var luminance: Double {
    let c = linear
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  }

  var cgColor: CGColor { cgColor(opacity: 1) }

  func cgColor(opacity: CGFloat) -> CGColor {
    let c = linear.map { CGFloat($0 <= 0.0031308 ? 12.92 * $0 : 1.055 * pow($0, 1 / 2.4) - 0.055) }
    return CGColor(srgbRed: c[0], green: c[1], blue: c[2], alpha: opacity)
  }

  func mixed(with other: Colour, _ t: Double) -> Colour {
    Colour(lab: (lab.l.mixed(with: other.lab.l, t), lab.a.mixed(with: other.lab.a, t), lab.b.mixed(with: other.lab.b, t)))
  }
}

extension BinaryFloatingPoint {
  fileprivate func mixed(with other: Self, _ t: Double) -> Self {
    self + (other - self) * Self(t)
  }
}

/// Reads the absolute M, L, H, V, C and Z commands of an SVG path, which is all the icon uses.
private enum SVGPath {
  static func parse(_ d: String) -> CGPath {
    let path = CGMutablePath()
    let scanner = Scanner(string: d)
    scanner.charactersToBeSkipped = CharacterSet(charactersIn: " ,\n")
    var command: Character = "M"
    var current = CGPoint.zero
    func number() -> CGFloat { CGFloat(scanner.scanDouble() ?? 0) }
    func point() -> CGPoint { CGPoint(x: number(), y: number()) }

    while !scanner.isAtEnd {
      if let letter = scanner.scanCharacter(), "MLHVCZ".contains(letter) {
        command = letter
      } else {
        scanner.currentIndex = d.index(before: scanner.currentIndex)
      }
      switch command {
      case "M":
        current = point()
        path.move(to: current)
        command = "L"
      case "L":
        current = point()
        path.addLine(to: current)
      case "H":
        current.x = number()
        path.addLine(to: current)
      case "V":
        current.y = number()
        path.addLine(to: current)
      case "C":
        let c1 = point(), c2 = point()
        current = point()
        path.addCurve(to: current, control1: c1, control2: c2)
      case "Z":
        path.closeSubpath()
      default:
        return path
      }
    }
    return path
  }
}
