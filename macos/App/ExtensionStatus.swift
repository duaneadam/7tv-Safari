import SafariServices

enum ExtensionStatus: Equatable {
    case checking
    case enabled
    case disabled
    case error(String)
}

@MainActor
final class ExtensionMonitor: ObservableObject {
    @Published private(set) var status = ExtensionStatus.checking
    private var refreshTask: Task<Void, Never>?

    func refresh() {
        refreshTask?.cancel()
        refreshTask = Task {
            let latest = await Self.queryStatus()
            if !Task.isCancelled {
                status = latest
            }
        }
    }

    func openSafariSettings() {
        Task {
            do {
                try await SFSafariApplication.showPreferencesForExtension(
                    withIdentifier: AppInfo.extensionBundleIdentifier
                )
            } catch {
                status = .error(Self.message(for: error))
            }
        }
    }

    private static func queryStatus() async -> ExtensionStatus {
        do {
            let state = try await SFSafariExtensionManager.stateOfSafariExtension(
                withIdentifier: AppInfo.extensionBundleIdentifier
            )
            return state.isEnabled ? .enabled : .disabled
        } catch {
            return .error(message(for: error))
        }
    }

    private static func message(for error: Error) -> String {
        let error = error as NSError
        if error.domain == SFErrorDomain, error.code == SFErrorCode.noExtensionFound.rawValue {
            return "Safari can't find the extension. Move this app to your Applications folder, delete any other copies, then quit and reopen Safari."
        }
        return error.localizedDescription
    }
}
