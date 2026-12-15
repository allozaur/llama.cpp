/**
 * The components that show Markdown. They build on Llama UI (@ggml-org/llama-ui), so an app that
 * uses them has it too.
 */

/** Markdown text as it streams: blocks, math, code and diagrams, with the hooks an app wires to its own dialogs. */
export { default as Markdown } from "./Markdown.svelte";
/** The element that carries the Markdown styles, for other content drawn the same way. */
export { default as MarkdownSurface } from "./MarkdownSurface.svelte";
export type { CopyKind, ScrollFollower, StreamingBlockKind } from "./types";
