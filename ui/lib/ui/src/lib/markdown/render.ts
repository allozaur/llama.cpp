// From Markdown text to the HTML the page shows, for a document that is finished.

import { MdsvexBlocks } from "./blocks";
import { splitGluedClosingCodeFences } from "./code-fences";
import type { GfmToPfmOptions } from "./gfm-to-pfm";
import { preprocessLaTeX } from "./latex-protection";
import type { HtmlBlockProcessor } from "./processor";
import { PARSED_BLOCK_HTML_CONFIG } from "./sanitize";
import DOMPurify from "dompurify";

/** The final HTML of one block the parser wrote. The parser keeps raw HTML as written, so the block is sanitized before the passes add controls. */
export function renderParsedBlock(
  html: string,
  processor: HtmlBlockProcessor,
): Promise<string> {
  return processor.render(
    DOMPurify.sanitize(html, PARSED_BLOCK_HTML_CONFIG) as unknown as string,
  );
}

/** The HTML of a whole, finished Markdown document. */
export async function renderMarkdown(
  markdown: string,
  processor: HtmlBlockProcessor,
  options: GfmToPfmOptions = {},
): Promise<string> {
  const blocks = new MdsvexBlocks(options);

  let html = "";

  blocks.update(preprocessLaTeX(splitGluedClosingCodeFences(markdown)));

  for (const block of blocks.finish())
    html += await renderParsedBlock(block.html, processor);

  blocks.destroy();

  return html;
}
