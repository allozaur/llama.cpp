/**
 * promptsStore - The prompts kept in the library, and every source of prompts
 *
 * Mirrors the prompts table through DatabaseService: every mutation awaits the
 * row write, then applies the change to the loaded list. The library is one
 * source of prompts; `sources` lists it with the ones extensions add.
 */

import Library from '@lucide/svelte/icons/library';
import {
	ADVANCED_ENABLED,
	PROMPT_EXCERPT_MAX_LENGTH,
	PROMPT_LIBRARY_LABEL,
	PROMPT_LIBRARY_SOURCE_ID
} from '#lib/chat/constants/index.ts';
import { extensions, type PromptEntry, type PromptSource } from '#lib/chat/extensions/index.ts';
import { DatabaseService } from '#lib/chat/services/database.service.ts';
import { PROMPT_FILE_TOOLS, PromptFilesService } from '#lib/chat/services/prompt-files.service.ts';
import { toolsStore } from '#lib/chat/stores/tools.svelte.ts';
import type { DatabasePrompt } from '#lib/chat/types/database.js';
import {
	isSamePromptFile,
	parsePromptFile,
	promptFileName,
	promptFileStem,
	promptToUploadedFile,
	serializePromptFile,
	uuid
} from '#lib/chat/utils/index.ts';
import { browser } from '$app/env';
import { SvelteMap } from 'svelte/reactivity';

/** Line breaks and runs of spaces, which an excerpt shows as one space. */
const WHITESPACE_RUN = /\s+/g;

/** Fields a prompt is built from; the name is required, the description optional. */
export interface PromptDraft {
	name: string;
	content: string;
	description?: string;
	/** Other lines of the prompt file's frontmatter. */
	frontmatter?: string;
}

/** Trims the text fields, dropping an empty description. */
function normalize(draft: PromptDraft): PromptDraft {
	const description = draft.description?.trim();

	return {
		content: draft.content.trim(),
		description: description || undefined,
		frontmatter: draft.frontmatter?.trim() || undefined,
		name: draft.name.trim()
	};
}

class PromptsStore {
	/** Whether the library was read from the database at least once. */
	isInitialized = $state(false);

	/** All prompts, most recently edited first. */
	prompts = $state<DatabasePrompt[]>([]);

	private initPromise: Promise<void> | null = null;
	/** The library as a source of prompts, the first of `sources`. */
	private readonly librarySource: PromptSource = {
		attach: (entry, composer) => {
			const prompt = this.get(entry.id);

			if (!prompt) return;

			composer.addUploadedFile(promptToUploadedFile(prompt));
			composer.focusInput();
		},
		icon: Library,
		id: PROMPT_LIBRARY_SOURCE_ID,
		label: PROMPT_LIBRARY_LABEL,
		list: async () => {
			await this.initialize();

			return this.prompts.map(
				(prompt): PromptEntry => ({
					argumentCount: 0,
					description: prompt.description,
					excerpt: prompt.content
						.replace(WHITESPACE_RUN, ' ')
						.trim()
						.slice(0, PROMPT_EXCERPT_MAX_LENGTH),
					id: prompt.id,
					origin: PROMPT_LIBRARY_LABEL,
					title: prompt.name
				})
			);
		},
		owns: (promptId) => this.get(promptId) !== undefined,
		resolve: async (entry) => this.get(entry.id)?.content ?? null
	};

	/** The revision each kept list was asked at; a failed list has none, so it is asked again. */
	private readonly listedRevisions = new Map<string, string>();
	private readonly listing = new Map<string, Promise<void>>();
	/** What each source listed, by source id, kept until the page reloads. */
	private readonly listings = new SvelteMap<string, PromptEntry[]>();

	/** The sync that runs, or ran last: the next one waits for it. */
	private syncing: Promise<void> = Promise.resolve();

	/** Whether llama-server offers the tools prompt files are read and written with. */
	get canSyncFiles(): boolean {
		return PROMPT_FILE_TOOLS.every((tool) => toolsStore.hasServerTool(tool));
	}

