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

## The macOS app

Llama Code in a native window. It runs no model server of its own: it chats through the one the
[Llama app](https://github.com/ggml-org/Llama-macOS) runs, and the models Llama manages.

- On launch it reads Llama's port from Llama's settings (9931 unless changed there), launches Llama if it isn't
  running, waits for the server to answer, then opens the chat.
- The window is the one Llama's own chat window uses: the page gets the title bar (the window buttons sit in its
  sidebar), the microphone records natively, sign-in popups open in the app, and links out open in the browser.
- Conversations are kept in the app's own web storage, apart from Llama's chat window and the browser.

Open `LlamaCode.xcodeproj` in Xcode 26 and run the `Llama Code` scheme, or:

```sh
xcodebuild -project LlamaCode.xcodeproj -scheme "Llama Code" -configuration Debug build
```

A Debug build (`app.llama.LlamaCode.dev`) uses Llama's Debug build (`app.llama.Llama.dev`); a Release build uses
Llama's release.
