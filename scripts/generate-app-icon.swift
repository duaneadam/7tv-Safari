import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

let sRGB = CGColorSpace(name: CGColorSpace.sRGB)!
let canvasSize: CGFloat = 1024

func color(_ hex: UInt32, alpha: CGFloat = 1) -> CGColor {
    let channel = { (shift: UInt32) in CGFloat((hex >> shift) & 0xFF) / 255 }
    return CGColor(colorSpace: sRGB, components: [channel(16), channel(8), channel(0), alpha])!
}

let ground = color(0x171717)
let accent = color(0x29B6F6)
let green = color(0x46DC64)
let amber = color(0xDCAA32)
let hairline = color(0xFFFFFF, alpha: 0.1)

func squircle(in rect: CGRect) -> CGPath {
    let path = CGMutablePath()
    let exponent = 2.0 / 5.0
    for step in 0..<720 {
        let angle = Double(step) / 720 * 2 * .pi
        let x = copysign(pow(abs(cos(angle)), exponent), cos(angle))
        let y = copysign(pow(abs(sin(angle)), exponent), sin(angle))
        let point = CGPoint(x: rect.midX + x * rect.width / 2, y: rect.midY + y * rect.height / 2)
        if step == 0 { path.move(to: point) } else { path.addLine(to: point) }
    }
    path.closeSubpath()
    return path
}

func drawTile(in context: CGContext) {
    // Apple's macOS icon grid puts an 824-point tile in the 1024-point canvas.
    let tile = squircle(in: CGRect(x: 100, y: 100, width: 824, height: 824))
    context.addPath(tile)
    context.setFillColor(ground)
    context.fillPath()

    context.saveGState()
    context.addPath(tile)
    context.clip()
    context.addPath(tile)
    context.setStrokeColor(hairline)
    context.setLineWidth(12)
    context.strokePath()
    context.restoreGState()
}

func drawChatBubble(in context: CGContext) {
    context.setFillColor(accent)
    context.addPath(CGPath(
        roundedRect: CGRect(x: 252, y: 362, width: 520, height: 420),
        cornerWidth: 120, cornerHeight: 120, transform: nil
    ))
    context.fillPath()
    context.move(to: CGPoint(x: 330, y: 420))
    context.addLine(to: CGPoint(x: 330, y: 246))
    context.addLine(to: CGPoint(x: 510, y: 380))
    context.closePath()
    context.fillPath()
}

func drawEmoteFace(in context: CGContext) {
    context.setFillColor(ground)
    for x in [398.0, 562.0] {
        context.addPath(CGPath(
            roundedRect: CGRect(x: x, y: 588, width: 64, height: 100),
            cornerWidth: 32, cornerHeight: 32, transform: nil
        ))
    }
    context.fillPath()
    context.setStrokeColor(ground)
    context.setLineWidth(44)
    context.setLineCap(.round)
    context.addArc(
        center: CGPoint(x: 512, y: 556), radius: 104,
        startAngle: .pi * 1.13, endAngle: .pi * 1.87, clockwise: false
    )
    context.strokePath()
}

func drawReactionDots(in context: CGContext) {
    for (center, radius, fill) in [
        (CGPoint(x: 742, y: 398), 84.0, green),
        (CGPoint(x: 606, y: 284), 52.0, amber),
    ] {
        for (fill, radius) in [(ground, radius + 26), (fill, radius)] {
            context.setFillColor(fill)
            context.fillEllipse(in: CGRect(
                x: center.x - radius, y: center.y - radius, width: radius * 2, height: radius * 2
            ))
        }
    }
}

func drawIcon(in context: CGContext) {
    drawTile(in: context)
    drawChatBubble(in: context)
    drawEmoteFace(in: context)
    drawReactionDots(in: context)
}

func writePNG(pixels: Int, to url: URL) {
    let context = CGContext(
        data: nil, width: pixels, height: pixels, bitsPerComponent: 8, bytesPerRow: 0,
        space: sRGB, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    )!
    context.scaleBy(x: CGFloat(pixels) / canvasSize, y: CGFloat(pixels) / canvasSize)
    drawIcon(in: context)
    let destination = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil)!
    CGImageDestinationAddImage(destination, context.makeImage()!, nil)
    guard CGImageDestinationFinalize(destination) else {
        fatalError("Could not write \(url.path)")
    }
}

guard CommandLine.arguments.count == 2 else {
    FileHandle.standardError.write(Data("Usage: generate-app-icon.swift <AppIcon.appiconset>\n".utf8))
    exit(64)
}
let iconSet = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
let parentDir = iconSet.deletingLastPathComponent()
let fm = FileManager.default
try fm.createDirectory(at: parentDir, withIntermediateDirectories: true)
let stagingDir = parentDir.appendingPathComponent(".\(iconSet.lastPathComponent).tmp-\(ProcessInfo.processInfo.processIdentifier)", isDirectory: true)
try? fm.removeItem(at: stagingDir)
try fm.createDirectory(at: stagingDir, withIntermediateDirectories: true)
defer { try? fm.removeItem(at: stagingDir) }

var images: [[String: String]] = []
for points in [16, 32, 128, 256, 512] {
    for scale in [1, 2] {
        let filename = "icon_\(points)x\(points)\(scale == 2 ? "@2x" : "").png"
        writePNG(pixels: points * scale, to: stagingDir.appendingPathComponent(filename))
        images.append([
            "filename": filename, "idiom": "mac", "scale": "\(scale)x", "size": "\(points)x\(points)",
        ])
    }
}

let contents: [String: Any] = ["images": images, "info": ["author": "xcode", "version": 1]]
let json = try JSONSerialization.data(withJSONObject: contents, options: [.prettyPrinted, .sortedKeys])
try json.write(to: stagingDir.appendingPathComponent("Contents.json"), options: .atomic)

if fm.fileExists(atPath: iconSet.path) {
    _ = try fm.replaceItemAt(iconSet, withItemAt: stagingDir)
} else {
    try fm.moveItem(at: stagingDir, to: iconSet)
}
