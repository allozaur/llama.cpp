import AVFoundation
import CoreAudio
import WebKit
import os

/// The chat window's microphone, recorded by the app and handed to the page.
///
/// WebKit's own capture runs the microphone through macOS's voice processing,
/// the path calls take: other apps' sound is turned down while it records,
/// the level ramps up from near silence, and the permission lasts only a
/// while, as in Safari. The WebUI asks for the raw signal, but WebKit keeps
/// the call path anyway. So the page's `getUserMedia` for audio is answered
/// here instead: `AVAudioEngine` records the plain input -- no voice
/// processing, nothing ducked -- and streams it into the page, where `script`
/// plays it into an ordinary `MediaStream`. The permission is the app's own,
/// asked once by macOS.
@MainActor
final class ChatMicrophone: NSObject {
  static let messageHandlerName = "llamaMicrophone"

  private static let logger = Logger(subsystem: Logging.subsystem, category: "ChatMicrophone")
  /// Frames per chunk sent to the page: about 20 ms at 48 kHz.
  private static let chunkFrames: AVAudioFrameCount = 1024

  private weak var webView: WKWebView?
  private var engine: AVAudioEngine?
  /// Bumped on every start and stop, so chunks from a stopped engine still in
  /// flight to the main queue are dropped.
  private var generation = 0

  init(webView: WKWebView) {
    self.webView = webView
  }

  func stop() {
    generation += 1
    engine?.inputNode.removeTap(onBus: 0)
    engine?.stop()
    engine = nil
  }

  // MARK: - Requests from the page

  private func start(deviceId: String?) async throws -> [String: Any] {
    stop()
    try await Self.requestAccess()

    let engine = AVAudioEngine()
    let input = engine.inputNode
    if let deviceId, let device = Self.audioDeviceID(forUID: deviceId), let unit = input.audioUnit {
      var device = device
      let status = AudioUnitSetProperty(
        unit, kAudioOutputUnitProperty_CurrentDevice, kAudioUnitScope_Global, 0,
        &device, UInt32(MemoryLayout<AudioDeviceID>.size))
      if status != noErr {
        Self.logger.error("Couldn't pick microphone \(deviceId, privacy: .public): \(status)")
      }
    }

    let format = input.outputFormat(forBus: 0)
    guard format.sampleRate > 0, format.channelCount > 0 else {
      throw MicrophoneError("NotFoundError", "No microphone is available.")
    }

    generation += 1
    let generation = generation
    input.installTap(
      onBus: 0, bufferSize: Self.chunkFrames, format: format,
      block: Self.tap { [weak self] chunk in self?.send(chunk, generation: generation) })

    do {
      engine.prepare()
      try engine.start()
    } catch {
      input.removeTap(onBus: 0)
      throw MicrophoneError("NotReadableError", "The microphone couldn't start: \(error.localizedDescription)")
    }
    self.engine = engine

    return ["sampleRate": format.sampleRate, "label": Self.label(of: deviceId)]
  }

  /// The tap runs on Core Audio's thread, so it's built outside the main
  /// actor: it encodes the chunk there and hands it over on the main queue.
  nonisolated private static func tap(
    _ deliver: @escaping @MainActor (String) -> Void
  ) -> AVAudioNodeTapBlock {
    { buffer, _ in
      // Mono, the first channel: what a page's microphone track carries.
      guard let samples = buffer.floatChannelData?[0] else { return }
      let chunk = Data(bytes: samples, count: Int(buffer.frameLength) * MemoryLayout<Float>.size)
        .base64EncodedString()
      DispatchQueue.main.async { deliver(chunk) }
    }
  }

  private func send(_ chunk: String, generation: Int) {
    guard generation == self.generation, let webView else { return }
    webView.evaluateJavaScript("window.__llamaMicrophone?.push('\(chunk)')", completionHandler: nil)
  }

  /// The microphones, the system's default first, as the page lists them.
  private static func devices() -> [[String: String]] {
    let discovered = AVCaptureDevice.DiscoverySession(
      deviceTypes: [.microphone, .external], mediaType: .audio, position: .unspecified
    ).devices
    let defaultID = AVCaptureDevice.default(for: .audio)?.uniqueID
    let ordered = discovered.filter { $0.uniqueID == defaultID } + discovered.filter { $0.uniqueID != defaultID }
    return ordered.map { ["deviceId": $0.uniqueID, "label": $0.localizedName] }
  }

