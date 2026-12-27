import AppKit
import SwiftUI

final class AppDelegate: NSObject, NSApplicationDelegate {
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        true
    }
}

@main
struct SevenTVSafariApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate

    var body: some Scene {
        Window(AppInfo.displayName, id: "main") {
            ContentView()
        }
        .windowResizability(.contentSize)
    }
}

enum AppInfo {
    static let displayName = Bundle.main.object(forInfoDictionaryKey: "CFBundleDisplayName") as! String
    static let shortVersion = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as! String
    static let buildNumber = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as! String
    static let versionLabel = "v\(shortVersion) (\(buildNumber))"
    static let extensionBundleIdentifier = "\(Bundle.main.bundleIdentifier!).Extension"
    static let privacyPolicyURL = URL(string: "https://github.com/duaneadam/7tv-Safari/blob/main/PRIVACY.md")!
}
