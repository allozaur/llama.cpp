import Foundation
import os.log

/// Llama Code's own llama-server, for its tools only: the built-in tools (files, shell, tasks)
/// and the MCP proxy that `--agent` turns on, which Llama's server leaves off. It loads no model:
/// it sees an empty model cache and gets no model requests, so the chat and every model stay with
/// Llama's server, and a model is in memory once. It listens on a free loopback port the system
/// gives it, so it never takes Llama's port or another app's, and `LocalServer` relays the tool
/// routes to it (`routes`).
///
/// With Pi installed and a server that knows `--agent pi`, Pi runs the conversations: the server
/// starts one Pi per conversation and relays it under `/agent`, and Pi runs its models on Llama's
/// server (`--agent-base-url`). Otherwise the page runs its own loop with these tools.
///
/// It also keeps Llama Code's data, so every page that opens Llama Code shows the same: the
/// sessions and sidebar groups (`--ui-storage`, in `~/.llama/code`, apart from Llama Chat's), and
/// the settings and MCP servers in `~/.config/llama` (`ui.json`, `mcp.json`). A server that doesn't
/// know `--ui-storage` runs the tools alone, and each page keeps its own sessions.
final class ToolServer: @unchecked Sendable {
  static let shared = ToolServer()

  static let host = "127.0.0.1"

  /// The routes this server answers for the page; the rest go to Llama's server.
  static let routes = ["/tools", "/cors-proxy", "/mcp/servers", "/storage", "/agent"]

  private static let logger = Logger(subsystem: Logging.subsystem, category: "ToolServer")

  /// The server binary: the `serverExecutable` default when set (a `llama` or `llama-server`
  /// built with `--agent pi` and `--ui-storage-dir`, until Llama's has them), else the `llama`
  /// binary Llama runs, the one on PATH or the copy Llama keeps for itself
  /// (`LlamaBinaries.pathEntry` and `managedPath`).
  private static var executable: URL? {
    let home = FileManager.default.homeDirectoryForCurrentUser
    let custom = UserDefaults.standard.string(forKey: "serverExecutable").map {
      URL(filePath: ($0 as NSString).expandingTildeInPath)
    }
    return ([custom].compactMap { $0 } + [".local/bin/llama", ".llama-app/llama"].map {
      home.appending(path: $0)
    })
    .first { FileManager.default.isExecutableFile(atPath: $0.path) }
  }

  /// The folder of the `pi` command, as the user's shell finds it. An app opened from the Dock
  /// gets a bare PATH, without the folders a version manager like nvm adds, where `pi` and
  /// the `node` it runs on usually are.
  private static func piFolder() async -> String? {
    let shell = ProcessInfo.processInfo.environment["SHELL"] ?? "/bin/zsh"
    let process = Process()
    let output = Pipe()
    process.executableURL = URL(filePath: shell)
    process.arguments = ["-ilc", "command -v pi"]
    process.standardOutput = output
    process.standardError = FileHandle.nullDevice
    process.standardInput = FileHandle.nullDevice
    guard (try? process.run()) != nil else { return nil }
    let reading = Task.detached { output.fileHandleForReading.readDataToEndOfFile() }
    let timeout = Task.detached {
      try? await Task.sleep(for: .seconds(5))
      if process.isRunning { process.terminate() }
    }
    let data = await reading.value
    timeout.cancel()
    let path = String(decoding: data, as: UTF8.self)
      .split(separator: "\n").last.map { $0.trimmingCharacters(in: .whitespaces) } ?? ""
    guard path.hasPrefix("/"), FileManager.default.isExecutableFile(atPath: path) else {
      return nil
    }
    return (path as NSString).deletingLastPathComponent
  }

  /// Where the sessions and sidebar groups are kept: a folder of Llama Code's own, so its sessions
  /// don't mix with those Llama Chat keeps in `~/.llama/sessions`.
  private static var storageFolder: URL {
    FileManager.default.homeDirectoryForCurrentUser.appending(
      path: ".llama/code", directoryHint: .isDirectory)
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

  /// Starts the server and waits until it answers, with Pi and keeping the data when it can;
  /// throws if it can't start at all.
  func start() async throws {
    if port != nil { return }
    guard let executable = Self.executable else { throw ToolServerError.noBinary }

    let folder = Self.emptyFolder
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let preset = folder.appending(path: "models.ini")
    if !FileManager.default.fileExists(atPath: preset.path) {
      try Data().write(to: preset)
    }

    // the most the server can do first: Pi, then the data, then the tools alone
    let pi = await Self.piFolder()
    let storage = ["--ui-storage-dir", Self.storageFolder.path]
    let attempts: [(String?, [String])] =
      (pi.map { [($0, storage), ($0, [])] } ?? []) + [(nil, storage)]
    for (pi, extra) in attempts {
      if (try? await launch(executable, preset: preset, pi: pi, extra: extra)) != nil { return }
    }
    Self.logger.info("the server can't run Pi or keep the sessions; starting its tools alone")
    try await launch(executable, preset: preset, pi: nil, extra: [])
  }

  private func launch(_ executable: URL, preset: URL, pi: String?, extra: [String]) async throws {
    let port = try Self.freePort()
    let folder = preset.deletingLastPathComponent()

    let process = Process()
    process.executableURL = executable
    var arguments = executable.lastPathComponent == "llama" ? ["serve"] : []
    arguments += ["--agent"]
    if pi != nil {
      arguments += ["pi", "--agent-base-url", "http://127.0.0.1:\(LlamaHost.port)"]
    }
    arguments += ["--host", Self.host, "--port", String(port), "--models-preset", preset.path]
    process.arguments = arguments + extra
    var environment = ProcessInfo.processInfo.environment
    environment["HF_HUB_CACHE"] = folder.path
    environment["LLAMA_CACHE"] = folder.path
    if let pi {
      environment["PATH"] = [pi, environment["PATH"] ?? "/usr/bin:/bin"].joined(separator: ":")
    }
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

    guard await Self.waitForHealth(of: process, port: port) else {
      stop()
      throw ToolServerError.noAnswer
    }
    Self.logger.info("tool server listening on \(port)\(pi == nil ? "" : ", with Pi")")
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

  /// Whether the server answers before the timeout; false as soon as it exits, as it does on an
  /// argument it doesn't know.
  private static func waitForHealth(
    of process: Process, port: UInt16, timeout: Duration = .seconds(20)
  ) async -> Bool {
    let url = URL(string: "http://\(host):\(port)/health")!
    let deadline = ContinuousClock.now + timeout
    while ContinuousClock.now < deadline, process.isRunning {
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
