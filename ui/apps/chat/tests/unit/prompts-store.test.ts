import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@ggml-org/llama-ui/chat/services/database.service.ts', () => ({
	DatabaseService: {
		createPrompt: vi.fn(),
		deletePrompt: vi.fn(),
		getAllPrompts: vi.fn(),
		updatePrompt: vi.fn()
	}
}));

import {
	PROMPT_LIBRARY_LABEL,
	PROMPT_LIBRARY_SOURCE_ID
} from '@ggml-org/llama-ui/chat/constants/index.ts';
import { SpecialFileType } from '@ggml-org/llama-ui/chat/enums/index.ts';
import type { ComposerHandle } from '@ggml-org/llama-ui/chat/extensions/index.ts';
import { DatabaseService } from '@ggml-org/llama-ui/chat/services/database.service.ts';
import { promptsStore } from '@ggml-org/llama-ui/chat/stores/prompts.svelte.ts';
import type { DatabasePrompt } from '@ggml-org/llama-ui/chat/types/database.js';
import type { ChatUploadedFile } from '@ggml-org/llama-ui/chat/types/index.ts';

const createMock = vi.mocked(DatabaseService.createPrompt);
const deleteMock = vi.mocked(DatabaseService.deletePrompt);
const updateMock = vi.mocked(DatabaseService.updatePrompt);

function makePrompt(overrides: Partial<DatabasePrompt> = {}): DatabasePrompt {
	return {
		content: 'You are terse.',
		id: 'p1',
		lastModified: 1000,
		name: 'Terse',
		...overrides
	};
}

describe('promptsStore', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		promptsStore.prompts = [];
	});

	describe('add', () => {
		it('trims the fields, stores the row and puts it first', async () => {
			promptsStore.prompts = [makePrompt({ id: 'old' })];
			createMock.mockResolvedValue(undefined as never);

			const created = await promptsStore.add({
				content: '  Answer in French.  ',
				description: '   ',
				name: ' French '
			});

			expect(created).toBeDefined();
			expect(created?.name).toBe('French');
			expect(created?.content).toBe('Answer in French.');
			expect(created?.description).toBeUndefined();
			expect(createMock).toHaveBeenCalledWith(created);
			expect(promptsStore.prompts[0]).toBe(created);
			expect(promptsStore.prompts).toHaveLength(2);
		});

		it('refuses a prompt with an empty name or content', async () => {
			expect(await promptsStore.add({ content: 'x', name: '   ' })).toBeUndefined();
			expect(await promptsStore.add({ content: '   ', name: 'Name' })).toBeUndefined();
			expect(createMock).not.toHaveBeenCalled();
		});

		it('leaves the list alone when the database write fails', async () => {
			vi.spyOn(console, 'error').mockImplementation(() => {});
			createMock.mockRejectedValue(new Error('quota'));

			expect(await promptsStore.add({ content: 'x', name: 'Name' })).toBeUndefined();
			expect(promptsStore.prompts).toHaveLength(0);
		});
	});

	describe('update', () => {
		it('writes the new content, bumps lastModified and keeps the name when empty', async () => {
			promptsStore.prompts = [makePrompt()];
			updateMock.mockResolvedValue(undefined);

			const before = Date.now();

			await promptsStore.update('p1', { content: 'Be brief.', name: '  ' });

			const stored = promptsStore.get('p1');

			expect(stored?.content).toBe('Be brief.');
			expect(stored?.name).toBe('Terse');
			expect(stored?.lastModified).toBeGreaterThanOrEqual(before);
			expect(updateMock).toHaveBeenCalledWith('p1', stored);
		});

		it('ignores an unknown id and an empty content', async () => {
			promptsStore.prompts = [makePrompt()];

			await promptsStore.update('missing', { content: 'x' });
			await promptsStore.update('p1', { content: '   ' });

			expect(updateMock).not.toHaveBeenCalled();
			expect(promptsStore.get('p1')?.content).toBe('You are terse.');
		});
	});

	describe('remove', () => {
		it('drops the prompt from the list after the row is deleted', async () => {
			promptsStore.prompts = [makePrompt(), makePrompt({ id: 'p2' })];
			deleteMock.mockResolvedValue(undefined);

			await promptsStore.remove('p1');

			expect(deleteMock).toHaveBeenCalledWith('p1');
			expect(promptsStore.prompts.map((p) => p.id)).toEqual(['p2']);
		});
	});

	describe('search', () => {
		beforeEach(() => {
			promptsStore.prompts = [
				makePrompt({ content: 'Reply like a pirate.', id: 'a', name: 'Pirate' }),
				makePrompt({ description: 'For code review', id: 'b', name: 'Reviewer' }),
				makePrompt({ content: 'Use metric units.', id: 'c', name: 'Units' })
			];
		});

		it('returns everything for an empty query', () => {
			expect(promptsStore.search('   ')).toHaveLength(3);
		});

		it('matches name, description and content, ignoring case', () => {
			expect(promptsStore.search('PIRATE').map((p) => p.id)).toEqual(['a']);
			expect(promptsStore.search('code review').map((p) => p.id)).toEqual(['b']);
			expect(promptsStore.search('metric').map((p) => p.id)).toEqual(['c']);
		});

		it('returns nothing when no field matches', () => {
			expect(promptsStore.search('zebra')).toEqual([]);
		});
	});

	describe('the library as a source of prompts', () => {
		const [library] = promptsStore.sources;

		beforeEach(() => {
			promptsStore.prompts = [
				makePrompt({ description: 'Short answers', id: 'a' }),
				makePrompt({ content: 'Reply like a pirate.', id: 'b', name: 'Pirate' })
			];
		});

		it('comes first among the sources and lists its prompts under its name', async () => {
			expect(library.id).toBe(PROMPT_LIBRARY_SOURCE_ID);
			expect(await library.list()).toEqual([
				{
					argumentCount: 0,
					description: 'Short answers',
					excerpt: 'You are terse.',
					id: 'a',
					origin: PROMPT_LIBRARY_LABEL,
					title: 'Terse'
				},
				{
					argumentCount: 0,
					description: undefined,
					excerpt: 'Reply like a pirate.',
					id: 'b',
					origin: PROMPT_LIBRARY_LABEL,
					title: 'Pirate'
				}
			]);
		});

		it('owns the prompts it holds, and no others', () => {
			expect(library.owns('a')).toBe(true);
			expect(library.owns('mcp:server:prompt')).toBe(false);
		});

		it('attaches a prompt to the message being written as a chip with its text', async () => {
			const files: ChatUploadedFile[] = [];
			const composer: ComposerHandle = {
				addUploadedFile: (file) => void files.push(file),
				closePicker: () => {},
				focusInput: vi.fn(),
				openPicker: () => {},
				updateUploadedFile: () => {}
			};
			const [, pirate] = await library.list();

			library.attach(pirate, composer);

			expect(files).toHaveLength(1);
			expect(files[0]).toMatchObject({
				name: 'Pirate',
				promptId: 'b',
				textContent: 'Reply like a pirate.',
				type: SpecialFileType.PROMPT
			});
			expect(composer.focusInput).toHaveBeenCalled();
		});

		it('gives the text of a prompt, and null for one that is gone', async () => {
			const [, pirate] = await library.list();
			const composer = {} as ComposerHandle;

			expect(await library.resolve(pirate, composer)).toBe('Reply like a pirate.');

			promptsStore.prompts = [];

			expect(await library.resolve(pirate, composer)).toBeNull();
		});
	});
});
