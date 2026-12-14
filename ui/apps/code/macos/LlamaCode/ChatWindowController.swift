import AppKit
import WebKit
import os.log

/// The web app in the app's window, served by the app itself (see `LocalServer`),
/// whose fixed origin keeps the chat history (IndexedDB, keyed by origin).
///
/// A WebUI that supports it gets the window's title bar, as in a Chrome
/// install (see `ChatTitlebar`); one that doesn't gets a standard title bar.
@MainActor
final class ChatWindowController: NSObject, NSWindowDelegate {
  static let shared = ChatWindowController()

  private nonisolated static let logger = Logger(subsystem: Logging.subsystem, category: "ChatWindow")

  private var window: NSWindow?
  private var webView: ChatWebView?
  private var titleObservation: NSKeyValueObservation?
  private var urlObservation: NSKeyValueObservation?
  /// Keeps the window buttons placed for the title bar style.
  private var buttonLayout: WindowButtonLayout?
  /// Where each download in flight is being saved, to reveal it once done.
  private var downloadDestinations: [ObjectIdentifier: URL] = [:]
  /// Set when the page failed to load (the server still starting, say), so
  /// the next Open chat loads it again instead of only showing the error.
  private var needsReload = false
  /// Records the microphone for the page (see `ChatMicrophone`).
  private var microphone: ChatMicrophone?
  /// Sign-in popups the page has open (see `ChatPopupWindow`).
  private var popups: [ChatPopupWindow] = []
  /// Whether the page has a reply or a tool call in flight (see `activityScript`).
  private var isPageBusy = false
  /// Set while the window is closed but its page is kept running, hidden, for a busy chat.
  private var isKeptForRun = false

  /// The host every in-window URL of the page is rewritten to.
  private static let host = LocalServer.host

  /// The name the window's frame is saved under, across openings and launches.
  private static let frameName = "ChatWindow"

  /// The last page's background color, which a new window fills with until
  /// its page draws: an empty web view would otherwise paint white, which
  /// flashed before a dark WebUI came in.
  private static let pageBackgroundKey = "chatWindowPageBackground"
  private static var lastPageBackground: NSColor {
    guard let rgb = UserDefaults.standard.array(forKey: pageBackgroundKey) as? [Double], rgb.count == 3
    else { return .windowBackgroundColor }
    return NSColor(srgbRed: rgb[0] / 255, green: rgb[1] / 255, blue: rgb[2] / 255, alpha: 1)
  }

  /// Whether the last page shown had the title bar layout, so the next window
  /// opens in that style straight away instead of switching once the page
  /// has loaded. Off until a page has said so: a standard title bar is right
  /// for any page, while the window buttons would sit over one without the
  /// layout.
  /// The route the window last showed, its path and `#` fragment, which a window opened on the
  /// page's bare address goes back to: the app reopens where it was left. Saved as it changes, so a
  /// quit or a crash keeps it too. A cache, like `lastPageOverlaid`.
  private static let lastRouteKey = "chatWindowLastRoute"

  private static let titlebarOverlaidKey = "chatWindowTitlebarOverlaid"
  private static var lastPageOverlaid: Bool {
    get { UserDefaults.standard.bool(forKey: titlebarOverlaidKey) }
    set { UserDefaults.standard.set(newValue, forKey: titlebarOverlaidKey) }
  }

  /// Shows `url` (a WebUI link) in the chat window, creating it if needed.
  ///
  /// Mirrors the Safari web app: a bare origin ("Open chat") brings an open
  /// window forward on whatever it shows, while a link with a query (a model
  /// to select, a captured prompt) navigates, so the WebUI reads the same
  /// query a browser visit would. A page that failed to load is loaded again
  /// either way, as a fresh browser tab would.
  func open(_ url: URL) {
    guard var components = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return }
    components.host = Self.host
    guard let target = components.url else { return }

    if let webView, window != nil {
      isKeptForRun = false
      if components.query != nil || needsReload {
        webView.load(URLRequest(url: target))
      }
    } else {
      makeWindow().load(URLRequest(url: Self.restoringLastRoute(target)))
    }

