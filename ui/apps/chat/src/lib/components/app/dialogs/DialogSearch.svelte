<script lang="ts">
	import { SheetHeader } from '@ggml-org/llama-ui/app/sheets';
	import { SHEET_CONTENT_CLASS } from '@ggml-org/llama-ui/constants';
	import * as Dialog from '@ggml-org/llama-ui/ui/dialog';
	import * as Drawer from '@ggml-org/llama-ui/ui/drawer';
	import {
		Archive,
		ArrowDown,
		ArrowLeft,
		ArrowUp,
		Blocks,
		ChevronDown,
		CornerDownLeft,
		Loader2,
		MessageSquare,
		Pin,
		Search,
		X
	} from '@lucide/svelte';
	import { ActionIcon, ModelOrgAvatar } from '#lib/components/app/index.ts';
	import { ModelsDiscoverDetailsContainer } from '#lib/components/app/models/discover/index.ts';
	import type { SettingsAdvancedSection } from '#lib/constants/index.ts';
	import {
		CONVERSATION_SEARCH_CONTENT_DEBOUNCE_MS,
		CONVERSATION_SEARCH_CONTENT_LIMIT,
		CONVERSATION_SEARCH_HUB_DEBOUNCE_MS,
		CONVERSATION_SEARCH_HUB_LIMIT,
		CONVERSATION_SEARCH_MATCH_LIMIT,
		CONVERSATION_SEARCH_RECENT_LIMIT,
		CONVERSATION_SEARCH_SECTION_LIMIT,
		DISCOVER_ICON,
		ICON_CLASS_DEFAULT,
		ICON_CLASS_SM,
		ICON_CLASS_XS,
		SEARCH_CLOSE_TEXT,
		SEARCH_HUB_FILTER_PREFIX,
		SEARCH_HUB_SECTION_IDS,
		SEARCH_MCP_SERVER_STATE_TEXT,
		SEARCH_SECTION_IDS,
		SEARCH_SHEET_TEXT,
		SETTINGS_KEYS,
		SETTINGS_SEARCH_TEXT,
		SETTINGS_SECTION_SLUGS,
		settingsChatSections,
		settingsSearchSections,
		SHEET_FULL_HEIGHT_CLASS
	} from '#lib/constants/index.ts';
	import { KeyboardKey } from '#lib/enums/index.ts';
	import { useDebouncedSearch } from '#lib/hooks/use-debounced-search.svelte.ts';
	import { useToolsPanel } from '#lib/hooks/use-tools-panel.svelte.ts';
	import {
		type ConversationContentMatch,
		ConversationSearchService,
		HuggingFaceService
	} from '#lib/services/index.ts';
	import { RouterService } from '#lib/services/router.service.ts';
	import { agenticMode } from '#lib/stores/agentic-mode.svelte.ts';
	import {
		conversationsStore,
		deviceStore,
		modelsDiscoverStore,
		serverStore,
		settingsStore,
		toolsStore,
		uiStore
	} from '#lib/stores/index.ts';
	import type { DatabaseSession } from '#lib/types/database.js';
	import type { HfModelInfo } from '#lib/types/huggingface.js';
	import type { SettingsTarget } from '#lib/types/index.ts';
	import type { ConversationSearchSnippet } from '#lib/utils/conversation-search.ts';
	import {
		formatRelativeTime,
		isIMEComposing,
		orgOf,
		searchSettingsSections
	} from '#lib/utils/index.ts';
	import { goto } from '#lib/utils/navigation.ts';
	import { type Component, untrack } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';

	interface Props {
		/** Goes to a picked chat; the sidebar passes its own, which steps it aside on a phone. */
		navigate?: (go: () => Promise<unknown>) => void;
		open: boolean;
		/** Opens the settings on a setting picked from the settings section. */
		onOpenSetting?: (target: SettingsTarget) => void;
	}

	let { navigate = (go) => void go(), onOpenSetting, open = $bindable() }: Props = $props();

	/** A setting the search found, the section it sits in and where it opens. */
	interface SettingHit {
		label: string;
		section: SettingsAdvancedSection;
		target: SettingsTarget;
	}

	interface SearchEntry {
		icon: Component;
		id: string;
		/** A logo shown in place of the icon, e.g. an MCP server's. */
		image?: string;
		label: string;
		meta?: string;
		/** Org whose avatar stands in for the icon, e.g. a Hub model's base org. */
		org?: string;
		pinned?: boolean;
		/** Where the query matched, shown under the label */
		snippet?: ConversationSearchSnippet;
		run: () => void;
	}

	interface SearchSection {
		entries: SearchEntry[];
		/** Renders a toggle under the entries, revealing the chats filed away in the archive. */
		archivedToggle?: boolean;
		/** Whether the category has more results than it shows beside the others. */
		hasMore?: boolean;
		/** What "Show more" holds on to; the title changes with the query, this does not. */
		id: string;
		/** Results still on their way; the section shows while they load. */
		loading?: boolean;
		title: string;
	}

	let query = $state('');
	/** Whether the chats filed away in the archive join the results. */
	let showArchived = $state(false);
	let highlighted = $state(0);
	let inputRef = $state<HTMLInputElement | null>(null);
	/** The Hub repo picked from the results, shown in place of them. */
	let selectedModel = $state<SearchEntry | null>(null);
	/** The category "Show more" opened, alone; without it every category shows its top few. */
	let expandedSection = $state<string | null>(null);
	/** The results' box and its height: what a category on its own fills. */
	let resultsRef = $state<HTMLElement | null>(null);
	let resultsHeight = $state(0);
	/** Rows that box holds under one heading, with "Show more" as its last row. */
	let fitCount = $state(CONVERSATION_SEARCH_SECTION_LIMIT);

	const SECTION_SELECTOR = '[role="group"]';
	const SECTION_HEADING_SELECTOR = 'p';
	const ROW_SELECTOR = '[role="option"]';

	// "hf:" before the query keeps the search to the models on Hugging Face, as a filter does
	const isHubOnly = $derived(query.trimStart().toLowerCase().startsWith(SEARCH_HUB_FILTER_PREFIX));
	const searchTerm = $derived(
		(isHubOnly ? query.trimStart().slice(SEARCH_HUB_FILTER_PREFIX.length) : query).trim()
	);
	const needle = $derived(searchTerm.toLowerCase());

	// the filter stands before the field as a chip, and the field holds what comes after it: the
	// query, or the repo picked with it
	const hasFilterChip = $derived(Boolean(selectedModel) || isHubOnly);
	const fieldText = $derived.by(() => {
		if (selectedModel) return selectedModel.label;

		return isHubOnly ? query.trimStart().slice(SEARCH_HUB_FILTER_PREFIX.length) : query;
	});

	/** Backspace at the start of the field takes the filter away, as it would a letter. */
	function removesFilterChip(event: KeyboardEvent): boolean {
		const field = event.currentTarget;

		return (
			hasFilterChip &&
			event.key === KeyboardKey.BACKSPACE &&
			field instanceof HTMLInputElement &&
			field.selectionStart === 0 &&
			field.selectionEnd === 0
		);
	}

	const limit = $derived(
		needle ? CONVERSATION_SEARCH_MATCH_LIMIT : CONVERSATION_SEARCH_RECENT_LIMIT
	);

	function matches(label: string): boolean {
		return !needle || label.toLowerCase().includes(needle);
	}

	function chatEntry(
		conversation: DatabaseSession,
		snippet?: ConversationSearchSnippet
	): SearchEntry {
		return {
			icon: conversation.archived ? Archive : MessageSquare,
			id: `chat-${conversation.id}`,
			label: conversation.title,
			meta: formatRelativeTime(conversation.lastModified),
			pinned: conversation.pinned,
			run: () => close(() => navigate(() => goto(RouterService.session(conversation.id)))),
			snippet
		};
	}

	const recentConversations = $derived(
		[...conversationsStore.conversations].sort((a, b) => b.lastModified - a.lastModified)
	);

	// a filed-away chat rests out of the results, reachable only through the archive toggle
	const titleMatches = $derived(
		recentConversations.filter((conversation) => matches(conversation.title))
	);

	// a filed-away chat counts toward the toggle whether the query met its title or its
	// messages, so a chat matched only by what was said in it is still uncoverable
	const archivedMatchConversations = $derived.by((): DatabaseSession[] => {
		if (!needle) return [];

		const byId = new SvelteMap<string, DatabaseSession>();

		for (const conversation of titleMatches) {
			if (conversation.archived) byId.set(conversation.id, conversation);
		}

		for (const { conversation } of contentMatches) {
			if (conversation.archived && !byId.has(conversation.id)) {
				byId.set(conversation.id, conversation);
			}
		}

		return [...byId.values()];
	});

	const hasArchivedMatches = $derived(archivedMatchConversations.length > 0);

	// the archive folds itself away once its chats stop matching, and with the query
	$effect(() => {
		if (!hasArchivedMatches) showArchived = false;
	});

	// a category opened on its own gives up no room to its neighbours, so it lists all it has
	const chatEntries = $derived(
		titleMatches
			.filter((conversation) => !conversation.archived)
			// one more than the area holds, so "Show more" knows there is more
			.slice(0, expandedSection === 'chats' ? titleMatches.length : Math.max(limit, fitCount + 1))
			.map((conversation) => chatEntry(conversation))
	);

	// opened on their own, or with the chats, the archived chats list all they have
	const archivedEntries = $derived.by((): SearchEntry[] => {
		if (!showArchived) return [];

		const all = expandedSection === 'chats' || expandedSection === 'archived';

		return archivedMatchConversations
			.slice(0, all ? archivedMatchConversations.length : limit)
			.map((conversation) => chatEntry(conversation));
	});

	// chats found by what was said in them, not by their title; scanned once typing settles
	let contentMatches = $state.raw<ConversationContentMatch[]>([]);

	const contentSearch = useDebouncedSearch({
		canRun: () => open,
		debounceMs: CONVERSATION_SEARCH_CONTENT_DEBOUNCE_MS,
		getQuery: () => searchTerm,
		run: async (term, _signal, isCurrent) => {
			// a chat already listed by its title is not scanned again
			const byTitle = new Set(titleMatches.map((conversation) => conversation.id));

			try {
				const found = await ConversationSearchService.searchContent(
					recentConversations.filter((conversation) => !byTitle.has(conversation.id)),
					term,
					{ isCurrent, limit: CONVERSATION_SEARCH_CONTENT_LIMIT }
				);

				if (isCurrent()) contentMatches = found;
			} catch {
				if (isCurrent()) contentMatches = [];
			}
		}
	});

	const contentEntries = $derived(
		needle
			? contentMatches
					// a filed-away chat does not slip in through its messages: it shows in Archived
					.filter(({ conversation }) => !conversation.archived)
					.map(({ conversation, snippet }) => ({
						...chatEntry(conversation, snippet),
						id: `message-${conversation.id}`
					}))
			: []
	);

	// Discover data: the catalog suggestions, and Hugging Face matches once typing settles
	const isDiscoverEnabled = $derived(uiStore.isDiscoverEnabled);

	// the catalog loads once a session; opening the search asks for it if it has not yet.
	// untracked: fetch() toggles its loading flag synchronously
	$effect(() => {
		if (open && isDiscoverEnabled) untrack(() => void modelsDiscoverStore.fetch());
	});

	/** A Hub repo as a result; picking it shows the repo's details under the search. */
	function modelEntry(model: HfModelInfo, section: string): SearchEntry {
		const range = modelsDiscoverStore.cachedSizeRangeFor(model.id);
		const entry: SearchEntry = {
			icon: DISCOVER_ICON,
			id: `${section}-${model.id}`,
			label: model.id,
			meta: range
				? HuggingFaceService.formatSizeRange(range.min, range.max)
				: `${HuggingFaceService.formatDownloads(model.downloads)} downloads`,
			// the model's own org, the way the model cards show it
			org: orgOf(HuggingFaceService.getBaseModels(model)[0]) || orgOf(model.id),
			run: () => (selectedModel = entry)
		};

		return entry;
	}

	/** Back to the field, for the keys; a phone's keyboard stays down until the field is tapped. */
	function focusField() {
		if (!deviceStore.isMobile) inputRef?.focus();
	}

	/** Back from a picked repo to the results it was picked from. */
	function clearSelectedModel() {
		selectedModel = null;
		focusField();
	}

	/** One category on its own, to read past the few it shows beside the others. */
	function showSection(id: string) {
		expandedSection = id;
		highlighted = 0;
	}

	/** Back from a single category to the top results of every one. */
	function collapseSection() {
		expandedSection = null;
		highlighted = 0;
		focusField();
	}

	/** A phone sheet's back key: from a picked repo, then from a single category. */
	function stepBack() {
		if (selectedModel) clearSelectedModel();
		else collapseSection();
	}

	const suggestedEntries = $derived.by((): SearchEntry[] => {
		if (!isDiscoverEnabled || !needle) return [];

		const inCatalog = modelsDiscoverStore.catalogModels.filter((model) => matches(model.id));

		return inCatalog
			.slice(0, expandedSection === SEARCH_SECTION_IDS.SUGGESTED ? inCatalog.length : limit)
			.map((model) => modelEntry(model, 'suggested'));
	});

	// the dialog keeps its own results: the Discover search stays as it was
	let hubResults = $state.raw<HfModelInfo[]>([]);

	const hubSearch = useDebouncedSearch({
		canRun: () => open && isDiscoverEnabled,
		debounceMs: CONVERSATION_SEARCH_HUB_DEBOUNCE_MS,
		getQuery: () => searchTerm,
		run: async (term, _signal, isCurrent) => {
			try {
				const results = await HuggingFaceService.searchByQuery(term, {
					limit: CONVERSATION_SEARCH_HUB_LIMIT
				});

				if (isCurrent()) hubResults = modelsDiscoverStore.baseOrgFirst(results);
			} catch {
				// offline or rate limited: the local results stand on their own
				if (isCurrent()) hubResults = [];
			}
		}
	});

	$effect(() => {
		const term = searchTerm;
		const isOpen = open;
		const withHub = isDiscoverEnabled;

		untrack(() => {
			if (!isOpen || !term) {
				contentSearch.cancel();
				hubSearch.cancel();
				contentMatches = [];
				hubResults = [];

				return;
			}

			contentSearch.setLoading(true);
			contentSearch.run(term);

			if (!withHub) {
				hubSearch.cancel();
				hubResults = [];

				return;
			}

			hubSearch.setLoading(true);
			hubSearch.run(term);
		});
	});

	// a suggestion that matches is listed once, under the suggestions
	const hubEntries = $derived.by((): SearchEntry[] => {
		if (!needle) return [];

		const suggested = new Set(suggestedEntries.map((entry) => entry.label));

		return hubResults
			.filter((model) => !suggested.has(model.id))
			.map((model) => modelEntry(model, 'hub'));
	});

	// the MCP servers set up here, on or off; the list is asked for when the search opens.
	// untracked: the refresh sets the loading flags it reads
	const toolsPanel = useToolsPanel();

	$effect(() => {
		if (open) untrack(() => toolsPanel.handleOpen());
	});

	/** An MCP server as a result; picking it goes to where MCP servers are set up. */
	function mcpServerEntry(key: string, label: string, image: string | null, on: boolean) {
		return {
			icon: Blocks,
			id: `mcp-server-${key}`,
			image: image ?? undefined,
			label,
			meta: on ? SEARCH_MCP_SERVER_STATE_TEXT.ON : SEARCH_MCP_SERVER_STATE_TEXT.OFF,
			run: () => close(() => uiStore.openSettingsSection(SETTINGS_SECTION_SLUGS.EXTENSIONS))
		};
	}

	const mcpServerEntries = $derived.by((): SearchEntry[] => {
		if (!needle) return [];

		return [
			...toolsPanel.providerGroups.map((group) =>
				mcpServerEntry(
					group.key,
					group.label,
					toolsStore.getGroupIcon(group),
					toolsPanel.isGroupChecked(group)
				)
			),
			...toolsPanel.offGroups.map((group) =>
				mcpServerEntry(group.key, group.label, group.icon, false)
			)
		].filter((entry) => matches(entry.label));
	});

	// a model whose repo is named by the query counts for more than a chat that only mentions it:
	// with no chat titled so, the models come before the matches in messages
	const modelsLead = $derived(
		chatEntries.length === 0 &&
			[...suggestedEntries, ...hubEntries].some((entry) => matches(entry.label))
	);

	// the settings a query finds, as the settings show them for this server: those named by it
	// first, then those it finds in their help or their section
	const settingEntries = $derived.by((): SearchEntry[] => {
		if (!needle) return [];

		const found = searchSettingsSections(
			settingsSearchSections({
				apiKeyRequired: serverStore.asksForApiKey !== false,
				mcpServersShown: settingsChatSections(
					agenticMode.fromServer,
					settingsStore.config[SETTINGS_KEYS.ENABLE_MCP] !== false || toolsStore.serverRunsMcp,
					false
				).some((section) => section.slug === SETTINGS_SECTION_SLUGS.EXTENSIONS),
				serverOffersTools: agenticMode.fromServer
			}),
			query,
			deviceStore.isMobile
		).flatMap((section): SettingHit[] =>
			section.hasOwnPage
				? [{ label: section.title, section, target: { slug: section.slug } }]
				: (section.fields ?? []).map((field) => ({
						label: field.label,
						section,
						target: { key: field.key, slug: section.slug }
					}))
		);
		const named = found.filter((entry) => matches(entry.label));
		const rest = found.filter((entry) => !matches(entry.label));
		const entries = [...named, ...rest];

		return entries
			.slice(0, expandedSection === 'settings' ? entries.length : limit)
			.map(({ label, section, target }) => ({
				icon: section.icon,
				id: `setting-${target.key ?? target.slug}`,
				label,
				meta: section.title,
				run: () => close(() => onOpenSetting?.(target))
			}));
	});

	// what the query finds, and nothing else: your own chats first, then what is set up here; the
	// Hub answers last, so it comes last and never moves a row above it, unless its models lead.
	// Prompts, media and projects join as sections of their own
	const sections = $derived.by((): SearchSection[] => {
		const chats = {
			archivedToggle: hasArchivedMatches,
			entries: chatEntries,
			id: 'chats',
			title: needle ? 'Chats' : 'Recents'
		};
		const archived = { entries: archivedEntries, id: 'archived', title: 'Archived' };
		const messages = {
			entries: contentEntries,
			id: 'messages',
			loading: contentSearch.isSearching && !!needle,
			title: 'In messages'
		};
		const mcpServers = { entries: mcpServerEntries, id: 'mcp-servers', title: 'MCP servers' };
		const settings = {
			entries: settingEntries,
			id: 'settings',
			title: SETTINGS_SEARCH_TEXT.SECTION
		};
		const models = [
			{ entries: suggestedEntries, id: SEARCH_SECTION_IDS.SUGGESTED, title: 'Suggested models' },
			{
				entries: hubEntries,
				id: SEARCH_SECTION_IDS.HUB,
				loading: hubSearch.isSearching && !!needle,
				title: 'On Hugging Face'
			}
		];
		const ordered: SearchSection[] = modelsLead
			? [chats, archived, mcpServers, settings, ...models, messages]
			: [chats, archived, messages, mcpServers, settings, ...models];

		// the Chats section stays for its archive toggle even with no chat of its own to show
		return ordered.filter(
			(section) =>
				(section.entries.length > 0 || section.loading || section.archivedToggle) &&
				(!isHubOnly || SEARCH_HUB_SECTION_IDS.includes(section.id))
		);
	});

	// before typing there are only the recent chats: they take the whole area, as many as it holds,
	// with "Show more" at its end
	const fillsArea = $derived(!needle && !expandedSection && sections.length === 1);
	const sectionLimit = $derived(fillsArea ? fitCount : CONVERSATION_SEARCH_SECTION_LIMIT);

	// the rows that area holds under its heading, the last of them left to "Show more"
	$effect(() => {
		void resultsHeight;

		if (!fillsArea || !resultsRef) return;

		const group = resultsRef.querySelector<HTMLElement>(SECTION_SELECTOR);
		const heading = group?.querySelector<HTMLElement>(SECTION_HEADING_SELECTOR);
		const row = group?.querySelector<HTMLElement>(ROW_SELECTOR);

		if (!group || !heading || !row) return;

		const box = getComputedStyle(resultsRef);
		const gap = parseFloat(getComputedStyle(group).rowGap) || 0;
		const room =
			resultsRef.clientHeight -
			parseFloat(box.paddingTop) -
			parseFloat(box.paddingBottom) -
			heading.offsetHeight;

		fitCount = Math.max(
			CONVERSATION_SEARCH_SECTION_LIMIT,
			Math.floor(room / (row.offsetHeight + gap)) - 1
		);
	});

	// every category keeps its top few beside the others; the one opened by "Show more" stands
	// alone with all of its results
	const visibleSections = $derived.by((): SearchSection[] => {
		if (expandedSection) {
			return (
				sections
					// the archived chats a query found stay with the chats they were filed from
					.filter(
						(section) =>
							section.id === expandedSection ||
							(expandedSection === 'chats' && section.id === 'archived')
					)
					.map((section) => ({ ...section, hasMore: false }))
			);
		}

		return sections.map((section) => ({
			...section,
			entries: section.entries.slice(0, sectionLimit),
			hasMore: section.entries.length > sectionLimit
		}));
	});

	const entries = $derived(visibleSections.flatMap((section) => section.entries));
	const activeIndex = $derived(Math.min(highlighted, entries.length - 1));

	const emptyMessage = $derived(needle ? 'No results found' : 'No chats yet');

	/** Closes the search first, so a dialog opened by `next` takes the focus. */
	function close(next: () => void) {
		handleOpenChange(false);
		next();
	}

	function move(step: number) {
		if (entries.length === 0) return;

		highlighted = (activeIndex + step + entries.length) % entries.length;
		document.getElementById(`search-result-${highlighted}`)?.scrollIntoView({ block: 'nearest' });
	}

	function handleKeydown(event: KeyboardEvent) {
		// while an IME is composing, Enter confirms a candidate and the arrows move through them
		if (isIMEComposing(event)) return;

		if (removesFilterChip(event)) {
			event.preventDefault();
			query = fieldText;
			selectedModel = null;

			return;
		}

		// a picked repo replaces the results: there is nothing to move through or open
		if (selectedModel) return;

		if (event.key === KeyboardKey.ARROW_DOWN) {
			event.preventDefault();
			move(1);
		} else if (event.key === KeyboardKey.ARROW_UP) {
			event.preventDefault();
			move(-1);
		} else if (event.key === KeyboardKey.ENTER) {
			event.preventDefault();
			entries[activeIndex]?.run();
		}
	}

	function handleOpenChange(nextOpen: boolean) {
		if (!nextOpen) {
			query = '';
			highlighted = 0;
			selectedModel = null;
			showArchived = false;
			expandedSection = null;
		}

		open = nextOpen;
	}
