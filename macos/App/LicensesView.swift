import SwiftUI

private enum LegalDocument: String, CaseIterable, Identifiable {
    case notice = "NOTICE"
    case license = "LICENSE.md"

    var id: Self { self }

    var title: String {
        switch self {
        case .notice: "Attribution"
        case .license: "License"
        }
    }

    var text: String {
        guard let url = Bundle.main.url(forResource: rawValue, withExtension: nil),
              let text = try? String(contentsOf: url, encoding: .utf8)
        else { return "\(rawValue) is missing from this copy of the app." }
        return text
    }
}

struct LicensesView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var document = LegalDocument.notice

    var body: some View {
        VStack(spacing: 12) {
            Picker("Document", selection: $document) {
                ForEach(LegalDocument.allCases) { Text($0.title).tag($0) }
            }
            .pickerStyle(.segmented)
            .labelsHidden()
            ScrollView {
                Text(document.text)
                    .font(.system(.subheadline, design: .monospaced))
                    .textSelection(.enabled)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(12)
            }
            .id(document)
            .background(Color(nsColor: .textBackgroundColor))
            HStack {
                Spacer()
                Button("Done") { dismiss() }
                    .keyboardShortcut(.defaultAction)
            }
        }
        .padding(16)
        .frame(width: 700, height: 520)
    }
}