    window?.makeKeyAndOrderFront(nil)
    NSApp.activate(ignoringOtherApps: true)
  }

  private func makeWindow() -> WKWebView {
    // The window comes first: the page's title bar script needs its metrics.
    let window = NSWindow(
      contentRect: NSRect(x: 0, y: 0, width: 1100, height: 760),
      styleMask: [.titled, .closable, .miniaturizable, .resizable],
      backing: .buffered,
      defer: false
    )
    window.title = "Llama Code"
    window.contentMinSize = NSSize(width: 480, height: 400)
    window.isReleasedWhenClosed = false
    window.delegate = self
    let buttonLayout = WindowButtonLayout(window: window)
    self.buttonLayout = buttonLayout

    let configuration = WKWebViewConfiguration()
    // The default store persists, so conversations (kept in the page's
    // IndexedDB) survive closing the window and relaunching the app.
    configuration.websiteDataStore = .default()
    configuration.preferences.isElementFullscreenEnabled = true
    // The microphone's audio context starts once the app's recording is
    // ready, after the click that asked for it has passed.
    configuration.mediaTypesRequiringUserActionForPlayback = []
    let contentController = configuration.userContentController
    contentController.addUserScript(WKUserScript(
      source: ChatTitlebar.script(
        metrics: buttonLayout?.metrics ?? ChatTitlebar.Metrics(x: 80, height: ChatTitlebar.height)),
      injectionTime: .atDocumentStart,
      forMainFrameOnly: true
    ))
    contentController.addUserScript(WKUserScript(
      source: ChatMicrophone.script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    contentController.addUserScript(WKUserScript(
      source: ChatFolderPicker.script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    contentController.addUserScript(WKUserScript(
      source: Self.activityScript, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    // Retained by the content controller until `windowWillClose` removes it.
    contentController.add(self, name: ChatTitlebar.messageHandlerName)

    let webView = ChatWebView(frame: .zero, configuration: configuration)
    let microphone = ChatMicrophone(webView: webView)
    contentController.addScriptMessageHandler(
      microphone, contentWorld: .page, name: ChatMicrophone.messageHandlerName)
    self.microphone = microphone
    contentController.addScriptMessageHandler(
      ChatFolderPicker(webView: webView), contentWorld: .page, name: ChatFolderPicker.messageHandlerName)
    webView.navigationDelegate = self
    webView.uiDelegate = self
    webView.allowsBackForwardNavigationGestures = true
    webView.allowsMagnification = true
    #if DEBUG
      webView.isInspectable = true
    #endif

    // The window's color shows until the page draws, instead of white.
    webView.setValue(false, forKey: "drawsBackground")
    window.backgroundColor = Self.lastPageBackground
    window.contentView = webView
    window.center()

    // The page names the conversation in its title; fall back to the app's
    // name while it loads. Hidden while the page has the title bar, but still
    // what the Window menu, Mission Control and the Dock show.
    titleObservation = webView.observe(\.title, options: [.new]) { [weak window] webView, _ in
      MainActor.assumeIsolated {
        let title = webView.title ?? ""
        window?.title = title.isEmpty ? "Chat" : title
      }
    }

    urlObservation = webView.observe(\.url, options: [.new]) { [weak self] webView, _ in
      MainActor.assumeIsolated {
        guard let url = webView.url, self?.isWebUI(url) == true,
          let components = URLComponents(url: url, resolvingAgainstBaseURL: false)
        else { return }
        UserDefaults.standard.set(
          ["path": components.path, "fragment": components.fragment].compactMapValues { $0 },
          forKey: Self.lastRouteKey)
      }
    }

    self.webView = webView
    self.window = window
    setTitlebarOverlaid(Self.lastPageOverlaid)
    // The saved frame goes on last, once the title bar style is settled, and
    // wins over the centered default. Autosave keeps it current as the window
    // moves and resizes; `windowWillClose` saves the final frame too.
    window.setFrameUsingName(Self.frameName)
    window.setFrameAutosaveName(Self.frameName)
    return webView
  }

  /// `url`, or the route the window last showed when `url` is the page's bare address: a link that
  /// names a page, a model or a prompt goes where it says.
  private static func restoringLastRoute(_ url: URL) -> URL {
    guard var components = URLComponents(url: url, resolvingAgainstBaseURL: false),
      components.query == nil, components.fragment == nil, ["", "/"].contains(components.path),
      let route = UserDefaults.standard.dictionary(forKey: lastRouteKey) as? [String: String]
    else { return url }
    components.path = route["path"] ?? ""
    components.fragment = route["fragment"]
    return components.url ?? url
  }

  /// Tells the window whether the page is busy: a request other than a GET, or a GET to the
  /// server's `/v1/` routes (a reply rejoined after a drop), in flight, a stream until its body
  /// ends. Quiet for a few seconds counts as idle, so the gap between a reply and the tool call it
  /// asks for doesn't, and so does nothing while the form shows its Stop button: a run waiting on
  /// a permission prompt has nothing in flight.
  private static let activityScript = """
    (() => {
      const handler = window.webkit?.messageHandlers?.\(ChatTitlebar.messageHandlerName);
      if (!handler) return;
      const quietMs = 5000;
      const nativeFetch = window.fetch;
      let running = 0;
      let busy = false;
      let quiet;
      const isRunShown = () =>
        [...document.querySelectorAll('button .sr-only')].some((label) => label.textContent === 'Stop');
      const settle = () => {
        if (running > 0) return;
        if (isRunShown()) {
          quiet = setTimeout(settle, 2000);
        } else {
          report(false);
        }
      };
      const report = (value) => {
        if (value === busy) return;
        busy = value;
        handler.postMessage({ type: 'busy', busy });
      };
      const isTracked = (input, init) => {
        const request = input instanceof Request ? input : null;
        if ((init?.method ?? request?.method ?? 'GET').toUpperCase() !== 'GET') return true;
        const url = new URL(request ? request.url : String(input), location.href);
        return url.origin === location.origin && url.pathname.startsWith('/v1/');
      };
      window.fetch = function (input, init) {
        if (!isTracked(input, init)) return nativeFetch.apply(this, arguments);
        running++;
        clearTimeout(quiet);
        report(true);
        let finished = false;
        const finish = () => {
          if (finished) return;
          finished = true;
          if (--running === 0) quiet = setTimeout(settle, quietMs);
        };
        (init?.signal ?? (input instanceof Request ? input.signal : null))?.addEventListener('abort', finish);
        return nativeFetch.apply(this, arguments).then(
          (response) => {
            if (!response.body || !response.headers.get('content-type')?.includes('event-stream')) {
              finish();
              return response;
            }
            const reader = response.body.getReader();
            const body = new ReadableStream({
              async pull(controller) {
                try {
                  const { done, value } = await reader.read();
                  if (done) {
                    finish();
                    controller.close();
                  } else {
                    controller.enqueue(value);
                  }
                } catch (error) {
                  finish();
                  controller.error(error);
                }
              },
              cancel(reason) {
                finish();
                return reader.cancel(reason);
              }
            });
            const tracked = new Response(body, response);
            Object.defineProperties(tracked, {
              url: { value: response.url },
              redirected: { value: response.redirected }
            });
            return tracked;
          },
          (error) => {
            finish();
            throw error;
          }
        );
      };
    })();
    """

  /// A closed window that was kept for a busy page goes for good once the page is idle.
  private func setPageBusy(_ busy: Bool) {
    isPageBusy = busy
    if !busy, isKeptForRun {
      window?.close()
    }
  }

  /// Saves the window's frame. Autosave can miss the last change -- a window filled to the screen
  /// from the green button was coming back at its earlier size. Not a full screen one, which would
  /// come back as a normal window the size of the screen; autosave still holds the frame from
  /// before full screen.
  private func saveFrame() {
    if let window, !window.styleMask.contains(.fullScreen) {
      window.saveFrame(usingName: Self.frameName)
    }
  }

  /// Gives the title bar to the page, or takes it back.
  private func setTitlebarOverlaid(_ overlaid: Bool) {
    guard let window, let webView else { return }
    if overlaid {
      window.styleMask.insert(.fullSizeContentView)
    } else {
      window.styleMask.remove(.fullSizeContentView)
    }
    window.titlebarAppearsTransparent = overlaid
    window.titleVisibility = overlaid ? .hidden : .visible
    webView.isTitlebarOverlaid = overlaid
    buttonLayout?.isOverlaid = overlaid
    updateTitlebarMetrics()
  }

  /// Hands the page the title bar's current geometry -- the window buttons
  /// leave it in full screen.
  private func updateTitlebarMetrics() {
    guard let webView, let metrics = buttonLayout?.metrics else { return }
    webView.evaluateJavaScript("window.__llamaChatWindow?.setTitlebar(\(metrics.javaScriptArguments))")
  }

  /// Whether `url` is the WebUI itself -- the server's origin on loopback --
  /// as opposed to a link out of it, which belongs in the browser.
  private func isWebUI(_ url: URL) -> Bool {
    guard url.scheme == "http", let host = url.host?.lowercased() else { return false }
    return [Self.host, "localhost"].contains(host) && url.port == LocalServer.pageURL.port
  }

  private static func openExternally(_ url: URL) {
    // Async open: a cold browser start would otherwise block the main thread.
    NSWorkspace.shared.open(url, configuration: NSWorkspace.OpenConfiguration())
  }

  // MARK: - NSWindowDelegate

  func windowDidEnterFullScreen(_ notification: Notification) {
    updateTitlebarMetrics()
  }

  func windowDidExitFullScreen(_ notification: Notification) {
    buttonLayout?.apply()
    updateTitlebarMetrics()
  }

  // AppKit lays the title bar out again at these too, sometimes without a
  // frame change the button layout hears of.
  func windowDidEndLiveResize(_ notification: Notification) {
    buttonLayout?.apply()
  }

  func windowDidBecomeKey(_ notification: Notification) {
    buttonLayout?.apply()
  }

  func windowDidResignKey(_ notification: Notification) {
    buttonLayout?.apply()
  }

  /// Closing the window while the page is busy only hides it: a reply keeps generating on the
  /// server either way, but the agent loop that runs its tool calls lives in the page. The page
  /// goes once it's idle (`setPageBusy`), or comes back as it was with the next open.
  func windowShouldClose(_ sender: NSWindow) -> Bool {
    guard isPageBusy else { return true }
    saveFrame()
    microphone?.stop()
    sender.orderOut(nil)
    isKeptForRun = true
    return false
  }

  func windowWillClose(_ notification: Notification) {
    saveFrame()
    // An idle page goes rather than stay alive hidden, holding the web content process's memory.
    // History lives in the page's storage, so the next open picks up where this one left off.
    titleObservation = nil
    urlObservation = nil
    webView?.configuration.userContentController.removeScriptMessageHandler(
      forName: ChatTitlebar.messageHandlerName)
    webView?.configuration.userContentController.removeScriptMessageHandler(
      forName: ChatMicrophone.messageHandlerName, contentWorld: .page)
    webView?.configuration.userContentController.removeScriptMessageHandler(
      forName: ChatFolderPicker.messageHandlerName, contentWorld: .page)
    microphone?.stop()
    microphone = nil
    popups.forEach { $0.close() }
    webView?.navigationDelegate = nil
    webView?.uiDelegate = nil
    webView = nil
    window = nil
    buttonLayout = nil
    needsReload = false
    isPageBusy = false
    isKeptForRun = false
  }
}

// MARK: - WKScriptMessageHandler

extension ChatWindowController: WKScriptMessageHandler {
  /// Messages from `ChatTitlebar.script`.
  func userContentController(
    _ userContentController: WKUserContentController, didReceive message: WKScriptMessage
  ) {
    guard message.frameInfo.isMainFrame, message.webView === webView,
      let body = message.body as? [String: Any], let type = body["type"] as? String
    else { return }
    switch type {
    case "overlay":
      guard let supported = body["supported"] as? Bool else { return }
      Self.lastPageOverlaid = supported
      if supported != webView?.isTitlebarOverlaid {
        setTitlebarOverlaid(supported)
      }
    case "busy":
      setPageBusy(body["busy"] as? Bool ?? false)
    case "drag":
      webView?.isOverDragArea = body["draggable"] as? Bool ?? false
    case "background":
      guard let rgb = body["rgb"] as? [Double], rgb.count == 3 else { return }
      UserDefaults.standard.set(rgb, forKey: Self.pageBackgroundKey)
      window?.backgroundColor = Self.lastPageBackground
    default:
      break
    }
  }
}

// MARK: - WKNavigationDelegate

extension ChatWindowController: WKNavigationDelegate {
  func webView(
    _ webView: WKWebView,
    decidePolicyFor navigationAction: WKNavigationAction,
    decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void
  ) {
    if navigationAction.shouldPerformDownload {
      decisionHandler(.download)
      return
    }
    guard let url = navigationAction.request.url else {
      decisionHandler(.allow)
      return
    }
    // Links out of the WebUI (a model card, a source in a reply) open in the
    // browser, the way they would from a browser tab with a new tab. Frames
    // inside the page (an HTML preview) and in-page schemes (blob:, data:,
    // about:) load in place.
    let isMainFrame = navigationAction.targetFrame?.isMainFrame ?? true
    let isPageScheme = ["blob", "data", "about"].contains(url.scheme ?? "")
    if isMainFrame, !isPageScheme, !isWebUI(url) {
      Self.openExternally(url)
      decisionHandler(.cancel)
      return
    }
    decisionHandler(.allow)
  }

  func webView(
    _ webView: WKWebView,
    decidePolicyFor navigationResponse: WKNavigationResponse,
    decisionHandler: @escaping @MainActor (WKNavigationResponsePolicy) -> Void
  ) {
    // Something the page links to but can't show (an exported conversation
    // served as a file) is a download, as in a browser.
    decisionHandler(navigationResponse.canShowMIMEType ? .allow : .download)
  }

  func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
    download.delegate = self
  }

  func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
    download.delegate = self
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    needsReload = false
  }

  func webView(
    _ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error
  ) {
    pageDidFail(error)
  }

  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
    pageDidFail(error)
  }

  /// A page that couldn't load gets loaded again on the next Open chat, and
  /// the standard title bar meanwhile: WebKit's error page has no layout to
  /// put under the window buttons. Not for navigations cut short on purpose
  /// -- a new load replacing this one, a link handed to the browser, a
  /// download -- which leave the page as it was.
  private func pageDidFail(_ error: Error) {
    let error = error as NSError
    let isCancelled = error.domain == NSURLErrorDomain && error.code == NSURLErrorCancelled
    let isPolicyChange = error.domain == WKError.errorDomain && error.code == 102  // frame load interrupted
    guard !isCancelled, !isPolicyChange else { return }
    Self.logger.error("Chat page failed to load: \(error.localizedDescription, privacy: .public)")
    needsReload = true
    setTitlebarOverlaid(false)
  }

  /// A crashed or jettisoned web content process leaves a blank window;
  /// reloading brings the chat back.
  /// A new page has none of the old one's tracks, so nothing would stop
  /// their recording.
  func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
    microphone?.stop()
    setPageBusy(false)
  }

  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    microphone?.stop()
    guard !isKeptForRun else { return setPageBusy(false) }
    Self.logger.error("Chat web content process terminated; reloading")
    webView.reload()
  }
}

