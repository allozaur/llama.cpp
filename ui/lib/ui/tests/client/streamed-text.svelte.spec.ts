import { afterEach, describe, expect, it } from "vite-plus/test";
import { STREAMED_TEXT_FADE } from "../../src/lib/constants";
import StreamedText from "../../src/lib/components/app/content/StreamedText.svelte";
import { fadeInStreamedText, keyStreamedWords } from "../../src/lib/utils";
import { render } from "vitest-browser-svelte";

/** Time for the last frame of a fade and its finish event. */
const SETTLE_MS = 100;
const stops: (() => void)[] = [];

/** A node that renders `html` the way streamed Markdown does: from scratch on every update. */
function mount(
  html: string,
  options?: Parameters<typeof fadeInStreamedText>[1],
) {
  const node = document.createElement("div");
  const block = document.createElement("div");

  block.innerHTML = html;
  node.append(block);
  document.body.append(node);
  stops.push(fadeInStreamedText(node, options), () => node.remove());

  return {
    node,
    async render(next: string) {
      block.innerHTML = next;
      // mutation observers run as microtasks
      await Promise.resolve();
    },
    words: () =>
      [...node.querySelectorAll("span")].map((word) => word.textContent),
  };
}

afterEach(() => {
  for (const stop of stops.splice(0)) stop();
});

describe("fadeInStreamedText", () => {
  it("fades in only the words that arrive", async () => {
    const view = mount("<p>Hello </p>");

    expect(view.words()).toEqual([]);

    await view.render("<p>Hello brave <strong>new</strong> world</p>");

    expect(view.words()).toEqual(["brave ", "new", "world"]);
    expect(view.node.textContent).toBe("Hello brave new world");
  });

  it("goes on with a word that is rendered again, and does not start it over", async () => {
    const view = mount("");

    await view.render("<p>Hello</p>");

    const elapsed = STREAMED_TEXT_FADE.DURATION_MS / 2;

    await new Promise((resolve) => setTimeout(resolve, elapsed));
    await view.render("<p>Hello there</p>");

    const [hello, there] = [...view.node.querySelectorAll("span")];

    expect(view.words()).toEqual(["Hello", "there"]);
    expect(Number(hello.getAnimations()[0].currentTime)).toBeGreaterThanOrEqual(
      elapsed,
    );
    expect(Number(there.getAnimations()[0].currentTime)).toBeLessThan(elapsed);
  });

  it("leaves plain text behind when a word is done", async () => {
    const view = mount("");

    await view.render("<p>Hello brave new world</p>");

    await new Promise((resolve) =>
      setTimeout(resolve, STREAMED_TEXT_FADE.DURATION_MS + SETTLE_MS),
    );

    const paragraph = view.node.querySelector("p")!;

    expect(view.words()).toEqual([]);
    expect(paragraph.childNodes).toHaveLength(1);
    expect(paragraph.textContent).toBe("Hello brave new world");

    // what was shown stays as it is when it is rendered again
    await view.render("<p>Hello brave new world</p>");

    expect(view.words()).toEqual([]);
  });

  it("skips the elements it is told to", async () => {
    const view = mount("", { keepTextSelector: ".kept", skipSelector: "pre" });

    await view.render(
      '<pre>let a = 1</pre><p class="kept">own text <em>inner</em></p>',
    );

    expect(view.words()).toEqual(["inner"]);
  });

  it("shows text that comes all at once without a fade", async () => {
    const view = mount("");

    await view.render(
      `<p>${"word ".repeat(STREAMED_TEXT_FADE.MAX_CHARS_PER_UPDATE)}</p>`,
    );

    expect(view.words()).toEqual([]);
  });
});

describe("keyStreamedWords", () => {
  it("keeps the key of a word that grows and renews it when the word is replaced", () => {
    const line: { key: number; word: string }[] = [];

    expect(keyStreamedWords(line, ["Reading ", "pack"])).toEqual([0, 1]);
    expect(keyStreamedWords(line, ["Reading ", "package.json"])).toEqual([0, 1]);
    expect(keyStreamedWords(line, ["Read ", "package.json ", "twice"])).toEqual([2, 1, 3]);
    expect(keyStreamedWords(line, ["Read "])).toEqual([2]);
  });
});

describe("StreamedText", () => {
  const fading = (container: Element) =>
    [...container.querySelectorAll("span")]
      .filter((word) => word.getAnimations().length > 0)
      .map((word) => word.textContent);

  it("is plain text when nothing streams", () => {
    const { container } = render(StreamedText, { text: "Read a file" });

    expect(container.textContent?.trim()).toBe("Read a file");
    expect(container.querySelector("span")).toBeNull();
  });

  it("fades in a line that streams from the start, then only the words that change", async () => {
    const { container, rerender } = render(StreamedText, { streaming: true, text: "Reading a.ts" });

    expect(fading(container)).toEqual(["Reading ", "a.ts"]);

    for (const animation of container.getAnimations({ subtree: true })) animation.finish();

    await rerender({ streaming: true, text: "Reading a.ts twice" });

    expect(container.textContent).toBe("Reading a.ts twice");
    expect(fading(container)).toEqual(["twice"]);
  });

  it("does not fade in the text that was there when streaming starts", async () => {
    const { container, rerender } = render(StreamedText, { text: "Read a file" });

    await rerender({ streaming: true, text: "Read a file" });

    expect(container.querySelectorAll("span")).toHaveLength(3);
    expect(fading(container)).toEqual([]);
  });
});