	/** Where prompts come from: the library, then what extensions add, such as MCP servers. */
	get sources(): PromptSource[] {
		// the Library comes with the advanced build: Llama Chat lists only the MCP servers' prompts
		return [
			...(ADVANCED_ENABLED ? [this.librarySource] : []),
			...extensions.contributions('promptSources')
		];
	}

	/**
	 * Adds a prompt to the library and puts it at the top of the list.
	 *
	 * @param draft - Name, content and optional description
	 * @returns The created prompt, or undefined when the name or content is empty
	 */
	async add(draft: PromptDraft): Promise<DatabasePrompt | undefined> {
		const next = normalize(draft);

		if (!next.name || !next.content) return undefined;

		const prompt: DatabasePrompt = { ...next, id: uuid(), lastModified: Date.now() };

		try {
			await DatabaseService.createPrompt(prompt);
		} catch (error) {
			console.error('Failed to create prompt:', error);

			return undefined;
		}

		this.prompts = [prompt, ...this.prompts];
		void this.sync();

		return prompt;
	}

	get(id: string): DatabasePrompt | undefined {
		return this.prompts.find((prompt) => prompt.id === id);
	}

	/**
	 * Reads every prompt from the database.
	 * Safe to call multiple times: concurrent callers share a single run,
	 * and a failed run can be retried by calling again.
	 */
	initialize(): Promise<void> {
		if (!browser) return Promise.resolve();

		if (this.initPromise) return this.initPromise;

		this.initPromise = (async () => {
			try {
				this.prompts = await DatabaseService.getAllPrompts();
				this.isInitialized = true;
			} catch (error) {
				console.error('Failed to load prompts:', error);
				this.initPromise = null;
			}
		})();

		return this.initPromise;
	}

	/** The prompts a source listed; undefined until it has answered once. */
	listingOf(source: PromptSource): PromptEntry[] | undefined {
		return this.listings.get(source.id);
	}

	/**
	 * Asks the sources for their prompts: the library each time, as it is the app's own table,
	 * and another source once, or again when its revision changed. Each source's list lands on
	 * its own, and a source that fails leaves the others' prompts.
	 */
	async loadListings(): Promise<void> {
		// the folder's files are read behind the lists, which follow when a prompt changed
		if (this.canSyncFiles) void this.sync();

		await Promise.all(
			this.sources.filter((source) => this.needsListing(source)).map((source) => this.list(source))
		);
	}

	/**
	 * Deletes a prompt. Messages made from it keep their content.
	 *
	 * @param id - Prompt ID
	 */
	async remove(id: string): Promise<void> {
		try {
			await DatabaseService.deletePrompt(id);
		} catch (error) {
			console.error('Failed to delete prompt:', error);

			return;
		}

		const file = this.get(id)?.file;

		this.prompts = this.prompts.filter((prompt) => prompt.id !== id);

		if (file && this.canSyncFiles) {
			// after a sync that runs, which would write the file again
			this.syncing = this.syncing
				.then(() => PromptFilesService.remove(file.name))
				.catch((error) => console.error('Failed to remove a prompt file:', error));
		}
	}

	/**
	 * Matches prompts by name, description or content, ignoring case.
	 * An empty query returns every prompt.
	 *
	 * @param query - Text to look for
	 */
	search(query: string): DatabasePrompt[] {
		const q = query.trim().toLowerCase();

		if (!q) return this.prompts;

		return this.prompts.filter(
			(prompt) =>
				prompt.name.toLowerCase().includes(q) ||
				(prompt.description?.toLowerCase().includes(q) ?? false) ||
				prompt.content.toLowerCase().includes(q)
		);
	}

	/**
	 * Brings the library and the prompts folder in step, where llama-server offers its file
	 * tools: a file that is new or was edited becomes its prompt, then a prompt that is new
	 * or was edited becomes its file. Edited on both sides, the file wins. A prompt whose file
	 * is gone gets it back: only deleting the prompt removes both.
	 */
	sync(): Promise<void> {
		this.syncing = this.syncing
			.then(() => this.runSync())
			.catch((error) => console.error('Failed to sync the prompt files:', error));

		return this.syncing;
	}