// MARK: - WKUIDelegate

extension ChatWindowController: WKUIDelegate {
  /// The microphone, for talking to a model: granted to the WebUI's own
  /// origin without WebKit asking again (macOS asks once, for the app), and
  /// left to WebKit's prompt for anything else, the camera included.
  func webView(
    _ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
    initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
    decisionHandler: @escaping @MainActor (WKPermissionDecision) -> Void
  ) {
    let isOwnOrigin = origin.host == Self.host && origin.port == LocalServer.pageURL.port
    decisionHandler(isOwnOrigin && type == .microphone ? .grant : .prompt)
  }

  /// `target="_blank"` links and `window.open`: there are no tabs here, so
  /// they go to the browser -- except a popup opened with a size, a sign-in
  /// window, which has to stay in the chat's web session to hand its result
  /// back (see `ChatPopupWindow`).
  func webView(
    _ webView: WKWebView,
    createWebViewWith configuration: WKWebViewConfiguration,
    for navigationAction: WKNavigationAction,
    windowFeatures: WKWindowFeatures
  ) -> WKWebView? {
    if windowFeatures.width != nil || windowFeatures.height != nil {
      let popup = ChatPopupWindow(
        configuration: configuration, features: windowFeatures, over: window
      ) { [weak self] closed in
        self?.popups.removeAll { $0 === closed }
      }
      popups.append(popup)
      return popup.webView
    }
    if let url = navigationAction.request.url, url.scheme == "http" || url.scheme == "https" {
      Self.openExternally(url)
    }
    return nil
  }

