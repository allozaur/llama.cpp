<script lang="ts">
	import ChatFormCurrentWorkingDirectoryChip from './ChatFormCurrentWorkingDirectoryChip.svelte';
	import ChatFormCurrentWorkingDirectoryResultsList from './ChatFormCurrentWorkingDirectoryResultsList.svelte';
	import { SearchInput } from '@ggml-org/llama-ui/app/forms';
	import { buttonVariants } from '@ggml-org/llama-ui/ui/button';
	import * as Drawer from '@ggml-org/llama-ui/ui/drawer';
	import * as Popover from '@ggml-org/llama-ui/ui/popover';
	import { FolderOpen, X } from '@lucide/svelte';
	import ChatScreenSidePanelGrip from '#lib/chat/components/app/chat/ChatScreen/ChatScreenSidePanelGrip.svelte';
	import { ChatFormWorktreeToggle } from '#lib/chat/components/app/chat/index.ts';
	import {
		CHAT_FORM_CHIP_SPLIT,
		CHAT_FORM_CHIP_TRANSITION_MS,
		CHAT_FORM_CONTROL_TEXT_CLASS,
		CHAT_FORM_PANEL_GAP_PX,
		CLEAR_FOLDERS_LABEL,
		DEFAULT_MOBILE_BREAKPOINT,
		HOME_TILDE,
		SEARCH,
		UI_DATA_ATTRS
	} from '#lib/chat/constants/index.ts';
	import { BuiltInTool, ChatSidePanel, KeyboardKey, ToolSource } from '#lib/chat/enums/index.ts';
	import { useDebouncedSearch } from '#lib/chat/hooks/use-debounced-search.svelte.ts';
	import { usePickerNavigation } from '#lib/chat/hooks/use-picker-navigation.svelte.ts';
	import { useScrollActiveRow } from '#lib/chat/hooks/use-scroll-active-row.svelte.ts';
	import { ToolsService } from '#lib/chat/services/tools.service.ts';
	import { harnessStore } from '#lib/chat/stores/harness.svelte.ts';
	import {
		chatSidePanelStore,
		conversationsStore,
		deviceStore,
		toolsStore
	} from '#lib/chat/stores/index.ts';
	import type { GlobSearchChildResult } from '#lib/chat/types/glob.js';
	import {
		abbreviateHome,
		canPickNativeFolders,
		isIMEComposing,
		pickNativeFolders,
		runFolderSearch,
		toHomeRelativeQuery
	} from '#lib/chat/utils/index.ts';
	import { page } from '$app/state';
	import { cubicInOut } from 'svelte/easing';

	// Microtask delay so the popover's focus scope tears down first.
	const FOCUS_DELAY_MS = 0;

	interface Props {
		class?: string;
		disabled?: boolean;
		/** The folder the chat's tools run in, the first of `folders`. */
		directory?: string | null;
		/** Every folder the chat works in, which the chip counts and its hover card lists. */
		folders?: string[];
		/** The worktree a folder's tools work in, which the chip's hover card names. */
		worktreeOf?: (folder: string) => string | null | undefined;
		/** Removes a folder, from the chip's hover card. */
		onRemove?: (folder: string) => void;
		/** Controlled open state; the host owns it so the chip, the + menu and the
		 * `/cwd` slash command open the picker through the same path. */
		isOpen: boolean;
		/** The path is typed on the chat input's `/cwd` line: no search field of its own, and
		 * the host forwards the input's keys through `handleKeydown`. */
		inline?: boolean;
		/** Two-way bound query, kept in sync with the text after `/cwd `. */
		query: string;
		/** The chat form's card: the panel opens under it, as wide as it is. */
		anchor?: HTMLElement | null;
		onChange?: (directory: string | null) => void;
		/** Adds the folders chosen in the Finder, in Llama Code's macOS app. */
		onAdd?: (folders: string[]) => void;
		/** Lets the host refocus the chat input after the popover closes. */
		onClose?: () => void;
		/** Fired when the chip is clicked, so the host can add a folder (the Finder's picker or this one). */
		onOpen?: () => void;
		/** Renders the chip trigger; off when the host anchors its own trigger. */
		showChip?: boolean;
		/** Draws the picker in place, as a page of the host's own sheet: no drawer or popover. */
		embedded?: boolean;
		/** Offers the Worktree switch in the picker's footer: a chat not started yet can still choose it. */
		showWorktreeToggle?: boolean;
	}

	let {
		anchor = null,
		class: className = '',
		directory = null,
		disabled = false,
		embedded = false,
		folders = [],
		inline = false,
		isOpen,
		onAdd,
		onChange,
		onClose,
		onOpen,
		onRemove,
		query = $bindable(''),
		showChip = true,
		showWorktreeToggle = false,
		worktreeOf
	}: Props = $props();

	// Browse, the last row: the Finder's picker in Llama Code's macOS app, which gives paths, else the
	// File System Access API where the browser has it (Chrome / Edge / Opera), which gives a name
	const finderSupported = canPickNativeFolders();
	const pickerSupported =
		typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';

	// When the server does not serve file_glob_search or the user disabled
	// it, the picker still opens for manual entry but explains why search is
	// unavailable instead of firing searches that would only fail. Browse is
	// hidden too: it resolves the picked folder name through the same tool.
	const fileSearchKey = $derived(toolsStore.getPermissionKey(BuiltInTool.SERVER_FILE_GLOB_SEARCH));
	// effective policy: the active conversation's tool policy, or global defaults
	// with a coding agent as the harness the tool is not the model's, but the picker still searches with it
	const fileSearchOnServer = $derived(
		harnessStore.isHosted && toolsStore.hasServerTool(BuiltInTool.SERVER_FILE_GLOB_SEARCH)
	);
	const fileSearchEnabled = $derived(
		fileSearchOnServer ||
			(fileSearchKey !== null &&
				conversationsStore.preferences.isToolEnabled(fileSearchKey) &&
				conversationsStore.preferences.isCategoryEnabled(ToolSource.SERVER))
	);
	const searchUnavailableMessage = $derived(
		fileSearchKey === null
			? 'File search is unavailable on this server - type a full path and press Enter'
			: 'File search is disabled - type a full path and press Enter, or enable "Search files" in Settings > Tools'
	);

	let searchInputRef: HTMLInputElement | null = $state(null);

	let queryResults = $state<string[]>([]);
	let searchError = $state<string | null>(null);
	let listContainer = $state<HTMLDivElement | null>(null);

	const nav = usePickerNavigation({
		count: () => queryResults.length,
		isOpen: () => isOpen,
		onClose: closePicker,
		onSelect: (index) => commit(queryResults[index])
	});

	let homeBase = $derived(toolsStore.serverHome);

	// Resolve home eagerly so the chip can abbreviate before the picker opens.
	$effect(() => {
		if (typeof window === 'undefined') return;

		void toolsStore.resolveServerHome();
	});

	// HTML `autofocus` is unreliable on dynamically shown elements.
	$effect(() => {
		if (!isOpen || inline) return;

		setTimeout(() => searchInputRef?.focus(), FOCUS_DELAY_MS);
	});

	$effect(() => {
		if (!isOpen) return;

		const q = query.trim();

		nav.reset(-1);

		if (q && fileSearchEnabled) {
			search.run(q);
		} else {
			search.cancel();
			queryResults = [];
			searchError = null;
			nav.reset(-1);
			searchScope = homeBase ?? HOME_TILDE;
		}
	});

	useScrollActiveRow({
		dataAttr: UI_DATA_ATTRS.RESULT_INDEX,
		getContainer: () => listContainer,
		getCount: () => queryResults.length,
		getIndex: () => nav.hoveredIndex,
		getTrigger: () => nav.scrollTrigger
	});

	let searchScope = $state(HOME_TILDE);

	// An exactly-typed directory is "entered": the shared search lists its
	// children too, so path navigation does not require a trailing slash.
	const search = useDebouncedSearch({
		canRun: () => isOpen && fileSearchEnabled,
		debounceMs: SEARCH.DEBOUNCE_MS,
		getQuery: () => query.trim(),
		run: async (q, signal, isCurrent) => {
			const trimmed = q.trim();

			if (!trimmed) {
				queryResults = [];
				searchError = null;
				nav.reset(-1);
				searchScope = homeBase ?? HOME_TILDE;

				return;
			}

			let hasShown = false;

			// A search starts with its first folder highlighted, and keeps the highlighted one
			// when its deeper results arrive. A stale search must not touch the list: the next
			// one is already running.
			const show = (res: GlobSearchChildResult) => {
				if (!isCurrent()) return;

				const highlighted = hasShown ? queryResults[nav.hoveredIndex] : undefined;

				hasShown = true;
				searchScope = res.exactDir ?? res.args.path;
				queryResults = res.entries.map((e) => e.path).slice(0, SEARCH.MAX_RESULTS_SHOWN);
				searchError = res.error ?? null;

				const kept = highlighted === undefined ? -1 : queryResults.indexOf(highlighted);

				if (kept > 0) {
					nav.reset(kept);
				} else if (queryResults.length > 0) {
					nav.reset(0);
					nav.bumpScroll(); // scroll the list back to the top (first item is hovered)
				} else {
					nav.reset(-1);
				}
			};

			try {
				show(await runFolderSearch(trimmed, homeBase, signal, show));
			} catch (err) {
				if (!isCurrent() || signal.aborted) return;

				queryResults = [];
				nav.reset(-1);
				searchError = err instanceof Error ? err.message : String(err);
			}
		}
	});
	// Single funnel for every local close so the host refocus always fires.
	function closePicker() {
		onClose?.();
	}

	function commit(path: string) {
		onChange?.(path);
		closePicker();
	}

	function setDirectory(value: string) {
		const trimmed = value.trim();

		if (!trimmed) return;

		onChange?.(trimmed);
	}

	// The browser picker exposes only the leaf name, so the folder is resolved
	// to a server-side path first. A folder the server cannot locate keeps the
	// previous cwd and fails visibly instead of committing a bare leaf name.
	async function browseNative() {
		if (disabled) return;

		if (finderSupported) {
			const picked = await pickNativeFolders();

			if (picked.length > 0) {
				onAdd?.(picked);
				closePicker();
			}

			return;
		}

		if (!window.showDirectoryPicker) return;

		try {
			const handle = await window.showDirectoryPicker();
			const path = await ToolsService.resolveDirectoryPath(handle.name, homeBase);

			if (path) {
				setDirectory(path);
				closePicker();
			} else {
				// keep the previous cwd and fail visibly instead of committing a
				// bare leaf name that would resolve against the server cwd
				searchError = `Could not resolve "${handle.name}" to a server path`;
			}
		} catch (err) {
			// user cancelled - silently ignore; other errors are logged
			if (err instanceof DOMException && err.name === 'AbortError') return;

			console.error('[ChatFormCurrentWorkingDirectory] showDirectoryPicker failed:', err);
		}
	}

	function handleSubmit() {
		const value = query.trim();

		if (!value) {
			closePicker();

			return;
		}

		setDirectory(toHomeRelativeQuery(value, homeBase));
		closePicker();
	}

	/** True when the key was the picker's: the chat input then leaves it alone. */
	function handlePickerKeydown(event: KeyboardEvent): boolean {
		// a key that confirms or moves within an IME composition belongs to the text
		if (isIMEComposing(event)) return false;

		// Enter picks a suggestion, never the typed text: before the results arrive it does
		// nothing. Only without file search, where nothing is suggested, does it take the path
		// as typed
		if (event.key === KeyboardKey.ENTER && !event.shiftKey) {
			event.preventDefault();

			if (nav.hoveredIndex >= 0 && queryResults[nav.hoveredIndex]) {
				commit(queryResults[nav.hoveredIndex]);
			} else if (!fileSearchEnabled) {
				handleSubmit();
			}

			return true;
		}

		if (
			(event.key === KeyboardKey.ARROW_DOWN || event.key === KeyboardKey.ARROW_UP) &&
			queryResults.length > 0
		) {
			event.preventDefault();
			nav.move(event.key === KeyboardKey.ARROW_DOWN ? 1 : -1);

			return true;
		}

		if (inline && event.key === KeyboardKey.ESCAPE) {
			event.preventDefault();
			closePicker();

			return true;
		}

		return false;
	}

	/** The chat input's keys while the path is typed on its `/cwd` line. */
	export function handleKeydown(event: KeyboardEvent): boolean {
		if (!isOpen || !inline) return false;

		return handlePickerKeydown(event);
	}

	// Inline, the chat input is the picker's field: pressing in the form (to move the caret,
	// say) keeps the picker open
	function handleInteractOutside(event: PointerEvent) {
		const target = event.target;

		if (inline && target instanceof Node && anchor?.closest('form')?.contains(target)) {
			event.preventDefault();
		}
	}

	function clearDirectory(event?: MouseEvent) {
		// Stop the click from bubbling into the chip button and re-opening
		// the picker on top of the now-cleared state.
		event?.stopPropagation();
		event?.preventDefault();
		onChange?.(null);
		closePicker();
	}

	function handleOpenChange(open: boolean) {
		if (open) {
			void toolsStore.resolveServerHome();
		} else {
			search.cancel();
			// bits-ui-initiated close (Escape on the content, outside-click) -
			// the only path that bypasses closePicker().
			onClose?.();
		}
	}

	// the chip leaves with the folders it showed, instead of emptying while it fades out; one
	// that stays (cleared, with the folder tools still on) shows them cleared
	let chipFolders = $state<string[]>([]);

	$effect(() => {
		if (folders.length > 0 || showChip) chipFolders = folders;
	});

	// A route change swaps the chip along with the whole form, which fades on its own: only a
	// directory set or cleared on the same route animates. The effect runs before the DOM
	// update that adds or removes the chip, so the transition sees the change as it starts.
	const ROUTE_SWAP_WINDOW_MS = 100;
	let routeChangedAt = -Infinity;

	const routeJustChanged = () => performance.now() - routeChangedAt < ROUTE_SWAP_WINDOW_MS;

	$effect.pre(() => {
		void page.params.id;

		routeChangedAt = performance.now();
	});

	// two steps: the box that holds the chip resizes to its full height first (the form below
	// it follows), then the chip fades in; leaving runs the same curve backwards, so it fades
	// out before the box closes
	function chipTransition(node: Element) {
		const height = node.getBoundingClientRect().height;

		return {
			css: (t: number) => {
				const resize = cubicInOut(Math.min(t / CHAT_FORM_CHIP_SPLIT, 1));
				const fade = Math.max((t - CHAT_FORM_CHIP_SPLIT) / (1 - CHAT_FORM_CHIP_SPLIT), 0);

				return `overflow: hidden; height: ${height * resize}px; opacity: ${fade};`;
			},
			delay: 0,
			duration: routeJustChanged() ? 0 : CHAT_FORM_CHIP_TRANSITION_MS
		};
	}

	// where the search looks: beside the results it found, and before anything is typed in the
	// picker's own search field (the + menu, the chip), so it says where typing will look; an
	// the Finder needs no search: it gives paths. The browser's picker is resolved through it
	const canBrowse = $derived(finderSupported || (pickerSupported && fileSearchEnabled));

	// inline `/cwd` shows nothing until a letter follows the command
	const showsScope = $derived(
		!!homeBase && fileSearchEnabled && (queryResults.length > 0 || (!inline && !query.trim()))
	);

	// what the picker lists above its footer: its search field, results, Browse or Clear
	const hasRowsAbove = $derived(
		!inline ||
			!fileSearchEnabled ||
			(!!query.trim() && (search.isSearching || queryResults.length > 0 || !!searchError)) ||
			canBrowse ||
			!!directory
	);

	// how far the grip has carried the picker from under the chat form
	let carried = $state({ x: 0, y: 0 });
	const isCarried = $derived(chatSidePanelStore.drag?.panel === ChatSidePanel.ENVIRONMENT);

	// a picker dropped at the side closes where it was let go; the next one opens under the form
	$effect.pre(() => {
		if (isOpen) carried = { x: 0, y: 0 };
	});

	let innerWidth = $state(0);
	const showTooltip = $derived(innerWidth > DEFAULT_MOBILE_BREAKPOINT);