  private static func label(of deviceId: String?) -> String {
    let device = deviceId.flatMap(AVCaptureDevice.init(uniqueID:)) ?? AVCaptureDevice.default(for: .audio)
    return device?.localizedName ?? "Microphone"
  }

  /// The page's permission state for the microphone: the app's, from macOS.
  private static var permissionState: String {
    switch AVCaptureDevice.authorizationStatus(for: .audio) {
    case .authorized: "granted"
    case .denied, .restricted: "denied"
    default: "prompt"
    }
  }

  private static func requestAccess() async throws {
    switch AVCaptureDevice.authorizationStatus(for: .audio) {
    case .authorized:
      return
    case .notDetermined:
      if await AVCaptureDevice.requestAccess(for: .audio) { return }
    default:
      break
    }
    throw MicrophoneError(
      "NotAllowedError",
      "Llama Code isn't allowed to use the microphone. Allow it in System Settings > Privacy & Security > Microphone.")
  }

  /// The Core Audio device with this UID, which is what `AVCaptureDevice`
  /// calls its `uniqueID`.
  private static func audioDeviceID(forUID uid: String) -> AudioDeviceID? {
    var address = AudioObjectPropertyAddress(
      mSelector: kAudioHardwarePropertyTranslateUIDToDevice,
      mScope: kAudioObjectPropertyScopeGlobal,
      mElement: kAudioObjectPropertyElementMain)
    var uid = uid as CFString
    var device = AudioDeviceID(kAudioObjectUnknown)
    var size = UInt32(MemoryLayout<AudioDeviceID>.size)
    let status = withUnsafeMutablePointer(to: &uid) { uidPointer in
      AudioObjectGetPropertyData(
        AudioObjectID(kAudioObjectSystemObject), &address,
        UInt32(MemoryLayout<CFString>.size), uidPointer, &size, &device)
    }
    return status == noErr && device != kAudioObjectUnknown ? device : nil
  }

  /// An error the page sees as a `DOMException` of this name.
  private struct MicrophoneError: Error {
    let name: String
    let message: String
    init(_ name: String, _ message: String) {
      self.name = name
      self.message = message
    }
  }
}

extension ChatMicrophone: WKScriptMessageHandlerWithReply {
  func userContentController(
    _ userContentController: WKUserContentController, didReceive message: WKScriptMessage
  ) async -> (Any?, String?) {
    guard message.frameInfo.isMainFrame, message.webView === webView,
      let body = message.body as? [String: Any], let type = body["type"] as? String
    else { return (nil, nil) }
    switch type {
    case "start":
      do {
        return (try await start(deviceId: body["deviceId"] as? String), nil)
      } catch let error as MicrophoneError {
        return (nil, "\(error.name): \(error.message)")
      } catch {
        return (nil, "NotReadableError: \(error.localizedDescription)")
      }
    case "stop":
      stop()
      return (true, nil)
    case "devices":
      return (Self.devices(), nil)
    case "permission":
      return (Self.permissionState, nil)
    default:
      return (nil, nil)
    }
  }
}