  /// File attachments: the page's `<input type="file">`.
  func webView(
    _ webView: WKWebView,
    runOpenPanelWith parameters: WKOpenPanelParameters,
    initiatedByFrame frame: WKFrameInfo,
    completionHandler: @escaping @MainActor ([URL]?) -> Void
  ) {
    let panel = NSOpenPanel()
    panel.allowsMultipleSelection = parameters.allowsMultipleSelection
    panel.canChooseDirectories = parameters.allowsDirectories
    panel.canChooseFiles = true
    guard let window = webView.window else {
      completionHandler(panel.runModal() == .OK ? panel.urls : nil)
      return
    }
    panel.beginSheetModal(for: window) { response in
      completionHandler(response == .OK ? panel.urls : nil)
    }
  }

  func webView(
    _ webView: WKWebView,
    runJavaScriptAlertPanelWithMessage message: String,
    initiatedByFrame frame: WKFrameInfo,
    completionHandler: @escaping @MainActor () -> Void
  ) {
    let alert = NSAlert()
    alert.messageText = message
    alert.addButton(withTitle: "OK")
    present(alert, in: webView) { _ in completionHandler() }
  }

  func webView(
    _ webView: WKWebView,
    runJavaScriptConfirmPanelWithMessage message: String,
    initiatedByFrame frame: WKFrameInfo,
    completionHandler: @escaping @MainActor (Bool) -> Void
  ) {
    let alert = NSAlert()
    alert.messageText = message
    alert.addButton(withTitle: "OK")
    alert.addButton(withTitle: "Cancel")
    present(alert, in: webView) { completionHandler($0 == .alertFirstButtonReturn) }
  }

