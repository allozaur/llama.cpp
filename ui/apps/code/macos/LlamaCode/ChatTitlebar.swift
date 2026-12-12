import AppKit
import WebKit

/// Gives the chat window's title bar to the page, the way a Chrome install of
/// the WebUI does with the window controls overlay: the page runs under the
/// title bar, its sidebar toggle sits beside the window buttons in place of
/// the sidebar's logo, and a strip across the top drags the window.
///
/// The WebUI builds that layout from Chromium's overlay APIs, none of which
/// WebKit has: the `(display-mode: window-controls-overlay)` media query,
/// `navigator.windowControlsOverlay`, the `env(titlebar-area-*)` CSS values
/// and `app-region: drag`. So the page gets them from here -- `script` answers
/// the first two, overrides the CSS values the page derives from the third,
/// and `ChatWebView` does the dragging the fourth would.
///
/// Only a WebUI that has the layout gets it. Older ones (an engine whose UI
/// predates it, a custom web app) don't read the CSS variable the layout
/// hangs on, and the script reports that so the window keeps its title bar
/// rather than laying the window buttons over a page that doesn't expect it.
enum ChatTitlebar {
  /// The name the script posts its messages under.
  static let messageHandlerName = "llamaChatWindow"

  /// What the page needs to place itself under the title bar.
  struct Metrics: Equatable {
    /// Where the free space beside the window buttons starts, in points.
    var x: CGFloat
    /// The title bar's height, in points.
    var height: CGFloat

    var javaScriptArguments: String { "\(Int(x.rounded())), \(Int(height.rounded()))" }
  }

  /// The title bar's height while the page runs under it: twice
  /// `buttonInset`, so the window buttons are centered in it.
  static let height: CGFloat = 52

  /// How far the close button's center sits from the window's top and left
  /// edges. The page's sidebar panel is inset 8pt from both and rounded with
  /// an 18pt radius, and macOS 26 centers the window buttons on the center of
  /// a sidebar's corner curve, as in Finder or Notes: 8 + 18. Any closer, and
  /// the close button sits inside the curve.
  static let buttonInset: CGFloat = 26

  /// The gap between the zoom button and the sidebar toggle beside it. Small,
  /// as the toggle's own hover background pads its icon by another 6pt.
  static let gapAfterButtons: CGFloat = 4

