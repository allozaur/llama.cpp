import AppKit
import os.log
import SwiftUI

/// Llama Code: its web app (ui/apps/code) in a window of its own, served from the app
/// (see `LocalServer`) and chatting through the Llama app's server (see `LlamaHost`).
@main
struct LlamaCodeApp: App {
  @NSApplicationDelegateAdaptor(AppDelegate.self) var appDelegate

  var body: some Scene {
    // The chat window is AppKit's (`ChatWindowController`); this only brings the standard menus.
    Settings {
      EmptyView()
    }
    .commands {
      CommandGroup(replacing: .appSettings) {}
    }
  }
}

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
  /// Set while waiting on Llama, so a second Dock click doesn't wait twice.
  private var isOpening = false

  func applicationDidFinishLaunching(_ notification: Notification) {
    DockIcon.start()
    openChat()
  }

  func applicationWillTerminate(_ notification: Notification) {
    ToolServer.shared.stop()
  }

  /// A Dock click with the window closed opens it again.
  func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows: Bool) -> Bool {
    if !hasVisibleWindows { openChat() }
    return false
  }

  /// Opens the chat once Llama's server answers, starting Llama first if it isn't running.
  private func openChat() {
    guard !isOpening else { return }
    isOpening = true
    Task {
      defer { isOpening = false }
      let isLlamaUp = LlamaHost.isRunning ? true : await LlamaHost.launch()
      guard isLlamaUp else {
        showLlamaMissing()
        return
      }
      guard await LlamaHost.waitForServer() else { return showServerUnavailable() }
      // the tools are Llama Code's own: without them the chat still works, so a failure only logs
      do {
        try await ToolServer.shared.start()
      } catch {
        Logger(subsystem: Logging.subsystem, category: "App").error(
          "tools unavailable: \(error.localizedDescription)")
      }
      do {
        try await LocalServer.shared.start()
      } catch {
        return showLocalServerFailed(error)
      }
      ChatWindowController.shared.open(LocalServer.pageURL)
    }
  }

  private func showLlamaMissing() {
    let alert = NSAlert()
    alert.messageText = "Llama Code needs Llama"
    alert.informativeText = "Llama Code chats with the models the Llama app runs. Install Llama, then open Llama Code again."
    alert.addButton(withTitle: "Get Llama")
    alert.addButton(withTitle: "Quit")
    if alert.runModal() == .alertFirstButtonReturn {
      NSWorkspace.shared.open(LlamaHost.downloadURL)
    }
    NSApp.terminate(nil)
  }

  private func showLocalServerFailed(_ error: Error) {
    let alert = NSAlert()
    alert.messageText = "Llama Code couldn't start"
    alert.informativeText =
      "It serves its window on port \(LocalServer.port), which another app may be using. \(error.localizedDescription)"
    alert.addButton(withTitle: "Quit")
    alert.runModal()
    NSApp.terminate(nil)
  }

  private func showServerUnavailable() {
    let alert = NSAlert()
    alert.messageText = "Llama's server isn't answering"
    alert.informativeText = "Check that Llama is running, then try again."
    alert.addButton(withTitle: "Try Again")
    alert.addButton(withTitle: "Cancel")
    if alert.runModal() == .alertFirstButtonReturn {
      DispatchQueue.main.async { self.openChat() }
    }
  }
}
