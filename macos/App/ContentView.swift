import SwiftUI

struct ContentView: View {
    @StateObject private var monitor = ExtensionMonitor()
    @State private var isShowingLicenses = false

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            header
            StatusCard(status: monitor.status, refresh: monitor.refresh)
            Button(action: monitor.openSafariSettings) {
                Text("Open Safari Extension Settings").frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.large)
            .keyboardShortcut(.defaultAction)
            SetupGuide()
            Divider()
            footer
        }
        .padding(24)
        .frame(width: 460)
        .fixedSize(horizontal: false, vertical: true)
        .onAppear(perform: monitor.refresh)
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in
            monitor.refresh()
        }
        .sheet(isPresented: $isShowingLicenses) {
            LicensesView()
        }
    }

    private var header: some View {
        HStack(spacing: 14) {
            Image(nsImage: NSApplication.shared.applicationIconImage)
                .resizable()
                .frame(width: 64, height: 64)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text(AppInfo.displayName)
                        .font(.title2.weight(.semibold))
                    Text(AppInfo.versionLabel)
                        .font(.caption.monospacedDigit())
                        .foregroundStyle(.secondary)
                }
                Text("7TV, FrankerFaceZ, and BetterTTV emotes in Twitch chat")
                    .foregroundStyle(.secondary)
            }
        }
    }

    private var footer: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Free, with no ads, accounts, or purchases. This app and its extension don't collect any data.")
            Text("Unofficial port. Not affiliated with or endorsed by SEVENTV SARL, Twitch, FrankerFaceZ, or BetterTTV.")
                .foregroundStyle(.secondary)
            HStack(spacing: 16) {
                Button("Licenses & Attribution") {
                    isShowingLicenses = true
                }
                Link("Privacy Policy", destination: AppInfo.privacyPolicyURL)
            }
        }
        .font(.callout)
        .fixedSize(horizontal: false, vertical: true)
    }
}

private struct StatusCard: View {
    let status: ExtensionStatus
    let refresh: () -> Void

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            Image(systemName: appearance.symbol)
                .foregroundStyle(appearance.color)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(appearance.title).font(.headline)
                Text(appearance.detail)
                    .font(.callout)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 8)
            Button("Refresh", action: refresh)
        }
        .padding(12)
        .background(.quaternary.opacity(0.5), in: RoundedRectangle(cornerRadius: 8))
    }

    private var appearance: (symbol: String, color: Color, title: String, detail: String) {
        switch status {
        case .checking:
            ("ellipsis.circle", .secondary, "Checking Safari", "Asking Safari for the extension's status.")
        case .enabled:
            ("checkmark.circle.fill", .green, "Extension is on", "Open a Twitch channel to use it.")
        case .disabled:
            ("exclamationmark.circle.fill", .orange, "Extension is off", "Turn it on in Safari's extension settings.")
        case .error(let message):
            ("xmark.octagon.fill", .red, "Safari reported a problem", message)
        }
    }
}

private struct SetupGuide: View {
    private let steps = [
        "In Safari's settings, select Extensions and turn on \(AppInfo.displayName).",
        "Open a channel on twitch.tv. When Safari asks, allow the extension on that website.",
        "Reload the page, then click the emote button in the chat box to open the emote menu.",
    ]

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Set up on Twitch").font(.headline)
            ForEach(Array(steps.enumerated()), id: \.offset) { index, step in
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text("\(index + 1).")
                        .monospacedDigit()
                        .foregroundStyle(.secondary)
                    Text(step).fixedSize(horizontal: false, vertical: true)
                }
                .accessibilityElement(children: .combine)
            }
            Text("Requires Safari 18 or later.")
                .font(.callout)
                .foregroundStyle(.secondary)
        }
    }
}