extension ChatMicrophone {
  /// Answers the page's audio `getUserMedia` with the app's recording (see
  /// the type's note), and its microphone list and permission with the app's.
  /// Anything with video still goes to WebKit.
  ///
  /// The recording comes in as base64 chunks of 32-bit float samples, which an
  /// audio worklet plays into a `MediaStreamAudioDestinationNode`, one per
  /// `getUserMedia`, all from one recording. The app stops recording a moment
  /// after the page has stopped every track, so a stream opened ahead and
  /// handed to a recording doesn't restart it.
  static let script = """
    (() => {
      const handler = window.webkit?.messageHandlers?.\(messageHandlerName);
      const devices = navigator.mediaDevices;
      if (!handler || !devices) return;
      const ask = (message) => handler.postMessage(message).catch((error) => {
        const text = String(error?.message ?? error);
        const at = text.indexOf(': ');
        throw at > 0 ? new DOMException(text.slice(at + 2), text.slice(0, at)) : new DOMException(text, 'NotReadableError');
      });

      const PROCESSOR = `
        registerProcessor('llama-microphone', class extends AudioWorkletProcessor {
          constructor() {
            super();
            this.chunks = [];
            this.offset = 0;
            this.port.onmessage = (event) => {
              this.chunks.push(event.data);
              // fallen behind: keep the latest, so the signal stays live
              if (this.chunks.length > 16) { this.chunks.splice(0, this.chunks.length - 2); this.offset = 0; }
            };
          }
          process(inputs, outputs) {
            const out = outputs[0][0];
            let filled = 0;
            while (filled < out.length && this.chunks.length) {
              const chunk = this.chunks[0];
              const count = Math.min(out.length - filled, chunk.length - this.offset);
              out.set(chunk.subarray(this.offset, this.offset + count), filled);
              filled += count;
              this.offset += count;
              if (this.offset >= chunk.length) { this.chunks.shift(); this.offset = 0; }
            }
            return true;
          }
        });`;
      const processorURL = URL.createObjectURL(new Blob([PROCESSOR], { type: 'text/javascript' }));

      let session = null;
      let stopTimer;

      const stopSession = () => {
        const current = session;
        session = null;
        if (!current) return;
        current.ready.then(({ context }) => context.close()).catch(() => {});
        ask({ type: 'stop' }).catch(() => {});
      };

      const openSession = (deviceId) => {
        const ready = (async () => {
          const info = await ask({ type: 'start', deviceId: deviceId ?? null });
          const context = new AudioContext({ sampleRate: info.sampleRate });
          await context.audioWorklet.addModule(processorURL);
          const node = new AudioWorkletNode(context, 'llama-microphone', { numberOfInputs: 0, outputChannelCount: [1] });
          context.resume().catch(() => {});
          return { context, node, info };
        })();
        ready.catch(() => { if (session?.ready === ready) session = null; });
        return { deviceId, ready, tracks: new Set() };
      };

      const requestedDevice = (audio) => {
        const id = typeof audio === 'object' ? audio.deviceId : undefined;
        const value = typeof id === 'object' && id !== null ? (id.exact ?? id.ideal) : id;
        return Array.isArray(value) ? value[0] : value || undefined;
      };

      window.__llamaMicrophone = {
        push(base64) {
          if (!session) return;
          const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
          const samples = new Float32Array(bytes.buffer);
          session.ready.then(({ node }) => node.port.postMessage(samples, [samples.buffer])).catch(() => {});
        }
      };

      const getUserMedia = devices.getUserMedia.bind(devices);
      devices.getUserMedia = async (constraints = {}) => {
        if (constraints.video || !constraints.audio) return getUserMedia(constraints);
        clearTimeout(stopTimer);
        const deviceId = requestedDevice(constraints.audio);
        if (session && session.deviceId !== deviceId && session.tracks.size === 0) stopSession();
        session ??= openSession(deviceId);
        const current = session;
        const { context, node, info } = await current.ready;

        const destination = context.createMediaStreamDestination();
        destination.channelCount = 1;
        node.connect(destination);
        const track = destination.stream.getAudioTracks()[0];
        current.tracks.add(track);
        const settings = track.getSettings.bind(track);
        Object.defineProperties(track, {
          label: { value: info.label },
          getSettings: {
            value: () => ({
              ...settings(), deviceId: deviceId ?? 'default', sampleRate: info.sampleRate, channelCount: 1,
              echoCancellation: false, noiseSuppression: false, autoGainControl: false
            })
          }
        });
        const stop = track.stop.bind(track);
        track.stop = () => {
          stop();
          try { node.disconnect(destination); } catch {}
          current.tracks.delete(track);
          if (current.tracks.size === 0 && session === current) {
            clearTimeout(stopTimer);
            stopTimer = setTimeout(() => { if (session === current && current.tracks.size === 0) stopSession(); }, 1000);
          }
        };
        return destination.stream;
      };

      const enumerateDevices = devices.enumerateDevices.bind(devices);
      devices.enumerateDevices = async () => {
        const [others, inputs] = await Promise.all([
          enumerateDevices().then((list) => list.filter((device) => device.kind !== 'audioinput')).catch(() => []),
          ask({ type: 'devices' }).catch(() => [])
        ]);
        return [
          ...inputs.map(({ deviceId, label }) => ({
            deviceId, label, kind: 'audioinput', groupId: '',
            toJSON() { return { deviceId, label, kind: 'audioinput', groupId: '' }; }
          })),
          ...others
        ];
      };

      const permissions = navigator.permissions;
      if (permissions?.query) {
        const query = permissions.query.bind(permissions);
        permissions.query = async (descriptor) => {
          if (descriptor?.name !== 'microphone') return query(descriptor);
          const state = await ask({ type: 'permission' }).catch(() => 'prompt');
          const status = new EventTarget();
          return Object.assign(status, { name: 'microphone', state, onchange: null });
        };
      }
    })();
    """
}
