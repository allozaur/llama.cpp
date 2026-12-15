/** Follows text that streams into a scroll container while the reader stays at its bottom. */
export interface ScrollFollower {
  attach(element: HTMLElement | undefined): void;
  detach(): void;
  handleScroll(): void;
}

export type CopyKind = "code" | "diagram";
export type StreamingBlockKind = "code" | "mermaid" | "svg";
