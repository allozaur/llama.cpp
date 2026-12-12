import {
	isSamePromptFile,
	parsePromptFile,
	promptFileName,
	promptFileStem,
	serializePromptFile
} from '@ggml-org/llama-ui/chat/utils/index.ts';
import { describe, expect, it } from 'vitest';

describe('a prompt as a markdown file', () => {
	it('writes the name, the description and the text', () => {
		expect(
			serializePromptFile({ content: 'Be terse.\n', description: 'Short answers', name: 'Terse' })
		).toBe('---\nname: Terse\ndescription: Short answers\n---\n\nBe terse.\n');
	});

	it('leaves out an empty description', () => {
		expect(serializePromptFile({ content: 'Be terse.', name: 'Terse' })).toBe(
			'---\nname: Terse\n---\n\nBe terse.\n'
		);
	});

	it('quotes a value YAML would not read as text', () => {
		const text = serializePromptFile({ content: 'x', name: 'Reviewer: strict' });

		expect(text).toContain('name: "Reviewer: strict"');
		expect(parsePromptFile(text).name).toBe('Reviewer: strict');
	});

	it('reads back what it wrote', () => {
		const prompt = {
			content: '# Review\n\nList bugs first.',
			description: 'Finds bugs',
			frontmatter: 'tags: [review, code]',
			name: 'Reviewer'
		};

		expect(parsePromptFile(serializePromptFile(prompt))).toEqual(prompt);
	});

	it('keeps the other lines of a frontmatter, with the lines that continue them', () => {
		const fields = parsePromptFile(
			'---\nname: A\ntags:\n  - one\n  - two\ndescription: >\n  folded\n  text\nmodel: small\n---\nBody'
		);

		expect(fields).toEqual({
			content: 'Body',
			description: 'folded text',
			frontmatter: 'tags:\n  - one\n  - two\nmodel: small',
			name: 'A'
		});
	});

	it('names a file without a name after the file', () => {
		expect(parsePromptFile('Just text', promptFileStem('notes.md'))).toEqual({
			content: 'Just text',
			description: undefined,
			frontmatter: undefined,
			name: 'notes'
		});
	});

	it('compares prompts by what they say, not by how the file is written', () => {
		const written = parsePromptFile('---\nname:   "A"\n---\n\n\nBody\n\n');

		expect(isSamePromptFile(written, { content: 'Body', name: 'A' })).toBe(true);
		expect(isSamePromptFile(written, { content: 'Other', name: 'A' })).toBe(false);
	});

	it('names a file after the prompt, with a number when the name is taken', () => {
		expect(promptFileName('Code Reviewer!', new Set())).toBe('code-reviewer.md');
		expect(promptFileName('Code reviewer', new Set(['code-reviewer.md']))).toBe(
			'code-reviewer-2.md'
		);
		expect(promptFileName('???', new Set())).toBe('prompt.md');
	});
});
