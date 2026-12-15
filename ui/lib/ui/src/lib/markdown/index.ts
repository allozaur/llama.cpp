export { type HtmlBlock, MdsvexBlocks } from "./blocks";
export {
  detectIncompleteCodeBlock,
  type IncompleteCodeBlock,
  splitGluedClosingCodeFences,
} from "./code-fences";
export * from "./constants";
export { getCodeInfoFromTarget } from "./dom/code-info";
export {
  type DiagramAction,
  getDiagramButtonAction,
  renderMermaidDiagrams,
  renderSvgDiagrams,
  toggleDiagramSource,
  withThemeColors,
} from "./dom/diagrams";
export { getImageErrorFallbackHtml } from "./dom/image-error-fallback";
export { sanitizeSvg } from "./dom/sanitize-svg";
export { mountSvgShadow, readSvgDimension } from "./dom/svg-shadow";
export {
  gfmToPfm,
  type GfmToPfmOptions,
  gfmToPfmStreamed,
  type StreamedPfm,
} from "./gfm-to-pfm";
export { maskInlineLaTeX, preprocessLaTeX } from "./latex-protection";
export {
  type BlockProcessorOptions,
  createBlockProcessor,
  type HtmlBlockProcessor,
} from "./processor";
export { rehypeLazyHighlight } from "./rehype/lazy-highlight";
export { rehypeLazyKatex } from "./rehype/lazy-katex";
export { renderMarkdown, renderParsedBlock } from "./render";
export { PARSED_BLOCK_HTML_CONFIG, SAFE_HTML_CONFIG } from "./sanitize";