</script>

{#snippet hint(label: string, keys: (string | Component)[])}
	<span class="flex items-center gap-1.5">
		{label}

		<span class="flex items-center gap-1">
			{#each keys as Key, index (index)}
				<kbd
					class="inline-flex h-5 min-w-5 items-center justify-center rounded border border-border/60 px-1 font-sans text-caption"
				>
					{#if typeof Key === 'string'}
						{Key}
					{:else}
						<Key class={ICON_CLASS_XS} />
					{/if}
				</kbd>
			{/each}
		</span>
	</span>
{/snippet}

{#snippet row(entry: SearchEntry, index: number | null, isActive: boolean)}
	<button
		aria-selected={isActive}
		class="flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-body-sm transition-colors max-md:rounded-xl max-md:py-3 max-md:text-body {isActive
			? 'bg-accent text-accent-foreground'
			: ''}"
		id={index === null ? undefined : `search-result-${index}`}
		onclick={entry.run}
		onmousemove={() => {
			if (index !== null) highlighted = index;
		}}
		role="option"
		tabindex={-1}
		type="button"
	>
		{#if entry.org && HuggingFaceService.isEnabled()}
			<ModelOrgAvatar class="shrink-0" org={entry.org} size="size-icon-md" />
		{:else if entry.image}
			<img alt="" class="{ICON_CLASS_DEFAULT} shrink-0 rounded-sm" src={entry.image} />
		{:else}
			<entry.icon class="{ICON_CLASS_DEFAULT} shrink-0 text-muted-foreground" />
		{/if}

		{#if entry.snippet}
			<span class="flex min-w-0 flex-1 flex-col">
				<span class="truncate">{entry.label}</span>

				<span class="truncate text-caption text-muted-foreground">
					{entry.snippet.before}<mark class="bg-transparent font-medium text-foreground"
						>{entry.snippet.match}</mark
					>{entry.snippet.after}
				</span>
			</span>
		{:else}
			<span class="min-w-0 flex-1 truncate">{entry.label}</span>
		{/if}

		{#if entry.pinned}
			<Pin aria-label="Pinned" class="{ICON_CLASS_SM} shrink-0 text-muted-foreground" />
		{/if}

		{#if entry.meta}
			<span class="max-w-2/5 shrink-0 truncate text-caption text-muted-foreground">
				{entry.meta}
			</span>
		{/if}

		{#if index !== null}
			<CornerDownLeft
				class="{ICON_CLASS_SM} shrink-0 max-md:hidden text-muted-foreground {isActive
					? 'opacity-100'
					: 'opacity-0'}"
			/>
		{/if}
	</button>
{/snippet}

{#snippet field()}
	{#if hasFilterChip}
		<!-- the filter, set apart from the words it narrows; they start right at its edge, the
		     row's gap and the field's own inset taken back -->
		<span
			class="-mr-2.5 shrink-0 rounded-md bg-surface-info px-1.5 py-0.5 text-title font-normal text-fg-info"
		>
			{SEARCH_HUB_FILTER_PREFIX}
		</span>
	{/if}

	<input
		bind:this={inputRef}
		aria-activedescendant={entries.length > 0 && !selectedModel
			? `search-result-${activeIndex}`
			: undefined}
		aria-controls="search-results"
		aria-expanded="true"
		autocomplete="off"
		class="h-10 min-w-0 flex-1 border-0 bg-transparent px-1 text-title font-normal outline-none placeholder:text-muted-foreground focus:outline-none focus-visible:ring-0"
		oninput={(event) => {
			// typing over a picked repo's name searches again, still among the models
			query = `${hasFilterChip ? SEARCH_HUB_FILTER_PREFIX : ''}${event.currentTarget.value}`;
			highlighted = 0;
			selectedModel = null;
			expandedSection = null;
		}}
		onkeydown={handleKeydown}
		placeholder="Search"
		role="combobox"
		spellcheck={false}
		value={fieldText}
	/>
{/snippet}

{#snippet results()}
	{#if selectedModel}
		<!-- the details pane leaves its right edge to its host, as Discover pads it -->
		<div
			class={[
				'min-h-0 flex-1 overflow-y-auto',
				deviceStore.isMobile ? 'px-4 pb-[max(1rem,var(--safe-area-bottom))]' : 'pr-6'
			]}
		>
			<ModelsDiscoverDetailsContainer compact modelId={selectedModel.label} />
		</div>
	{:else}
		<div
			bind:clientHeight={resultsHeight}
			bind:this={resultsRef}
			class={[
				'flex min-h-0 flex-1 flex-col overflow-y-auto',
				deviceStore.isMobile ? 'px-2 pb-[max(1rem,var(--safe-area-bottom))]' : 'p-2'
			]}
			id="search-results"
			role="listbox"
		>
			{#if expandedSection}
				<!-- the other categories are a click away again; a phone sheet's back key leads there -->
				<button
					class="mb-1 flex w-full shrink-0 cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-body-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground max-md:hidden"
					onclick={collapseSection}
					type="button"
				>
					<ArrowLeft class="{ICON_CLASS_DEFAULT} shrink-0" />

					<span class="min-w-0 flex-1 truncate">All results</span>
				</button>
			{/if}

			{#each visibleSections as section, sectionIndex (section.id)}
				{@const offset = visibleSections
					.slice(0, sectionIndex)
					.reduce((total, previous) => total + previous.entries.length, 0)}

				<div
					class={[
						'flex flex-col gap-0.5',
						sectionIndex > 0 && 'mt-3',
						// alone before typing, it reaches the end of the area, where "Show more" sits
						fillsArea ? 'flex-1' : 'shrink-0'
					]}
					role="group"
				>
					<p
						class="flex items-center gap-1.5 px-2.5 pt-1 pb-1.5 text-label-sm text-muted-foreground"
					>
						{section.title}

						{#if section.loading}
							<Loader2 aria-label="Searching" class="{ICON_CLASS_XS} animate-spin" />
						{/if}
					</p>

					{#each section.entries as entry, entryIndex (entry.id)}
						{@const index = offset + entryIndex}
						{@const isActive = index === activeIndex && !deviceStore.isMobile}

						<!-- a phone has no keyboard to move a highlight with: no row is lit there -->
						{@render row(entry, index, isActive)}
					{/each}

					{#if section.hasMore}
						<!-- the rest of this category, on its own, with the way back above it -->
						<button
							class={[
								'flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-body-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground max-md:rounded-xl max-md:py-3 max-md:text-body',
								fillsArea ? 'mt-auto' : 'mt-0.5'
							]}
							onclick={() => showSection(section.id)}
							type="button"
						>
							<ChevronDown class="{ICON_CLASS_DEFAULT} shrink-0" />

							<span class="min-w-0 flex-1 truncate">Show more</span>
						</button>
					{/if}

					{#if section.archivedToggle}
						<!-- the filed-away chats a query matched, one click away -->
						<button
							class="text-muted-foreground hover:text-foreground flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-body-sm transition-colors max-md:rounded-xl max-md:py-3"
							onclick={() => {
								showArchived = !showArchived;
								highlighted = 0;
							}}
							type="button"
						>
							<Archive class="{ICON_CLASS_DEFAULT} shrink-0" />

							<span class="min-w-0 flex-1 truncate">
								{#if showArchived}
									Hide archived
								{:else}
									Show {archivedMatchConversations.length} archived
								{/if}
							</span>
						</button>
					{/if}
				</div>
			{:else}
				<p class="px-3 py-12 text-center text-body-sm text-muted-foreground">{emptyMessage}</p>
			{/each}
		</div>
	{/if}
{/snippet}

{#snippet hints()}
	<div
		class="flex items-center gap-5 border-t border-border/30 px-4 py-2.5 text-caption text-muted-foreground dark:border-border/20"
	>
		{#if selectedModel}
			{@render hint('Back', ['Esc'])}
		{:else}
			{@render hint('Close', ['Esc'])}

			{@render hint('Navigate', [ArrowUp, ArrowDown])}

			<span class="ml-auto">{@render hint('Open', [CornerDownLeft])}</span>
		{/if}
	</div>
{/snippet}

<!-- a phone lists the results in a sheet with the field on top, under its title: at the foot,
     iOS Safari scrolls the page to keep the focused field above the keyboard; elsewhere a dialog
     with the field over the results -->
{#if deviceStore.isMobile}
	<Drawer.Root
		bind:open={() => open, (next) => handleOpenChange(next)}
		shouldScaleBackground={false}
	>
		<Drawer.Content
			class={['gap-0 overflow-hidden', SHEET_FULL_HEIGHT_CLASS, SHEET_CONTENT_CLASS]}
			onOpenAutoFocus={(event) => event.preventDefault()}
		>
			<SheetHeader
				canGoBack={Boolean(selectedModel || expandedSection)}
				class="pb-5"
				onBack={stepBack}
				title={SEARCH_SHEET_TEXT.TITLE}
			/>

			<Drawer.Description class="sr-only">{SEARCH_SHEET_TEXT.DESCRIPTION}</Drawer.Description>

			<!-- as far from the results' first heading (its own top inset counted) as from the title -->
			<div class="shrink-0 px-4 pb-4">
				<div
					class="flex h-12 items-center gap-2 rounded-(--chat-form-single-row-radius) bg-(--surface-glass) px-4"
				>
					<Search class="{ICON_CLASS_DEFAULT} shrink-0 text-muted-foreground" />

					{@render field()}
				</div>
			</div>

			{@render results()}
		</Drawer.Content>
	</Drawer.Root>
{:else}
	<Dialog.Root onOpenChange={handleOpenChange} {open}>
		<Dialog.Content
			class="top-[12%] flex h-[min(36rem,76dvh)]! w-[calc(100%-2rem)] max-w-3xl! translate-y-0 flex-col gap-0 overflow-hidden rounded-xl p-0"
			onEscapeKeydown={(event) => {
				// Esc steps back from a picked repo, then from a single category, before it closes
				if (!selectedModel && !expandedSection) return;

				event.preventDefault();
				stepBack();
			}}
			onOpenAutoFocus={(event) => {
				event.preventDefault();
				inputRef?.focus();
			}}
		>
			<Dialog.Title class="sr-only">Search</Dialog.Title>

			<div class="border-b border-border/30 px-4 py-3 dark:border-border/20">
				<div class="flex items-center gap-2">
					{@render field()}

					<!-- from a picked repo it leads back to the results, and from them out of the search -->
					<ActionIcon
						ariaLabel={selectedModel ? SEARCH_CLOSE_TEXT.BACK : SEARCH_CLOSE_TEXT.CLOSE}
						class="size-8 shrink-0 text-muted-foreground"
						icon={X}
						iconSize={ICON_CLASS_DEFAULT}
						onclick={() => (selectedModel ? clearSelectedModel() : handleOpenChange(false))}
					/>
				</div>
			</div>

			{@render results()}

			{@render hints()}
		</Dialog.Content>
	</Dialog.Root>
{/if}
