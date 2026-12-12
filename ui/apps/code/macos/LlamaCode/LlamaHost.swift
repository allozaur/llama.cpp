import AppKit

/// The Llama app, whose server Llama Code chats through.
@MainActor
enum LlamaHost {
  #if DEBUG
    nonisolated static let bundleIdentifier = "app.llama.Llama.dev"
  #else
    nonisolated static let bundleIdentifier = "app.llama.Llama"
  #endif

  static let downloadURL = URL(string: "https://github.com/ggml-org/Llama-macOS/releases")!

  /// Llama's port: the one set in its Settings, else its default
  /// (`UserSettings.serverPort` and `LlamaServer.defaultPort` in Llama). Read on each request
  /// `LocalServer` relays, so a port changed in Llama applies without a relaunch.
  nonisolated static var port: Int {
    let value = UserDefaults(suiteName: bundleIdentifier)?.integer(forKey: "serverPort") ?? 0
    return (1024...65535).contains(value) ? value : 9931
  }

  static var url: URL { URL(string: "http://localhost:\(port)/")! }

  static var isRunning: Bool {
    !NSRunningApplication.runningApplications(withBundleIdentifier: bundleIdentifier).isEmpty
  }

  /// Starts Llama without bringing it forward; false if it isn't installed or won't start.
  static func launch() async -> Bool {
    guard let appURL = NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundleIdentifier)
    else { return false }
    let configuration = NSWorkspace.OpenConfiguration()
    configuration.activates = false
    configuration.addsToRecentItems = false
    // tells Llama the launch is for its server, so it doesn't open its menu as on a click
    configuration.arguments = ["--launched-for-server"]
    return (try? await NSWorkspace.shared.openApplication(at: appURL, configuration: configuration)) != nil
  }

  /// Waits for the server to answer, as it does once Llama has started it.
  static func waitForServer(timeout: Duration = .seconds(60)) async -> Bool {
    let deadline = ContinuousClock.now + timeout
    while ContinuousClock.now < deadline {
      var request = URLRequest(url: url.appending(path: "health"))
      request.timeoutInterval = 1
      if (try? await URLSession.shared.data(for: request)) != nil { return true }
      try? await Task.sleep(for: .milliseconds(500))
    }
    return false
  }
}
