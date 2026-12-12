/**
 * A library prompt as a markdown file: a frontmatter with its `name` and
 * `description`, any other lines of the frontmatter kept as they are, and the
 * prompt's text below.
 */

import { parseSkillFrontmatter, skillInstructions } from './skill-manifest';

/** What a prompt file holds. */
export interface PromptFileFields {
	content: string;
	description?: string;
	/** The frontmatter's other lines (tags, a model, ...), verbatim. */
	frontmatter?: string;
	name: string;
}

const FRONTMATTER_FENCE = '---';
const KEY_SEPARATOR = ':';
const LINE_BREAK = '\n';
const LINE_BREAKS = /\r?\n/;
const NAME_KEY = 'name';
const DESCRIPTION_KEY = 'description';
/** The keys the app reads; the rest of a frontmatter is carried along. */
const OWN_KEYS = [NAME_KEY, DESCRIPTION_KEY];
/** A value YAML reads as the text it is, without quotes. */
const PLAIN_SCALAR = /^[A-Za-z0-9][^:#"'\n]*$/;
const DOUBLE_QUOTE = '"';
const SINGLE_QUOTE = "'";
/** What a file name keeps of a prompt's name: lowercase letters and digits, the rest as dashes. */
const NOT_FILE_NAME_SAFE = /[^a-z0-9]+/g;
const EDGE_DASHES = /^-+|-+$/g;
const FILE_NAME_SEPARATOR = '-';
const FALLBACK_FILE_STEM = 'prompt';
const FIRST_DUPLICATE_NUMBER = 2;

export const PROMPT_FILE_EXTENSION = '.md';

function isIndented(line: string): boolean {
	return line !== line.trimStart();
}

/** The frontmatter's lines without the app's own keys and the indented lines that continue them. */
function otherFrontmatterLines(text: string): string[] {
	const lines = text.split(LINE_BREAKS);

	if (lines[0]?.trim() !== FRONTMATTER_FENCE) return [];

	const close = lines.findIndex((line, index) => index > 0 && line.trim() === FRONTMATTER_FENCE);

	if (close < 0) return [];

	const kept: string[] = [];

	let isSkipping = false;

	for (const line of lines.slice(1, close)) {
		if (isIndented(line) || !line.trim()) {
			if (!isSkipping) kept.push(line);

			continue;
		}

		const separator = line.indexOf(KEY_SEPARATOR);

		isSkipping = separator >= 0 && OWN_KEYS.includes(line.slice(0, separator).trim());

		if (!isSkipping) kept.push(line);
	}

	return kept;
}

function scalar(value: string): string {
	const line = value.split(LINE_BREAKS).join(' ').trim();

	if (PLAIN_SCALAR.test(line)) return line;

	return line.includes(DOUBLE_QUOTE)
		? `${SINGLE_QUOTE}${line.replaceAll(SINGLE_QUOTE, DOUBLE_QUOTE)}${SINGLE_QUOTE}`
		: `${DOUBLE_QUOTE}${line}${DOUBLE_QUOTE}`;
}

/** A file name without its extension, which names a prompt whose file does not. */
export function promptFileStem(fileName: string): string {
	return fileName.endsWith(PROMPT_FILE_EXTENSION)
		? fileName.slice(0, -PROMPT_FILE_EXTENSION.length)
		: fileName;
}

/** Reads a prompt file. A file without a `name` is named `fallbackName`. */
export function parsePromptFile(text: string, fallbackName = ''): PromptFileFields {
	const { description, name } = parseSkillFrontmatter(text);
	const frontmatter = otherFrontmatterLines(text).join(LINE_BREAK).trim();

	return {
		content: skillInstructions(text),
		description: description || undefined,
		frontmatter: frontmatter || undefined,
		name: name || fallbackName
	};
}

/** Writes a prompt as a file. */
export function serializePromptFile(prompt: PromptFileFields): string {
	return [
		FRONTMATTER_FENCE,
		`${NAME_KEY}${KEY_SEPARATOR} ${scalar(prompt.name)}`,
		...(prompt.description?.trim()
			? [`${DESCRIPTION_KEY}${KEY_SEPARATOR} ${scalar(prompt.description)}`]
			: []),
		...(prompt.frontmatter?.trim() ? [prompt.frontmatter.trim()] : []),
		FRONTMATTER_FENCE,
		'',
		prompt.content.trim(),
		''
	].join(LINE_BREAK);
}

/** Whether two prompts say the same, however their files are written. */
export function isSamePromptFile(a: PromptFileFields, b: PromptFileFields): boolean {
	return (
		a.name.trim() === b.name.trim() &&
		a.content.trim() === b.content.trim() &&
		(a.description?.trim() ?? '') === (b.description?.trim() ?? '') &&
		(a.frontmatter?.trim() ?? '') === (b.frontmatter?.trim() ?? '')
	);
}

/** A file name for a prompt, after its name, that none of `taken` has. */
export function promptFileName(name: string, taken: ReadonlySet<string>): string {
	const stem =
		name.toLowerCase().replace(NOT_FILE_NAME_SAFE, FILE_NAME_SEPARATOR).replace(EDGE_DASHES, '') ||
		FALLBACK_FILE_STEM;

	let fileName = `${stem}${PROMPT_FILE_EXTENSION}`;

	for (let number = FIRST_DUPLICATE_NUMBER; taken.has(fileName); number++) {
		fileName = `${stem}${FILE_NAME_SEPARATOR}${number}${PROMPT_FILE_EXTENSION}`;
	}

	return fileName;
}