</script>

{#if showChip}
	<div transition:chipTransition class="grid">
		<button
			class={[
				buttonVariants({ class: CHAT_FORM_CONTROL_TEXT_CLASS, size: 'xs', variant: 'ghost' }),
				'min-w-0 justify-self-start',
				className
			]}
			{disabled}
			onclick={onOpen}
			type="button"
		>
			<ChatFormCurrentWorkingDirectoryChip
				folders={showChip ? folders : chipFolders}
				{homeBase}
				{onRemove}
				{showTooltip}
				{worktreeOf}
			/>
		</button>
	</div>
{/if}

<!-- the drawer's version is roomier: the header's inset, rows spaced for a finger and
     lined up with the search results, and text sized for a phone -->
{#snippet picker(inDrawer: boolean)}
	<!-- inline there is no search field to keep room for, only the rows below the line -->
	<div class={inDrawer ? ['flex flex-col gap-1', !embedded && 'px-4'] : 'flex flex-col gap-1 p-2'}>
		{#if !inline}
			<!-- in the panel the first row stands as far under the field as the field is from the edges -->
			<div class={['flex items-center gap-1', !inDrawer && 'mb-1']}>
				<SearchInput
					bind:ref={searchInputRef}
					bind:value={query}
					class="min-w-0 flex-1"
					onClose={closePicker}
					placeholder="Choose a folder to add"
				/>

				<!-- the grip carries the environment (this folder, its computer and branch) off to
				     the chat screen's side panel; a drawer has no side to carry it to -->
				{#if !inDrawer && chatSidePanelStore.canDock && !chatSidePanelStore.isDocked(ChatSidePanel.ENVIRONMENT)}
					<ChatScreenSidePanelGrip
						bind:offset={carried}
						onDock={closePicker}
						panel={ChatSidePanel.ENVIRONMENT}
					/>
				{/if}
			</div>
		{/if}

		{#if !fileSearchEnabled}
			<div class="px-2 py-1.5 text-body-sm text-muted-foreground">{searchUnavailableMessage}</div>
		{:else if query.trim() && (search.isSearching || queryResults.length > 0 || searchError)}
			<ChatFormCurrentWorkingDirectoryResultsList
				bind:container={listContainer}
				error={searchError}
				hoveredIndex={nav.hoveredIndex}
				isSearching={search.isSearching}
				onCommit={commit}
				onHover={(index) => nav.setHover(index)}
				rawQuery={query}
				results={queryResults}
			/>
		{/if}

		<!-- Browse is always listed; Clear only once something is typed, or in a phone's drawer -->
		{#if canBrowse}
			<button
				class={[
					'flex cursor-pointer items-center outline-hidden select-none hover:bg-accent hover:text-accent-foreground',
					inDrawer
						? 'mt-1 gap-2 rounded-lg px-2 py-2.5 text-body'
						: 'gap-2 rounded-sm px-2 py-1.5 text-body-sm'
				]}
				onclick={browseNative}
				type="button"
			>
				<FolderOpen class="size-4 shrink-0 text-muted-foreground" />

				<span>{finderSupported ? 'Browse in Finder' : 'Browse on this computer'}</span>
			</button>
		{/if}

		{#if directory && (inDrawer || !!query.trim())}
			<button
				class={[
					'flex cursor-pointer items-center outline-hidden select-none hover:bg-accent hover:text-accent-foreground',
					inDrawer
						? 'gap-2 rounded-lg px-2 py-2.5 text-body'
						: 'gap-2 rounded-sm px-2 py-1.5 text-body-sm'
				]}
				onclick={clearDirectory}
				type="button"
			>
				<X class="size-4 shrink-0 text-muted-foreground" />

				<span>{CLEAR_FOLDERS_LABEL}</span>
			</button>
		{/if}

		<!-- the footer: where it searches, and the Worktree switch
		     in the bottom right corner while the chat has not started -->
		{#if showsScope || showWorktreeToggle}
			<!-- a line only under something: an inline `/cwd` with nothing typed shows the footer alone -->
			<!-- with the rows' gap, it stands as far under the last row as the rows are from the sides -->
			{#if hasRowsAbove}
				<div
					aria-hidden="true"
					class={['my-1 h-px', inDrawer ? 'bg-divider' : '-mx-2 bg-divider']}
				></div>
			{/if}

			<div class={['flex min-w-0 items-center gap-3 px-2', inDrawer ? 'py-2' : 'py-1.5']}>
				{#if showsScope}
					<span
						class={['min-w-0 truncate font-mono', inDrawer ? 'text-caption' : 'text-caption-sm']}
					>
						Searching in:

						<span class="text-muted-foreground/70" title={searchScope}
							>{abbreviateHome(searchScope, homeBase)}</span
						>
					</span>
				{/if}

				{#if showWorktreeToggle}
					<ChatFormWorktreeToggle
						class={['ml-auto shrink-0', inDrawer ? 'text-body' : 'text-body-sm']}
						{disabled}
					/>
				{/if}
			</div>
		{/if}
	</div>
{/snippet}

<!-- a phone picks in a drawer from the screen's bottom, or on a page of the sheet that asked;
     elsewhere a panel under the chat form and as wide as it, above it where there is no room -->
{#if embedded}
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div onkeydown={handlePickerKeydown}>
		{@render picker(true)}
	</div>
{:else if deviceStore.isMobile}
	<Drawer.Root onOpenChange={handleOpenChange} open={isOpen}>
		<Drawer.Content class="gap-0" onkeydown={handlePickerKeydown}>
			<Drawer.Header>
				<Drawer.Title>Working directory</Drawer.Title>

				<Drawer.Description class="sr-only"
					>Choose the directory the chat works in</Drawer.Description
				>
			</Drawer.Header>

			<div class="pb-safe-4">
				{@render picker(true)}
			</div>
		</Drawer.Content>
	</Drawer.Root>
{:else}
	<!-- `/cwd` opens nothing until a first character follows it -->
	<Popover.Root onOpenChange={handleOpenChange} open={isOpen && (!inline || !!query.trim())}>
		<Popover.Trigger
			aria-hidden="true"
			class="pointer-events-none absolute inset-0 opacity-0"
			tabindex={-1}
		>
			<span class="sr-only">Open working directory picker</span>
		</Popover.Trigger>

		<!-- inline, the focus stays in the chat input, where the path is typed: a trap would
		     pull it into the list as the + menu closes -->
		<Popover.Content
			align="start"
			class={[
				'max-h-(--bits-popover-content-available-height) w-(--bits-popover-anchor-width) overflow-y-auto rounded-xl p-0',
				!isCarried && 'transition-[translate] duration-200'
			]}
			customAnchor={anchor}
			onCloseAutoFocus={(event) => event.preventDefault()}
			onInteractOutside={handleInteractOutside}
			onOpenAutoFocus={(event) => event.preventDefault()}
			onkeydown={handlePickerKeydown}
			preventScroll={false}
			side="bottom"
			sideOffset={CHAT_FORM_PANEL_GAP_PX}
			style="translate: {carried.x}px {carried.y}px"
			trapFocus={!inline}
		>
			{@render picker(false)}
		</Popover.Content>
	</Popover.Root>
{/if}

<svelte:window bind:innerWidth />
