import Speech
import AVFoundation
import Foundation

@main struct MacTranscribe {
    static func main() async throws {
        let args = CommandLine.arguments
        guard args.count == 3, let locale = await SpeechTranscriber.supportedLocale(
            equivalentTo: Locale(identifier: args[2])
        ) else { return }
        let transcriber = SpeechTranscriber(locale: locale, preset: .transcription)
        if let assets = try await AssetInventory.assetInstallationRequest(supporting: [transcriber]) {
            try await assets.downloadAndInstall()
        }
        let file = try AVAudioFile(forReading: URL(fileURLWithPath: args[1]))
        let analyzer = SpeechAnalyzer(modules: [transcriber])
        try await analyzer.start(inputAudioFile: file, finishAfterFile: true)
        for try await result in transcriber.results where result.isFinal {
            print(String(result.text.characters))
        }
    }
}
