import AppKit
import WebKit

/// The Finder's folder picker, for the page's Add folder: it answers
/// `window.llamaNative.pickFolders()` with the absolute paths chosen, or an
/// empty list when the panel is cancelled. The page's own file inputs only
/// give it names, not the paths the tools need.
@MainActor
final class ChatFolderPicker: NSObject {
  static let messageHandlerName = "llamaFolders"

  private weak var webView: WKWebView?

  init(webView: WKWebView) {
    self.webView = webView
  }

  /// Puts `window.llamaNative.pickFolders` on the page.
  static let script = """
    (() => {
      const handler = window.webkit?.messageHandlers?.\(messageHandlerName);
      if (!handler) return;
      window.llamaNative = Object.assign(window.llamaNative ?? {}, {
        pickFolders: () => handler.postMessage({ type: 'pick' })
      });
    })();
    """

  private func pick() async -> [String] {
    let panel = NSOpenPanel()
    panel.canChooseDirectories = true
    panel.canChooseFiles = false
    panel.canCreateDirectories = true
    panel.allowsMultipleSelection = true
    panel.prompt = "Add"
    panel.message = "Choose the folders the chat works in."

    let response: NSApplication.ModalResponse
    if let window = webView?.window {
      response = await panel.beginSheetModal(for: window)
    } else {
      response = panel.runModal()
    }
    guard response == .OK else { return [] }
    return panel.urls.map { $0.standardizedFileURL.path }
  }
}

extension ChatFolderPicker: WKScriptMessageHandlerWithReply {
  func userContentController(
    _ userContentController: WKUserContentController, didReceive message: WKScriptMessage
  ) async -> (Any?, String?) {
    guard message.frameInfo.isMainFrame, message.webView === webView,
      let body = message.body as? [String: Any], body["type"] as? String == "pick"
    else { return (nil, nil) }
    return (await pick(), nil)
  }
}
