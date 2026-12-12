/**
 * The markdown source as a code editor shows it: nothing rendered, its syntax
 * in colour, and a frontmatter at the top read as keys and values instead of as
 * the rule and heading markdown would make of it.
 */

import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { type EditorState, type Extension, RangeSetBuilder } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView } from '@codemirror/view';
import { tags } from '@lezer/highlight';

const FRONTMATTER_FENCE = '---';
const KEY_SEPARATOR = ':';
const FIRST_LINE = 1;
const sourceStyle = HighlightStyle.define([
	{
		color: 'var(--fg-info)',
		fontWeight: '600',
		tag: [tags.heading1, tags.heading2, tags.heading3, tags.heading4, tags.heading5, tags.heading6]
	},
	{ fontWeight: '600', tag: tags.strong },
	{ fontStyle: 'italic', tag: tags.emphasis },
	{ color: 'var(--fg-code)', tag: tags.monospace },
	{ color: 'var(--fg-success)', tag: [tags.link, tags.url, tags.labelName] },
	{ color: 'var(--fg-muted)', fontStyle: 'italic', tag: tags.quote },
	{ opacity: '0.7', tag: tags.strikethrough, textDecoration: 'line-through' },
	// the marks themselves: #, **, `, -, >
	{ color: 'var(--fg-warning)', tag: [tags.processingInstruction, tags.contentSeparator] }
]);
const frontmatterLine = Decoration.line({ class: 'cm-md-frontmatter' });
const frontmatterKey = Decoration.mark({ class: 'cm-md-frontmatter-key' });

/** Marks the lines of a frontmatter that opens the document, and the key of each. */
function frontmatterDecorations(state: EditorState): DecorationSet {
	const builder = new RangeSetBuilder<Decoration>();
	const { doc } = state;

	if (doc.line(FIRST_LINE).text.trim() !== FRONTMATTER_FENCE) return builder.finish();

	let close = 0;

	for (let number = FIRST_LINE + 1; number <= doc.lines && !close; number++) {
		if (doc.line(number).text.trim() === FRONTMATTER_FENCE) close = number;
	}

	// a fence that never closes is not a frontmatter
	for (let number = FIRST_LINE; number <= close; number++) {
		const line = doc.line(number);
		const separator = line.text.indexOf(KEY_SEPARATOR);
		const isKeyLine = separator > 0 && line.text === line.text.trimStart();

		builder.add(line.from, line.from, frontmatterLine);

		if (isKeyLine) builder.add(line.from, line.from + separator, frontmatterKey);
	}

	return builder.finish();
}

export function markdownSource(): Extension {
	return [
		syntaxHighlighting(sourceStyle),
		EditorView.decorations.compute(['doc'], frontmatterDecorations)
	];
}
