import AppKit
import SwiftUI

/// Llama Code: Llama's chat in a window of its own, served by the Llama app's
/// server rather than one of its own (see `LlamaHost`).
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
    openChat()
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
      if await LlamaHost.waitForServer() {
        ChatWindowController.shared.open(LlamaHost.url)
      } else {
        showServerUnavailable()
      }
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
