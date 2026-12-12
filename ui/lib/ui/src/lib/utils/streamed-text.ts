import { STREAMED_TEXT_FADE } from "../constants";

export interface StreamedTextFadeOptions {
  /** Elements whose text never fades in, such as code blocks. */
  skipSelector?: string;
  /**
   * Elements whose own text nodes are left as they are, while text deeper inside them still fades in.
   * Name the parents a framework manages the children of: it would lose track of a text node that was split.
   */
  keepTextSelector?: string;
}

function prefersReducedMotion(): boolean {
  return window.matchMedia(STREAMED_TEXT_FADE.REDUCED_MOTION_QUERY).matches;
}

/**
 * Fades `word` in once, from `elapsed` ms into the fade, unless the user asked for less motion.
 * @returns the animation, to act on its end.
 */
export function fadeInWord(word: HTMLElement, elapsed = 0): Animation | undefined {
  const { DURATION_MS, EASING, KEYFRAMES } = STREAMED_TEXT_FADE;

  if (prefersReducedMotion()) return;

  const animation = word.animate([...KEYFRAMES], { duration: DURATION_MS, easing: EASING });

  animation.currentTime = elapsed;

  return animation;
}

/**
 * Keys for the words of a line that is written again as it streams, for a keyed each block: a word keeps
 * its key while it only grows, so it fades in once, and gets a new one when it is replaced.
 * @param previous the words and keys of the line as it was, changed in place to the line as it is
 */
export function keyStreamedWords(
  previous: { key: number; word: string }[],
  words: string[],
): number[] {
  let nextKey = previous.reduce((max, { key }) => Math.max(max, key), -1) + 1;

  previous.length = Math.min(previous.length, words.length);

  words.forEach((word, index) => {
    const before = previous[index];

    previous[index] = {
      key: before && word.startsWith(before.word.trimEnd()) ? before.key : nextKey++,
      word,
    };
  });

  return previous.map(({ key }) => key);
}

/** Text that came in at one time, as offsets into the text of the node. */
interface Arrival {
  start: number;
  end: number;
  time: number;
}

/**
 * Fades in the words that are added to `node` from now on, each one once. The text may be rendered again
 * at any time (as Markdown is, while it streams): a word that is still fading goes on from where it was,
 * and one that is done is plain text again, so no wrapper or animation is left behind.
 *
 * Text that is in `node` at the call never fades in, and neither does a text node directly inside `node`.
 * @returns what stops it; the words that are fading then finish.
 */
export function fadeInStreamedText(
  node: HTMLElement,
  options: StreamedTextFadeOptions = {},
): () => void {
  const { skipSelector, keepTextSelector } = options;
  const { DURATION_MS, MAX_CHARS_PER_UPDATE, WORD_REGEX } = STREAMED_TEXT_FADE;
  const words = new WeakSet<Element>();
  const observer = new MutationObserver(update);
  let arrivals: Arrival[] = [];
  let shownLength = textNodes().reduce((length, text) => length + text.length, 0);

  function textNodes(): Text[] {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: (current) =>
        skipSelector && current instanceof Element && current.matches(skipSelector)
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT,
    });
    const texts: Text[] = [];

    while (walker.nextNode()) {
      if (walker.currentNode instanceof Text) texts.push(walker.currentNode);
    }

    return texts;
  }

  function canWrap(text: Text): boolean {
    const parent = text.parentElement;

    return (
      parent !== null &&
      parent !== node &&
      !words.has(parent) &&
      !(keepTextSelector && parent.matches(keepTextSelector))
    );
  }

  function unwrap(word: HTMLElement) {
    const parent = word.parentNode;

    if (!parent) return;

    word.replaceWith(...word.childNodes);
    parent.normalize();
  }

  function fadeIn(text: Text, elapsed: number) {
    const parts = text.data.match(WORD_REGEX) ?? [];
    const added: HTMLElement[] = [];

    text.replaceWith(
      ...parts.map((part) => {
        if (!part.trim()) return part;

        const word = document.createElement("span");

        word.textContent = part;
        words.add(word);
        added.push(word);

        return word;
      }),
    );

    for (const word of added) {
      const animation = fadeInWord(word, elapsed);

      if (animation) animation.onfinish = () => unwrap(word);
    }
  }

  function update() {
    const now = performance.now();
    const texts = textNodes();
    const length = texts.reduce((total, text) => total + text.length, 0);
    const added = length - shownLength;

    // text that was shown and is gone (Markdown syntax that closed) takes its arrivals with it
    arrivals = arrivals
      .map((arrival) => ({ ...arrival, end: Math.min(arrival.end, length) }))
      .filter((arrival) => arrival.start < arrival.end && now - arrival.time < DURATION_MS);

    if (prefersReducedMotion()) arrivals = [];
    else if (added > 0 && added <= MAX_CHARS_PER_UPDATE) {
      arrivals.push({ end: length, start: shownLength, time: now });
    }

    shownLength = length;

    if (arrivals.length === 0) return;

    const latestFirst = [...arrivals].reverse();
    let offset = 0;

    for (const text of texts) {
      const start = offset;

      offset += text.length;

      if (offset <= arrivals[0].start || !canWrap(text)) continue;

      // from the last arrival to the first, so that a split leaves the offsets before it as they were
      for (const arrival of latestFirst) {
        const from = Math.max(arrival.start - start, 0);
        const to = Math.min(arrival.end - start, text.length);

        if (from >= to) continue;

        const arrived = from > 0 ? text.splitText(from) : text;

        if (to - from < arrived.length) arrived.splitText(to - from);

        fadeIn(arrived, now - arrival.time);

        if (from === 0) break;
      }
    }

    // only the changes made above are left, and they are not new text
    observer.takeRecords();
  }

  observer.observe(node, { characterData: true, childList: true, subtree: true });

  return () => observer.disconnect();
}
