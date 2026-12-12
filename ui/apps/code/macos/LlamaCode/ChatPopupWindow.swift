import AppKit
import WebKit

/// A popup the chat page opens with `window.open` and a size -- the sign-in
/// window of an MCP server or Hugging Face -- shown in the app rather than
/// the browser. The sign-in hands its result back on a `BroadcastChannel`
/// from a callback page on the WebUI's origin, which only reaches the chat
/// from the same web session: from the default browser it never arrived. So
/// the popup gets a window here, on the configuration WebKit passes for it,
/// which keeps the session and the opener; it closes when the page calls
/// `window.close()`, as the callback does once it is done.
@MainActor
final class ChatPopupWindow: NSObject {
  let webView: WKWebView
  private let window: NSWindow
  private var titleObservation: NSKeyValueObservation?
  private let onClose: (ChatPopupWindow) -> Void

  private static let defaultSize = NSSize(width: 520, height: 720)

  init(
    configuration: WKWebViewConfiguration, features: WKWindowFeatures, over parent: NSWindow?,
    onClose: @escaping (ChatPopupWindow) -> Void
  ) {
    let size = NSSize(
      width: features.width.map { CGFloat($0.doubleValue) } ?? Self.defaultSize.width,
      height: features.height.map { CGFloat($0.doubleValue) } ?? Self.defaultSize.height)
    window = NSWindow(
      contentRect: NSRect(origin: .zero, size: size),
      styleMask: [.titled, .closable, .miniaturizable, .resizable],
      backing: .buffered,
      defer: false)
    webView = WKWebView(frame: .zero, configuration: configuration)
    self.onClose = onClose
    super.init()

    window.isReleasedWhenClosed = false
    window.delegate = self
    window.contentView = webView
    webView.uiDelegate = self
    webView.navigationDelegate = self
    titleObservation = webView.observe(\.title) { [weak self] webView, _ in
      MainActor.assumeIsolated {
        self?.window.title = webView.title.flatMap { $0.isEmpty ? nil : $0 } ?? "Sign In"
      }
    }

    if let parent {
      let frame = parent.frame
      window.setFrameOrigin(NSPoint(
        x: frame.midX - size.width / 2, y: frame.midY - size.height / 2))
    } else {
      window.center()
    }
    window.makeKeyAndOrderFront(nil)
  }

  func close() {
    window.close()
  }
}

extension ChatPopupWindow: NSWindowDelegate {
  func windowWillClose(_ notification: Notification) {
    titleObservation = nil
    webView.uiDelegate = nil
    webView.navigationDelegate = nil
    onClose(self)
  }
}

extension ChatPopupWindow: WKUIDelegate {
  func webViewDidClose(_ webView: WKWebView) {
    window.close()
  }

  /// A sign-in page's own new windows (its terms, a help link) go to the
  /// browser: one popup in the app is enough.
  func webView(
    _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
    for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures
  ) -> WKWebView? {
    if let url = navigationAction.request.url, url.scheme == "http" || url.scheme == "https" {
      NSWorkspace.shared.open(url)
    }
    return nil
  }
}

extension ChatPopupWindow: WKNavigationDelegate {
  /// Web pages load here, wherever the sign-in goes; anything else (a
  /// `mailto:`, an app's own scheme) is left to macOS.
  func webView(
    _ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
    decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void
  ) {
    guard let url = navigationAction.request.url, let scheme = url.scheme?.lowercased() else {
      decisionHandler(.allow)
      return
    }
    if ["http", "https", "about", "blob", "data"].contains(scheme) {
      decisionHandler(.allow)
    } else {
      NSWorkspace.shared.open(url)
      decisionHandler(.cancel)
    }
  }
}
