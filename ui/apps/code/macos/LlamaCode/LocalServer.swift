import Foundation
import Network
import UniformTypeIdentifiers
import os.log

/// Serves Llama Code's web app (ui/apps/code, bundled as the `web` folder of the app's resources)
/// on loopback, and passes every other request on to Llama's server (see `LlamaHost`), or for the
/// tool routes to Llama Code's own (see `ToolServer`).
///
/// The page and the API share an origin, so the page calls the API as llama-server's own web UI
/// does: no CORS, and the server's web UI headers. Loopback HTTP is a secure context, which a
/// custom URL scheme may not be, and the page needs one for `crypto.randomUUID`, MCP sign-in and
/// the microphone. The port is fixed, so the origin, and the conversations kept under it, stay
/// the same across launches; a Debug build has its own, to run beside a Release one.
///
/// Each connection carries one request: a file is answered here, anything else is relayed to
/// Llama's server byte for byte until either side closes, which streams replies (SSE) and
/// WebSockets as they come. A page that drops a stream (Stop) closes its connection, and that
/// closes the one to the server, which then stops generating.
final class LocalServer: @unchecked Sendable {
  static let shared = LocalServer()

  static let host = "127.0.0.1"
  #if DEBUG
    static let port: UInt16 = 9933
  #else
    static let port: UInt16 = 9932
  #endif

  /// Where the window loads the page: this server, or in a Debug build the web app's dev server
  /// (`npm run dev` in ui/apps/code) that `LLAMA_CODE_DEV_URL` names.
  static var pageURL: URL {
    #if DEBUG
      if let dev = ProcessInfo.processInfo.environment["LLAMA_CODE_DEV_URL"], let url = URL(string: dev) {
        return url
      }
    #endif
    return URL(string: "http://\(host):\(port)/")!
  }

  private static let logger = Logger(subsystem: Logging.subsystem, category: "LocalServer")
  private static let headEnd = Data("\r\n\r\n".utf8)
  private static let maxHeadLength = 64 * 1024
  /// The headers llama-server serves its web UI with.
  private static let pageHeaders = [
    "Cross-Origin-Embedder-Policy: credentialless",
    "Cross-Origin-Opener-Policy: same-origin",
  ]

  /// Every connection is handled on this queue, so the server needs no other locking.
  private let queue = DispatchQueue(label: "app.llama.LlamaCode.LocalServer")
  private var listener: NWListener?
  private let root = Bundle.main.resourceURL!.appending(path: "web", directoryHint: .isDirectory)
    .standardizedFileURL

