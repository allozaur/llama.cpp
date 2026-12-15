// The passes that turn the HTML of a parsed block into what the page shows.

import { rehypeAutolinkLiterals } from "./rehype/autolink-literals";
import { rehypeEnhanceCodeBlocks } from "./rehype/enhance-code-blocks";
import { rehypeEnhanceLinks } from "./rehype/enhance-links";
import { rehypeEnhanceMermaidBlocks } from "./rehype/enhance-mermaid-blocks";
import { rehypeEnhanceSvgBlocks } from "./rehype/enhance-svg-blocks";
import { rehypeEnhanceTables } from "./rehype/enhance-tables";
import { rehypeGfmEmphasis } from "./rehype/gfm-emphasis";
import { rehypeLazyHighlight } from "./rehype/lazy-highlight";
import { rehypeLazyKatex } from "./rehype/lazy-katex";
import { rehypeMermaidPre } from "./rehype/mermaid-pre";
import { rehypeRtlSupport } from "./rehype/rehype-rtl-support";
import { rehypeSoftBreaks } from "./rehype/soft-breaks";
import { rehypeSvgPre } from "./rehype/svg-pre";
import { rehypeRestoreTableHtml } from "./rehype/table-html-restorer";
import { fromHtmlIsomorphic } from "hast-util-from-html-isomorphic";
import rehypeStringify from "rehype-stringify";
import { type PluggableList, unified } from "unified";

export interface BlockProcessorOptions {
  disableMath?: boolean;
  /** Languages highlighted with another language's grammar: grammar name to the names it also covers. */
  highlightAliases?: Record<string, string[]>;
  /** The app's own rehype passes. They run on the finished tree, before text direction is set. */
  passes?: PluggableList;
}

export interface HtmlBlockProcessor {
  /** The final HTML of one block of HTML the parser wrote. */
  render(html: string): Promise<string>;
}

/** The processor for blocks from MdsvexBlocks: it parses no Markdown, the HTML is already there. */
export function createBlockProcessor(
  options: BlockProcessorOptions = {},
): HtmlBlockProcessor {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let proc: any = unified()
    .use(rehypeGfmEmphasis)
    .use(rehypeSoftBreaks)
    .use(rehypeAutolinkLiterals);

  // KaTeX loads with the first block that has math
  if (!options.disableMath) proc = proc.use(rehypeLazyKatex);

  const pipeline = proc
    .use(rehypeLazyHighlight, { aliases: options.highlightAliases }) // highlight.js loads with the first code block
    .use(rehypeRestoreTableHtml) // <br> and lists written inside table cells
    .use(rehypeEnhanceTables) // a horizontal scroll container
    .use(rehypeEnhanceLinks) // target="_blank"
    .use(rehypeMermaidPre) // <pre class="mermaid">
    .use(rehypeSvgPre) // <pre class="svg-block">
    .use(rehypeEnhanceCodeBlocks) // header and actions
    .use(rehypeEnhanceMermaidBlocks)
    .use(rehypeEnhanceSvgBlocks)
    .use(options.passes ?? [])
    .use(rehypeRtlSupport)
    .use(rehypeStringify, { allowDangerousHtml: true });

  return {
    async render(html) {
      const tree = fromHtmlIsomorphic(html, { fragment: true });

      return pipeline.stringify(await pipeline.run(tree));
    },
  };
}
