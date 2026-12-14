import type { PromptEntry, PromptSource } from '#lib/chat/extensions/index.ts';
import { promptsStore } from '#lib/chat/stores/index.ts';

/** The prompts one source offers, under the source's heading in a list. */
export interface PromptGroup {
	entries: PromptEntry[];
	source: PromptSource;
}

/** A prompt with the source that offers it. */
export interface PromptItem {
	entry: PromptEntry;
	source: PromptSource;
}

function matches(entry: PromptEntry, query: string): boolean {
	return (
		entry.title.toLowerCase().includes(query) ||
		(entry.description?.toLowerCase().includes(query) ?? false) ||
		entry.origin.toLowerCase().includes(query)
	);
}

/**
 * The prompts of every source, for a list that shows them together: the chat form's
 * prompt picker and its Prompt list. The sources are asked when a list first opens;
 * what they answer is kept in the prompts store, so a list opened again has it at once.
 */
export function usePromptList() {
	let searchQuery = $state('');

	/** What the sources have listed so far. A source switched off no longer shows. */
	const loaded = $derived<PromptGroup[]>(
		promptsStore.sources.flatMap((source) => {
			const entries = promptsStore.listingOf(source);

			return entries ? [{ entries, source }] : [];
		})
	);
	/** The sources still to answer for the first time, each drawn as a skeleton. */
	const pendingSources = $derived(
		promptsStore.sources.filter((source) => !promptsStore.listingOf(source))
	);
	const groups = $derived.by<PromptGroup[]>(() => {
		const query = searchQuery.trim().toLowerCase();

		return loaded
			.map((group) => ({
				entries: query ? group.entries.filter((entry) => matches(entry, query)) : group.entries,
				source: group.source
			}))
			.filter((group) => group.entries.length > 0);
	});
	const items = $derived<PromptItem[]>(
		groups.flatMap((group) => group.entries.map((entry) => ({ entry, source: group.source })))
	);
	/** How many prompts there are before any search. */
	const total = $derived(loaded.reduce((count, group) => count + group.entries.length, 0));

	function load(): Promise<void> {
		return promptsStore.loadListings();
	}

	return {
		get groups() {
			return groups;
		},
		get isLoading() {
			return pendingSources.length > 0;
		},
		get items() {
			return items;
		},
		load,
		get pendingSources() {
			return pendingSources;
		},
		get searchQuery() {
			return searchQuery;
		},
		set searchQuery(value: string) {
			searchQuery = value;
		},
		get total() {
			return total;
		}
	};
}