  /// Starts listening, once; throws if the port can't be taken.
  func start() async throws {
    guard listener == nil else { return }
    let parameters = NWParameters.tcp
    parameters.requiredLocalEndpoint = .hostPort(
      host: NWEndpoint.Host(Self.host), port: NWEndpoint.Port(rawValue: Self.port)!)
    parameters.allowLocalEndpointReuse = true
    let listener = try NWListener(using: parameters)
    listener.newConnectionHandler = { [weak self] connection in self?.accept(connection) }
    // the first handler answers the start, once, then hands over to one that only logs
    try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
      listener.stateUpdateHandler = { state in
        switch state {
        case .ready:
          listener.stateUpdateHandler = { state in
            if case .failed(let error) = state {
              Self.logger.error("Local server stopped: \(error.localizedDescription, privacy: .public)")
            }
          }
          continuation.resume()
        case .failed(let error):
          listener.stateUpdateHandler = nil
          continuation.resume(throwing: error)
        default:
          break
        }
      }
      listener.start(queue: queue)
    }
    self.listener = listener
  }

  private func accept(_ client: NWConnection) {
    client.start(queue: queue)
    readHead(of: client, buffer: Data())
  }

  /// Reads up to the end of the request's head, then answers it.
  private func readHead(of client: NWConnection, buffer: Data) {
    client.receive(minimumIncompleteLength: 1, maximumLength: Self.maxHeadLength) {
      [weak self] data, _, isComplete, error in
      guard let self else { return client.cancel() }
      var buffer = buffer
      if let data { buffer.append(data) }
      if let end = buffer.firstRange(of: Self.headEnd) {
        handle(client, head: buffer[..<end.lowerBound], body: buffer[end.upperBound...])
      } else if error != nil || isComplete || buffer.count > Self.maxHeadLength {
        client.cancel()
      } else {
        readHead(of: client, buffer: buffer)
      }
    }
  }

  private func handle(_ client: NWConnection, head: Data, body: Data) {
    let lines = String(decoding: head, as: UTF8.self).components(separatedBy: "\r\n")
    let requestLine = lines.first?.split(separator: " ") ?? []
    guard requestLine.count == 3 else { return respond(to: client, status: "400 Bad Request") }
    let method = String(requestLine[0])
    let target = String(requestLine[1])
    let headers = Array(lines.dropFirst())

    if method == "GET" || method == "HEAD", let file = file(for: target) {
      serve(file, to: client, withBody: method == "GET")
    } else {
      relay(client, requestLine: lines[0], headers: headers, body: body)
    }
  }

  /// The bundled file a request names: `/` is the page; anything outside the bundle is none.
  private func file(for target: String) -> URL? {
    let path = target.split(separator: "?", maxSplits: 1).first.map(String.init) ?? "/"
    guard let decoded = path.removingPercentEncoding else { return nil }
    let relative = decoded == "/" ? "index.html" : String(decoded.drop(while: { $0 == "/" }))
    let url = root.appending(path: relative).standardizedFileURL
    var isDirectory: ObjCBool = false
    guard url.path.hasPrefix(root.path + "/"),
      FileManager.default.fileExists(atPath: url.path, isDirectory: &isDirectory), !isDirectory.boolValue
    else { return nil }
    return url
  }

  private func serve(_ file: URL, to client: NWConnection, withBody: Bool) {
    guard let data = try? Data(contentsOf: file) else {
      return respond(to: client, status: "500 Internal Server Error")
    }
    let type = UTType(filenameExtension: file.pathExtension)
    var contentType = type?.preferredMIMEType ?? "application/octet-stream"
    if type?.conforms(to: .text) == true || type?.conforms(to: .sourceCode) == true {
      contentType += "; charset=utf-8"
    }
    // the build's hashed files never change; the page and the rest are checked on each load
    let cacheControl =
      file.path.contains("/_app/immutable/") ? "public, max-age=31536000, immutable" : "no-cache"
    respond(
      to: client, status: "200 OK",
      headers: ["Content-Type: \(contentType)", "Cache-Control: \(cacheControl)"] + Self.pageHeaders,
      body: data, withBody: withBody)
  }

  private func respond(
    to client: NWConnection, status: String, headers: [String] = [], body: Data = Data(),
    withBody: Bool = true
  ) {
    let head = (["HTTP/1.1 \(status)", "Content-Length: \(body.count)", "Connection: close"] + headers)
      .joined(separator: "\r\n")
    var response = Data((head + "\r\n\r\n").utf8)
    if withBody { response.append(body) }
    client.send(
      content: response, contentContext: .finalMessage, isComplete: true,
      completion: .contentProcessed { _ in client.cancel() })
  }

  /// The server a request goes to: the tools server for its routes while it runs, else Llama's.
  private func port(for requestLine: String) -> Int {
    let target = requestLine.split(separator: " ").dropFirst().first.map(String.init) ?? "/"
    let path = target.split(separator: "?", maxSplits: 1).first.map(String.init) ?? "/"
    let isToolRoute = ToolServer.routes.contains { path == $0 || path.hasPrefix($0 + "/") }
    if isToolRoute, let port = ToolServer.shared.port { return Int(port) }
    return LlamaHost.port
  }

  /// Passes the request on to Llama's server or the tools server, as its own page: its Host and
  /// no Origin, since it takes cross-origin requests only from `--cors-origins`. One request per
  /// connection, so the next one on it comes back here; a WebSocket keeps its upgrade.
  private func relay(_ client: NWConnection, requestLine: String, headers: [String], body: Data) {
    let port = port(for: requestLine)
    let isUpgrade = headers.contains { $0.lowercased().hasPrefix("upgrade:") }
    let dropped = isUpgrade ? ["host:", "origin:"] : ["host:", "origin:", "connection:", "keep-alive:"]
    var forwarded = headers.filter { header in !dropped.contains { header.lowercased().hasPrefix($0) } }
    forwarded.insert("Host: \(Self.host):\(port)", at: 0)
    if !isUpgrade { forwarded.append("Connection: close") }
    var request = Data(([requestLine] + forwarded).joined(separator: "\r\n").utf8)
    request.append(Self.headEnd)
    request.append(body)

    let server = NWConnection(
      host: NWEndpoint.Host(Self.host), port: NWEndpoint.Port(rawValue: UInt16(port))!, using: .tcp)
    // the first handler starts the relay, or answers 502; once it runs, a failure closes both
    server.stateUpdateHandler = { [weak self] state in
      guard let self else { return server.cancel() }
      switch state {
      case .ready:
        server.stateUpdateHandler = { state in
          if case .failed = state {
            server.cancel()
            client.cancel()
          }
        }
        server.send(content: request, completion: .contentProcessed { _ in })
        pipe(from: server, to: client)
        pipe(from: client, to: server)
      case .failed, .waiting:
        server.stateUpdateHandler = nil
        server.cancel()
        respond(to: client, status: "502 Bad Gateway")
      default:
        break
      }
    }
    server.start(queue: queue)
  }

  /// Copies what `source` receives to `destination` until `source` closes, then closes both.
  private func pipe(from source: NWConnection, to destination: NWConnection) {
    source.receive(minimumIncompleteLength: 1, maximumLength: 256 * 1024) {
      [weak self] data, _, isComplete, error in
      if let data, !data.isEmpty {
        destination.send(content: data, completion: .contentProcessed { _ in })
      }
      if isComplete || error != nil {
        // sent after what came before it, so the last of the reply still reaches the page
        destination.send(
          content: nil, contentContext: .finalMessage, isComplete: true,
          completion: .contentProcessed { _ in
            source.cancel()
            destination.cancel()
          })
      } else {
        self?.pipe(from: source, to: destination)
      }
    }
  }
}