	/**
	 * Edits a prompt and bumps its `lastModified`. An empty name keeps the current one.
	 *
	 * @param id - Prompt ID
	 * @param changes - The fields to change
	 */
	async update(id: string, changes: Partial<PromptDraft>): Promise<void> {
		const prompt = this.get(id);

		if (!prompt) return;

		const next = normalize({ ...prompt, ...changes });

		if (!next.content) return;

		const updated: DatabasePrompt = {
			// a plain copy: the database cannot store the list's reactive rows
			...($state.snapshot(prompt) as DatabasePrompt),
			content: next.content,
			description: next.description,
			frontmatter: next.frontmatter,
			lastModified: Date.now(),
			name: next.name || prompt.name
		};

		try {
			await DatabaseService.updatePrompt(id, updated);
		} catch (error) {
			console.error('Failed to update prompt:', error);

			return;
		}

		this.prompts = this.prompts.map((p) => (p.id === id ? updated : p));
		void this.sync();
	}

	private fileNames(): string[] {
		return this.prompts.flatMap((prompt) => (prompt.file ? [prompt.file.name] : []));
	}

	private list(source: PromptSource): Promise<void> {
		const running = this.listing.get(source.id);

		if (running) return running;

		const revision = source.revision?.() ?? '';
		const run = source
			.list()
			.then((entries) => {
				this.listings.set(source.id, entries);
				this.listedRevisions.set(source.id, revision);
			})
			.catch((error) => {
				console.error(`Failed to list the prompts of ${source.label}:`, error);
				this.listings.set(source.id, []);
				this.listedRevisions.delete(source.id);
			})
			.finally(() => this.listing.delete(source.id));

		this.listing.set(source.id, run);

		return run;
	}

	private needsListing(source: PromptSource): boolean {
		if (source === this.librarySource) return true;

		return this.listedRevisions.get(source.id) !== (source.revision?.() ?? '');
	}

	private async runSync(): Promise<void> {
		if (!this.canSyncFiles) return;

		await this.initialize();

		const files = await PromptFilesService.list();
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- local to one sync
		const read = new Map<string, DatabasePrompt>();

		for (const file of files) {
			const fields = parsePromptFile(file.text, promptFileStem(file.name));

			// a file without text is no prompt
			if (!fields.content) continue;

			const prompt =
				this.prompts.find((p) => p.file?.name === file.name) ??
				// a prompt this browser has not linked yet, e.g. written to the folder by another
				this.prompts.find((p) => !p.file && isSamePromptFile(p, fields));

			if (prompt?.file?.text === file.text) {
				read.set(file.name, prompt);

				continue;
			}

			const synced: DatabasePrompt = {
				...(prompt ?? { id: uuid() }),
				...fields,
				file: { ...file },
				lastModified: prompt && isSamePromptFile(prompt, fields) ? prompt.lastModified : Date.now()
			};

			await this.store(synced, !prompt);
			read.set(file.name, synced);
		}

		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- local to one sync
		const taken = new Set([...files.map((file) => file.name), ...this.fileNames()]);

		for (const prompt of this.prompts) {
			const file = prompt.file && read.get(prompt.file.name) ? prompt.file : undefined;

			if (file && isSamePromptFile(prompt, parsePromptFile(file.text))) continue;

			const name = prompt.file?.name ?? promptFileName(prompt.name, taken);
			const text = serializePromptFile(prompt);

			taken.add(name);
			await PromptFilesService.write(name, text);
			await this.store({ ...prompt, file: { name, text } }, false);
		}

		// what the + menu and /prompt list follows the files
		if (this.listings.has(this.librarySource.id)) await this.list(this.librarySource);
	}

	/** Writes a synced prompt to the database and to the loaded list, a new one at its top. */
	private async store(prompt: DatabasePrompt, isNew: boolean): Promise<void> {
		const row = $state.snapshot(prompt) as DatabasePrompt;

		if (isNew) {
			await DatabaseService.createPrompt(row);
			this.prompts = [row, ...this.prompts];

			return;
		}

		await DatabaseService.updatePrompt(row.id, row);
		this.prompts = this.prompts.map((p) => (p.id === row.id ? row : p));
	}
}

export const promptsStore = new PromptsStore();