  func webView(
    _ webView: WKWebView,
    runJavaScriptTextInputPanelWithPrompt prompt: String,
    defaultText: String?,
    initiatedByFrame frame: WKFrameInfo,
    completionHandler: @escaping @MainActor (String?) -> Void
  ) {
    let alert = NSAlert()
    alert.messageText = prompt
    let field = NSTextField(frame: NSRect(x: 0, y: 0, width: 260, height: 24))
    field.stringValue = defaultText ?? ""
    alert.accessoryView = field
    alert.addButton(withTitle: "OK")
    alert.addButton(withTitle: "Cancel")
    alert.window.initialFirstResponder = field
    present(alert, in: webView) { completionHandler($0 == .alertFirstButtonReturn ? field.stringValue : nil) }
  }

  private func present(
    _ alert: NSAlert, in webView: WKWebView, completion: @escaping @MainActor (NSApplication.ModalResponse) -> Void
  ) {
    if let window = webView.window {
      alert.beginSheetModal(for: window) { completion($0) }
    } else {
      completion(alert.runModal())
    }
  }
}

// MARK: - WKDownloadDelegate

extension ChatWindowController: WKDownloadDelegate {
  /// Saves to Downloads under the page's suggested name, numbered when taken,
  /// as a browser would.
  func download(
    _ download: WKDownload,
    decideDestinationUsing response: URLResponse,
    suggestedFilename: String,
    completionHandler: @escaping @MainActor (URL?) -> Void
  ) {
    let fileManager = FileManager.default
    guard let downloads = fileManager.urls(for: .downloadsDirectory, in: .userDomainMask).first else {
      completionHandler(nil)
      return
    }
    let name = suggestedFilename.isEmpty ? "download" : suggestedFilename
    let base = (name as NSString).deletingPathExtension
    let ext = (name as NSString).pathExtension
    var destination = downloads.appendingPathComponent(name)
    var counter = 2
    while fileManager.fileExists(atPath: destination.path) {
      let numbered = ext.isEmpty ? "\(base) \(counter)" : "\(base) \(counter).\(ext)"
      destination = downloads.appendingPathComponent(numbered)
      counter += 1
    }
    downloadDestinations[ObjectIdentifier(download)] = destination
    completionHandler(destination)
  }

  func downloadDidFinish(_ download: WKDownload) {
    guard let url = downloadDestinations.removeValue(forKey: ObjectIdentifier(download)) else { return }
    NSWorkspace.shared.activateFileViewerSelecting([url])
  }

  func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
    downloadDestinations[ObjectIdentifier(download)] = nil
    Self.logger.error("Chat download failed: \(error.localizedDescription, privacy: .public)")
  }
}