  /// The user script, run at document start in the main frame.
  ///
  /// Messages it posts: `{type: "overlay", supported}` once it knows whether
  /// the page has the layout, and `{type: "drag", draggable}` whenever the
  /// pointer moves between the strip's bare background, which drags the
  /// window, and anything that takes clicks: the page's `.titlebar-start`
  /// controls, a dialog or menu open over the strip, any other control. And
  /// `{type: "background", rgb}` with the page's background color, on load
  /// and whenever the theme changes, for the window to open in next time.
  static func script(metrics: Metrics) -> String {
    """
    (() => {
      const handler = window.webkit?.messageHandlers?.\(messageHandlerName);
      const post = (message) => handler?.postMessage(message);
      let [x, height] = [\(metrics.javaScriptArguments)];

      // The installed app's display mode. A fixed answer, but a real
      // EventTarget, as the page subscribes to changes.
      const OVERLAY = '(display-mode: window-controls-overlay)';
      const STANDALONE = '(display-mode: standalone)';
      const normalize = (query) => String(query).replace(/\\s+/g, ' ').trim().toLowerCase();
      const fixedList = (media, matches) => {
        const list = new EventTarget();
        Object.assign(list, {
          media,
          matches,
          onchange: null,
          addListener: (fn) => list.addEventListener('change', fn),
          removeListener: (fn) => list.removeEventListener('change', fn)
        });
        return list;
      };
      const matchMedia = window.matchMedia.bind(window);
      window.matchMedia = (query) => {
        const normalized = normalize(query);
        if (normalized === OVERLAY) return fixedList(query, true);
        if (normalized === STANDALONE) return fixedList(query, false);
        return matchMedia(query);
      };

      const overlay = new EventTarget();
      Object.assign(overlay, {
        visible: true,
        ongeometrychange: null,
        getTitlebarAreaRect: () => new DOMRect(x, 0, Math.max(0, window.innerWidth - x), height)
      });
      Object.defineProperty(navigator, 'windowControlsOverlay', { value: overlay, configurable: true });

      // The page reads its title bar from `env(titlebar-area-*)`, which
      // WebKit leaves at the fallbacks, so the values go in over the CSS
      // variables the page keeps them in. A page that keeps only the height
      // there reads the rest in `.titlebar-start`, so that gets them directly.
      let style = null;
      let hasAreaVariables = false;
      const css = () => `
        :root {
          --titlebar-area-height: ${height}px !important;
          --titlebar-area-x: ${x}px !important;
          --titlebar-area-y: 0px !important;
        }
        ${hasAreaVariables ? '' : `.titlebar-start { top: 0px !important; left: ${x}px !important; }`}
      `;
      const applyStyle = () => {
        style ??= Object.assign(document.createElement('style'), { id: 'llama-chat-window-titlebar' });
        style.textContent = css();
        if (!style.isConnected) document.head.append(style);
      };

      // Whether a click at the pointer drags the window: only on the strip's
      // bare background. Hit-tested rather than a list of rects, so whatever
      // the page lays over the strip (a dialog, a menu) keeps its clicks.
      const INTERACTIVE = [
        'a', 'button', 'input', 'select', 'textarea', 'label', 'summary',
        '[contenteditable]', '[role="button"]', '[role="dialog"]', '[role="alertdialog"]',
        '[role="menu"]', '[role="listbox"]', '.titlebar-start'
      ].join(', ');
      let draggable = false;
      const trackDrag = (event) => {
        const target = event.clientY < height && document.elementFromPoint(event.clientX, event.clientY);
        const next = !!target && !target.closest(INTERACTIVE);
        if (next === draggable) return;
        draggable = next;
        post({ type: 'drag', draggable });
      };
      const leaveDrag = () => trackDrag({ clientX: 0, clientY: Infinity });

      // A WebUI with the layout defines the variable (as env() with a 0px
      // fallback); one without it leaves it unset.
      let supported = false;
      const rootVariable = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      const check = () => {
        if (supported) return true;
        if (!rootVariable('--titlebar-area-height')) return false;
        supported = true;
        hasAreaVariables = !!rootVariable('--titlebar-area-x');
        applyStyle();
        post({ type: 'overlay', supported: true });
        window.addEventListener('pointermove', trackDrag, { passive: true });
        document.documentElement.addEventListener('pointerleave', leaveDrag);
        return true;
      };
      document.addEventListener('DOMContentLoaded', check);
      // Styles a dev server injects from scripts can land after load, so keep
      // looking for a moment before calling the page one without the layout.
      window.addEventListener('load', () => {
        if (check()) return;
        let tries = 0;
        const timer = setInterval(() => {
          if (check() || ++tries >= 10) {
            clearInterval(timer);
            if (!supported) post({ type: 'overlay', supported: false });
          }
        }, 200);
      });

      // The page's background, as 0-255 RGB: drawn onto a pixel, since the
      // computed style may be in any color space (Tailwind's are oklch).
      const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const toRGBA = (color) => {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
        return [...context.getImageData(0, 0, 1, 1).data];
      };
      let lastBackground = '';
      const reportBackground = () => {
        let rgba = toRGBA(getComputedStyle(document.body).backgroundColor);
        if (rgba[3] === 0) rgba = toRGBA(getComputedStyle(document.documentElement).backgroundColor);
        const key = rgba.join();
        if (rgba[3] === 0 || key === lastBackground) return;
        lastBackground = key;
        post({ type: 'background', rgb: rgba.slice(0, 3) });
      };
      window.addEventListener('load', () => {
        reportBackground();
        // themes switch with a class or attribute on the root, or follow the system
        new MutationObserver(() => requestAnimationFrame(reportBackground))
          .observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
        matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => requestAnimationFrame(reportBackground));
      });

      // Called by the window when its title bar moves (entering full screen).
      window.__llamaChatWindow = {
        setTitlebar(newX, newHeight) {
          [x, height] = [newX, newHeight];
          if (!supported) return;
          applyStyle();
          overlay.dispatchEvent(new Event('geometrychange'));
        }
      };
    })();
    """
  }
}

/// The chat window's web view, which drags the window from the title bar
/// strip while the page runs under it -- WebKit has no `app-region: drag`.
final class ChatWebView: WKWebView {
  /// Whether the page runs under the title bar (see `ChatTitlebar`).
  var isTitlebarOverlaid = false
  /// Whether the pointer is over the strip's bare background, as the page
  /// last reported it: a click there drags the window instead.
  var isOverDragArea = false

  override func mouseDown(with event: NSEvent) {
    guard isTitlebarOverlaid, isOverDragArea, let window else {
      super.mouseDown(with: event)
      return
    }
    if event.clickCount == 2 {
      Self.performTitlebarDoubleClick(in: window)
    } else {
      window.performDrag(with: event)
    }
  }

  /// A double click on a title bar does what the user chose in System
  /// Settings > Desktop & Dock ("Double-click a window's title bar to").
  private static func performTitlebarDoubleClick(in window: NSWindow) {
    switch UserDefaults.standard.string(forKey: "AppleActionOnDoubleClick") {
    case "Minimize": window.performMiniaturize(nil)
    case "None": break
    default: window.performZoom(nil)
    }
  }
}

/// Keeps a window's buttons where the page under the title bar expects them.
///
/// AppKit has no setting for this, so it moves the views: it grows the title
/// bar container (the buttons' superview's superview) to `ChatTitlebar.height`
/// and centers the buttons in it, `ChatTitlebar.buttonInset` in from the
/// left edge, keeping their native spacing. AppKit lays them out again
/// whenever it likes -- when the window first shows, on resize, on leaving
/// full screen -- so this watches their frames and puts them back each time.
/// Left alone in full screen, where the buttons live in the menu bar's
/// drop-down, and while the page doesn't take the title bar.
@MainActor
final class WindowButtonLayout {
  private weak var window: NSWindow?
  private let buttons: [NSButton]
  private let container: NSView
  /// The container's own height, to put back when the page gives the title
  /// bar up; AppKit places the buttons in it again itself.
  private let standardContainerHeight: CGFloat
  private let buttonSize: NSSize
  private let spacing: CGFloat
  private var observers: [NSObjectProtocol] = []
  private var isApplying = false
  /// Set when AppKit moves a view while `apply` is moving the others.
  private var needsAnotherPass = false
  private var isFollowUpScheduled = false

