# Llama Code

Llama Chat in a native macOS window. It runs no server of its own: it chats through the one the
[Llama app](https://github.com/ggml-org/Llama-macOS) runs, and the models Llama manages.

- On launch it reads Llama's port from Llama's settings (9931 unless changed there), starts Llama in the background if it
  isn't running, waits for the server to answer, then opens the chat.
- The window is the one Llama's own chat window uses: the page gets the title bar (the window buttons sit in its
  sidebar), the microphone records natively, sign-in popups open in the app, and links out open in the browser.
- Conversations are kept in the app's own web storage, apart from Llama's chat window and the browser.

## Build

Open `LlamaCode.xcodeproj` in Xcode 26 and run the `Llama Code` scheme, or:

```sh
xcodebuild -project LlamaCode.xcodeproj -scheme "Llama Code" -configuration Debug build
```

A Debug build (`app.llama.LlamaCode.dev`) uses Llama's Debug build (`app.llama.Llama.dev`); a Release build uses
Llama's release.
