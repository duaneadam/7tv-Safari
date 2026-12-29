import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

guard CommandLine.arguments.count == 3 else {
    FileHandle.standardError.write(
        Data("Usage: generate-app-icon.swift <source-1024.png> <AppIcon.appiconset>\n".utf8)
    )
    exit(64)
}

let sourceURL = URL(fileURLWithPath: CommandLine.arguments[1])
let iconSet = URL(fileURLWithPath: CommandLine.arguments[2], isDirectory: true)

guard
    let imageSource = CGImageSourceCreateWithURL(sourceURL as CFURL, nil),
    let masterImage = CGImageSourceCreateImageAtIndex(imageSource, 0, nil)
else {
    FileHandle.standardError.write(Data("error: could not read PNG at \(sourceURL.path)\n".utf8))
    exit(1)
}

guard masterImage.width == 1024 && masterImage.height == 1024 else {
    FileHandle.standardError.write(
        Data("error: expected 1024x1024 source PNG, got \(masterImage.width)x\(masterImage.height)\n".utf8)
    )
    exit(1)
}

let sRGB = CGColorSpace(name: CGColorSpace.sRGB)!

func writeResizedPNG(_ image: CGImage, pixels: Int, to url: URL) {
    let context = CGContext(
        data: nil,
        width: pixels,
        height: pixels,
        bitsPerComponent: 8,
        bytesPerRow: 0,
        space: sRGB,
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    )!
    context.interpolationQuality = .high
    context.draw(image, in: CGRect(x: 0, y: 0, width: pixels, height: pixels))
    let destination = CGImageDestinationCreateWithURL(
        url as CFURL, UTType.png.identifier as CFString, 1, nil
    )!
    CGImageDestinationAddImage(destination, context.makeImage()!, nil)
    guard CGImageDestinationFinalize(destination) else {
        fatalError("Could not write \(url.path)")
    }
}

let parentDir = iconSet.deletingLastPathComponent()
let fm = FileManager.default
try fm.createDirectory(at: parentDir, withIntermediateDirectories: true)
let stagingDir = parentDir.appendingPathComponent(
    ".\(iconSet.lastPathComponent).tmp-\(ProcessInfo.processInfo.processIdentifier)",
    isDirectory: true
)
try? fm.removeItem(at: stagingDir)
try fm.createDirectory(at: stagingDir, withIntermediateDirectories: true)
defer { try? fm.removeItem(at: stagingDir) }

var images: [[String: String]] = []
for points in [16, 32, 128, 256, 512] {
    for scale in [1, 2] {
        let pixels = points * scale
        let filename = "icon_\(points)x\(points)\(scale == 2 ? "@2x" : "").png"
        let destinationURL = stagingDir.appendingPathComponent(filename)
        if pixels == 1024 {
            try fm.copyItem(at: sourceURL, to: destinationURL)
        } else {
            writeResizedPNG(masterImage, pixels: pixels, to: destinationURL)
        }
        images.append([
            "filename": filename,
            "idiom": "mac",
            "scale": "\(scale)x",
            "size": "\(points)x\(points)",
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