  /// Whether the buttons sit in the page's title bar or AppKit's own.
  var isOverlaid = false {
    didSet {
      if isOverlaid {
        apply()
      } else if oldValue {
        restoreStandardLayout()
      }
    }
  }

  init?(window: NSWindow) {
    let buttons = [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton]
      .compactMap { window.standardWindowButton($0) }
    guard buttons.count == 3, let container = buttons[0].superview?.superview else { return nil }
    self.window = window
    self.buttons = buttons
    self.container = container
    standardContainerHeight = container.frame.height
    buttonSize = buttons[0].frame.size
    spacing = buttons[1].frame.minX - buttons[0].frame.minX

    // No queue: the block runs right as AppKit moves a view, inside its
    // layout pass, so the buttons are back before the window draws. Put on
    // the main queue instead, it ran a pass later, and each resize drew a
    // frame with the buttons where AppKit had them -- a visible jump. A
    // follow-up a turn later still checks them, for a move AppKit makes
    // after the notification (it left the zoom button out of line).
    for view in [container] + buttons {
      view.postsFrameChangedNotifications = true
      observers.append(NotificationCenter.default.addObserver(
        forName: NSView.frameDidChangeNotification, object: view, queue: nil
      ) { [weak self] _ in
        MainActor.assumeIsolated {
          self?.apply()
          self?.scheduleFollowUp()
        }
      })
    }
  }

  deinit {
    observers.forEach(NotificationCenter.default.removeObserver)
  }

  /// Where the page's controls beside the buttons start. Worked out from the
  /// layout rather than read off the buttons, which may sit where AppKit put
  /// them for a moment. Full screen hides the buttons, so the space starts
  /// near the edge there.
  var metrics: ChatTitlebar.Metrics {
    if window?.styleMask.contains(.fullScreen) == true {
      return ChatTitlebar.Metrics(x: 12, height: ChatTitlebar.height)
    }
    let zoomMaxX = ChatTitlebar.buttonInset - buttonSize.width / 2 + 2 * spacing + buttonSize.width
    return ChatTitlebar.Metrics(x: zoomMaxX + ChatTitlebar.gapAfterButtons, height: ChatTitlebar.height)
  }

  /// Puts the container and the buttons where they belong. AppKit can move
  /// one button while this moves another (the zoom button, laid out again
  /// when its neighbors move), so a move during a pass asks for another one;
  /// a few settle it, and whatever is still off is put back a turn later.
  func apply() {
    guard !isApplying else {
      needsAnotherPass = true
      return
    }
    isApplying = true
    defer { isApplying = false }
    for _ in 0..<4 {
      needsAnotherPass = false
      applyOnce()
      guard needsAnotherPass else { return }
    }
    scheduleFollowUp()
  }

  /// One more pass a turn later, once AppKit's layout has finished; does
  /// nothing when everything is already in place.
  private func scheduleFollowUp() {
    guard !isFollowUpScheduled else { return }
    isFollowUpScheduled = true
    DispatchQueue.main.async { [weak self] in
      self?.isFollowUpScheduled = false
      self?.apply()
    }
  }

  private func applyOnce() {
    guard isOverlaid, let window, !window.styleMask.contains(.fullScreen) else { return }
    let origins = buttons.indices.map { index in
      NSPoint(
        x: ChatTitlebar.buttonInset - buttonSize.width / 2 + CGFloat(index) * spacing,
        y: (ChatTitlebar.height - buttonSize.height) / 2)
    }
    let frame = containerFrame(height: ChatTitlebar.height, in: window)
    // Only what's off, so the frame notifications this sends settle.
    let isContainerOff = frame != container.frame
    let isButtonOff = zip(buttons, origins).contains { $0.frame.origin != $1 }
    guard isContainerOff || isButtonOff else { return }

    if isContainerOff { container.frame = frame }
    for (button, origin) in zip(buttons, origins) where button.frame.origin != origin {
      button.setFrameOrigin(origin)
    }
  }

  /// Gives the title bar back to AppKit: the container's own height, and a
  /// fresh layout that places the buttons where AppKit wants them.
  private func restoreStandardLayout() {
    guard let window else { return }
    container.frame = containerFrame(height: standardContainerHeight, in: window)
    buttons[0].superview?.needsLayout = true
    container.needsLayout = true
  }

  private func containerFrame(height: CGFloat, in window: NSWindow) -> NSRect {
    var frame = container.frame
    frame.size.height = height
    frame.origin.y = window.frame.height - height
    return frame
  }
}
