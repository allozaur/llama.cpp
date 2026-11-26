/**
 * promptsStore - The prompts kept in the library, and every source of prompts
 *
 * Mirrors the prompts table through DatabaseService: every mutation awaits the
 * row write, then applies the change to the loaded list. The library is one
 * source of prompts; `sources` lists it with the ones extensions add.
 */

import Library from '@lucide/svelte/icons/library';
import {
	PROMPT_EXCERPT_MAX_LENGTH,
	PROMPT_LIBRARY_LABEL,
	PROMPT_LIBRARY_SOURCE_ID
} from '#lib/constants/index.ts';
import { extensions, type PromptEntry, type PromptSource } from '#lib/extensions/index.ts';
import { DatabaseService } from '#lib/services/database.service.ts';
import type { DatabasePrompt } from '#lib/types/database.js';
import { promptToUploadedFile, uuid } from '#lib/utils/index.ts';
import { browser } from '$app/env';
import { SvelteMap } from 'svelte/reactivity';

/** Line breaks and runs of spaces, which an excerpt shows as one space. */
const WHITESPACE_RUN = /\s+/g;

/** Fields a prompt is built from; the name is required, the description optional. */
export interface PromptDraft {
	name: string;
	content: string;
	description?: string;
}

/** Trims the text fields, dropping an empty description. */
function normalize(draft: PromptDraft): PromptDraft {
	const description = draft.description?.trim();

	return {
		content: draft.content.trim(),
		description: description || undefined,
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

	/** Where prompts come from: the library, then what extensions add, such as MCP servers. */
	get sources(): PromptSource[] {
		return [this.librarySource, ...extensions.contributions('promptSources')];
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

		this.prompts = this.prompts.filter((prompt) => prompt.id !== id);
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
			...prompt,
			content: next.content,
			description: next.description,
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
}

export const promptsStore = new PromptsStore();
