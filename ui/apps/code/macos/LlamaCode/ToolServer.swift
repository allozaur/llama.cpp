import Foundation
import os.log

/// Llama Code's own llama-server, for its tools only: the built-in tools (files, shell, tasks)
/// and the MCP proxy that `--agent` turns on, which Llama's server leaves off. It loads no model:
/// it sees an empty model cache and gets no model requests, so the chat and every model stay with
/// Llama's server, and a model is in memory once. It listens on a free loopback port the system
/// gives it, so it never takes Llama's port or another app's, and `LocalServer` relays the tool
/// routes to it (`routes`).
final class ToolServer: @unchecked Sendable {
  static let shared = ToolServer()

  static let host = "127.0.0.1"

  /// The routes this server answers for the page; the rest go to Llama's server.
  static let routes = ["/tools", "/cors-proxy", "/mcp/servers"]

  private static let logger = Logger(subsystem: Logging.subsystem, category: "ToolServer")

  /// The `llama` binary Llama runs: the one on PATH, else the copy Llama keeps for itself
  /// (`LlamaBinaries.pathEntry` and `managedPath` in Llama).
  private static var executable: URL? {
    let home = FileManager.default.homeDirectoryForCurrentUser
    return [".local/bin/llama", ".llama-app/llama"]
      .map { home.appending(path: $0) }
      .first { FileManager.default.isExecutableFile(atPath: $0.path) }
  }

  /// An empty folder for the model cache and preset, so the server has no model it could load.
  private static var emptyFolder: URL {
    FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
      .appending(path: Bundle.main.bundleIdentifier ?? "LlamaCode")
      .appending(path: "tool-server", directoryHint: .isDirectory)
  }

  private let lock = NSLock()
  private var process: Process?
  private var _port: UInt16?

  /// Where the server listens, once started; read by `LocalServer` on its queue.
  var port: UInt16? { lock.withLock { _port } }

  /// Starts the server and waits until it answers; throws if it can't.
  func start() async throws {
    if port != nil { return }
    guard let executable = Self.executable else { throw ToolServerError.noBinary }
    let port = try Self.freePort()

    let folder = Self.emptyFolder
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let preset = folder.appending(path: "models.ini")
    if !FileManager.default.fileExists(atPath: preset.path) {
      try Data().write(to: preset)
    }

    let process = Process()
    process.executableURL = executable
    process.arguments = [
      "serve", "--agent", "--host", Self.host, "--port", String(port),
      "--models-preset", preset.path,
    ]
    var environment = ProcessInfo.processInfo.environment
    environment["HF_HUB_CACHE"] = folder.path
    environment["LLAMA_CACHE"] = folder.path
    process.environment = environment
    process.currentDirectoryURL = FileManager.default.homeDirectoryForCurrentUser
    process.standardOutput = FileHandle.nullDevice
    process.standardError = FileHandle.nullDevice
    process.terminationHandler = { [weak self] process in
      Self.logger.info("tool server exited with status \(process.terminationStatus)")
      self?.lock.withLock {
        if self?.process === process {
          self?.process = nil
          self?._port = nil
        }
      }
    }
    try process.run()
    lock.withLock {
      self.process = process
      self._port = port
    }

    guard await Self.waitForHealth(port: port) else {
      stop()
      throw ToolServerError.noAnswer
    }
    Self.logger.info("tool server listening on \(port)")
  }

  /// Stops the server, as the app quits.
  func stop() {
    let process = lock.withLock {
      defer {
        self.process = nil
        _port = nil
      }
      return self.process
    }
    process?.terminate()
  }

  /// A port nothing listens on: the one the system gives a socket bound to port 0.
  private static func freePort() throws -> UInt16 {
    let fd = socket(AF_INET, SOCK_STREAM, 0)
    guard fd >= 0 else { throw ToolServerError.noPort }
    defer { close(fd) }
    var address = sockaddr_in()
    address.sin_family = sa_family_t(AF_INET)
    address.sin_addr.s_addr = inet_addr(host)
    address.sin_port = 0
    var length = socklen_t(MemoryLayout<sockaddr_in>.size)
    let bound = withUnsafeMutablePointer(to: &address) { pointer in
      pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) {
        bind(fd, $0, length) == 0 && getsockname(fd, $0, &length) == 0
      }
    }
    guard bound else { throw ToolServerError.noPort }
    return UInt16(bigEndian: address.sin_port)
  }

  private static func waitForHealth(port: UInt16, timeout: Duration = .seconds(20)) async -> Bool {
    let url = URL(string: "http://\(host):\(port)/health")!
    let deadline = ContinuousClock.now + timeout
    while ContinuousClock.now < deadline {
      var request = URLRequest(url: url)
      request.timeoutInterval = 1
      if let (_, response) = try? await URLSession.shared.data(for: request),
        (response as? HTTPURLResponse)?.statusCode == 200
      {
        return true
      }
      try? await Task.sleep(for: .milliseconds(250))
    }
    return false
  }
}

enum ToolServerError: LocalizedError {
  case noBinary, noPort, noAnswer

  var errorDescription: String? {
    switch self {
    case .noBinary: "Llama's llama binary wasn't found."
    case .noPort: "No free port was found for the tools."
    case .noAnswer: "The tools server didn't start."
    }
  }
}
