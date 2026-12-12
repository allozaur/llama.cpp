# Llama Code

The coding agent app for llama.cpp. It is Llama Chat's interface, with the pages, stores and components the two
share (`ui/lib/ui/src/lib/chat`), plus llama-server's own tools: the working folder, the approval modes, the
background tasks and `@` file mentions. Where Llama Chat lifts a new chat's form to the middle of the screen, Llama
Code keeps it at the bottom, where a conversation has it.

## The web app

A SvelteKit app built to static files in `dist/`, with no service worker or install prompt: its shell is the native
app. `vite.config.ts` builds it on the setup the chat apps share (`chatAppConfig`), and sets its name and
`VITE_PUBLIC_SERVER_TOOLS=true`.

```sh
npm ci
npm run dev     # against llama-server at VITE_PUBLIC_SERVER_ORIGIN, http://localhost:9931 by default
npm run build   # into dist/
npm run check
npm run lint
```

Llama Chat's checks and tests cover the shared code; Code's cover its own routes and config.

## The macOS app (`macos/`)

Llama Code in a native window. It chats through the model server the
[Llama app](https://github.com/ggml-org/Llama-macOS) runs, and the models Llama manages; its tools run in a
llama-server of its own that loads no model.

- On launch it reads Llama's port from Llama's settings (9931 unless changed there), launches Llama if it isn't
  running, and waits for the server to answer.
- It starts its own `llama serve --agent` (Llama's `llama` binary) on a free loopback port, with an empty model
  cache, for the built-in tools and the MCP proxy that Llama's server leaves off, and stops it on quit
  (`ToolServer.swift`). A model is never loaded twice, and the two apps never compete for a port.
- With [Pi](https://pi.dev) installed, that server runs `--agent pi`: Pi runs the conversations, one per chat, and
  runs its models on Llama's server (`--agent-base-url`). Llama's `llama` doesn't know `--agent pi` yet; until it
  does, point Llama Code at a `llama-server` built from this branch:
  `defaults write app.llama.LlamaCode.dev serverExecutable <path>`. Without either, the page runs its own loop.
- It starts Llama with `--launched-for-server`, so Llama opens no menu as it does when launched by hand.
- That server also keeps Llama Code's data, so every page that opens Llama Code (the app's window, a browser on the
  same Mac) shows the same sessions, settings and MCP servers: the sessions and sidebar groups in `~/.llama/code`
  (`--ui-storage-dir`, apart from Llama Chat's `~/.llama/sessions`), the settings in `~/.config/llama/ui.json` and
  the MCP servers in `~/.config/llama/mcp.json`. A server too old for `--ui-storage-dir` runs the tools alone, and
  each page keeps its own sessions. The `serverExecutable` default (`defaults write app.llama.LlamaCode
  serverExecutable <path>`) runs a newer `llama` or `llama-server` than Llama's.
- It serves the web app it bundles on `127.0.0.1:9932` (`9933` for a Debug build), and passes every request that
  isn't one of its files on, streaming replies as they come (`LocalServer.swift`): `/tools`, `/cors-proxy`,
  `/mcp/servers`, `/storage` and `/agent` to its tools server, everything else to Llama's server. The page and
  the API share that origin, as with llama-server's own web UI, and the fixed port keeps the page's copy of the data,
  which is stored under the origin, across launches.
- The window is the one Llama's own chat window uses: the page gets the title bar (the window buttons sit in its
  sidebar), the microphone records natively, sign-in popups open in the app, and links out open in the browser.

Build the web app first: the Xcode build copies `dist/` into the app and fails if it isn't there. Then open
`macos/LlamaCode.xcodeproj` in Xcode 26 and run the `Llama Code` scheme, or:

```sh
npm ci && npm run build
xcodebuild -project macos/LlamaCode.xcodeproj -scheme "Llama Code" -configuration Debug build
```

A Debug build (`app.llama.LlamaCode.dev`) uses Llama's Debug build (`app.llama.Llama.dev`); a Release build uses
Llama's release. A Debug build run with `LLAMA_CODE_DEV_URL=http://127.0.0.1:5173/` (in the scheme's environment)
loads the web app's dev server instead of what it bundles.

Other platforms come later: each gets a folder beside `macos/` that bundles the same `dist/`.
