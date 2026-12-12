<!--
	A phone's model picker: a sheet in the settings sheet's patterns. It opens partway with the
	few models in reach (loaded, favorite, recent), each marked when it is the chat's or the
	dictation's, and a row that opens all models as a page, in groups of the
	same rows. Tapping a model switches the chat to it, loading it if need be, as on a desktop;
	holding it opens its menu, as a held chat row does: unload it, use it for dictation when it
	hears, or open its details over the sheet. A search shows its results in place; it stays at
	the sheet's foot, under the reasoning effort as the desktop picker has it.
-->
<script lang="ts">
	import ModelAvatar from '../ModelAvatar.svelte';
	import ModelId from '../ModelId.svelte';
	import ModelsSelectorReasoning from './ModelsSelectorReasoning.svelte';
	import { SearchInput } from '@ggml-org/llama-ui/app/forms';
	import {
		InsetList,
		InsetListRow,
		SheetHeader,
		SheetPages,
		useSheetPages
	} from '@ggml-org/llama-ui/app/sheets';
	import { SHEET_CONTENT_CLASS } from '@ggml-org/llama-ui/constants';
	import { ModelDraftSidecars } from '@ggml-org/llama-ui/models';
	import { Badge } from '@ggml-org/llama-ui/ui/badge';
	import * as Drawer from '@ggml-org/llama-ui/ui/drawer';
	import {
		ChevronDown,
		ChevronRight,
		Info,
		Loader2,
		Mic,
		MicOff,
		MoreHorizontal,
		PowerOff
	} from '@lucide/svelte';
	import { DialogConfirmDictationUnlink } from '#lib/chat/components/app/dialogs/index.ts';
	import { ModelLoadControl } from '#lib/chat/components/app/models/index.ts';
	import DropdownMenuActions from '#lib/chat/components/app/navigation/DropdownMenuActions.svelte';
	import {
		MODELS_SHEET_GROUP_KEYS,
		MODELS_SHEET_TEXT,
		ROW_PRESS_SINK_MS,
		SETTINGS_KEYS,
		SHEET_AUTO_HEIGHT_CLASS,
		SHEET_FULL_HEIGHT_CLASS
	} from '#lib/chat/constants/index.ts';
	import { ModelsSheetPage } from '#lib/chat/enums/index.ts';
	import { useLongPress } from '#lib/chat/hooks/use-long-press.svelte.ts';
	import { useReasoningMenu } from '#lib/chat/hooks/use-reasoning-menu.svelte.ts';
	import { HuggingFaceService } from '#lib/chat/services/index.ts';
	import {
		modelsStore,
		serverStore,
		settingsStore,
		uiStore,
		voiceStore
	} from '#lib/chat/stores/index.ts';
	import type { MenuAction } from '#lib/chat/types/index.ts';
	import type { ModelOption } from '#lib/chat/types/models.js';
	import {
		badgedDraftSidecars,
		type GroupedModelOptions,
		groupModelFamilies,
		type ModelItem,
		type ModelItemGroup,
		modelItemGroups,
		quantOf
	} from '#lib/chat/utils/index.ts';
	import { tick, untrack } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';

	interface Props {
		/** The chat's model, marked among the rows. */
		activeId?: string | null;
		emptyMessage?: string;
		/** Favorite models, after the loaded ones on the All models page. */
		favoriteItems?: ModelItem[];
		/** The other models: grouped by family on the All models page, as the setting asks. */
		groups?: GroupedModelOptions;
		/** Hide the organization in the rows' model ids. */
		hideOrgName?: boolean;
		/** The row the search's arrow keys are on, in the full list. */
		highlightedId?: string | null;
		isEmpty?: boolean;
		/** Loaded models, leading the All models page. */
		loadedItems?: ModelItem[];
		/** Takes the focus when the sheet closes, in place of the trigger it would go back to. */
		onCloseFocus?: () => void;
		onOpenChange?: (open: boolean) => void;
		onSearchChange?: (value: string) => void;
		onSearchKeyDown?: (event: KeyboardEvent) => void;
		/** A tapped model: switches the chat to it, loading it if need be. */
		onSelect?: (modelId: string) => void;
		open?: boolean;
		/** The few models the sheet opens with: the chat's, the dictation's, and those in reach. */
		quickItems?: ModelItem[];
		searchTerm?: string;
		/** The chat's reasoning effort, as a row that opens its levels. */
		showReasoning?: boolean;
		/** The chat's model when the server no longer lists it, shown as not available. */
		unavailableModel?: string | null;
	}

	let {
		activeId = null,
		emptyMessage = MODELS_SHEET_TEXT.EMPTY,
		favoriteItems = [],
		groups = { available: [] },
		hideOrgName = false,
		highlightedId = null,
		isEmpty = false,
		loadedItems = [],
		onCloseFocus,
		onOpenChange,
		onSearchChange,
		onSearchKeyDown,
		onSelect,
		open = $bindable(false),
		quickItems = [],
		searchTerm = '',
		showReasoning = false,
		unavailableModel = null
	}: Props = $props();

	/** A line of the model tree, drawn in the rows' gutter. */
	const TREE_LINE = 'absolute w-px bg-border/70';

	/** Marks a model's row, to bring the highlighted one into view. */
	const MODEL_ID_ATTR = 'data-model-id';

	const pages = useSheetPages({ id: ModelsSheetPage.ROOT });
	const page = $derived(pages.page);

	const reasoning = useReasoningMenu();

	let scrollEl = $state<HTMLDivElement | null>(null);
	// unlinking the model chosen for dictation gives its memory back, so it asks first; the model
	// is kept while the dialog closes, so its copy stays rendered
	let pendingUnlink = $state('');
	let unlinkOpen = $state(false);

	let isSearching = $derived(searchTerm.trim().length > 0);
	// the full list: its own page or a search's results; the sheet opens on the short view even
	// when no model is in reach, with the way to all of them
	let showFull = $derived(page.id === ModelsSheetPage.ALL || isSearching);
	let hasEffort = $derived(showReasoning && reasoning.levels.length > 0);

	// the chat's model leads both pages in a group of its own, with every file of it, and the
	// groups below leave it out; the dictation model hangs under it, loaded or not, as in the
	// desktop list
	let allItems = $derived.by(() => {
		const seen = new SvelteSet<string>();

		return [
			...loadedItems,
			...favoriteItems,
			...quickItems,
			...groups.available.flatMap((group) => group.items)
		].filter((item) => !seen.has(item.option.id) && seen.add(item.option.id));
	});
	let selectedGroup = $derived(
		modelItemGroups(allItems).find((group) =>
			group.items.some((item) => item.option.id === activeId)
		) ?? null
	);
	let selectedModel = $derived(
		selectedGroup?.items.find((item) => item.option.id === activeId)?.option.model ?? null
	);
	let dictationItem = $derived.by(() => {
		const model = voiceStore.dictationModel;

		if (!model || !selectedModel || model === selectedModel) return null;

		// loaded or not, it hangs under the chat's model; only one that is up while the chat's is not
		// stays an ordinary row, since nothing loaded is there for it to hang off
		if (modelsStore.isModelRunning(model) && !modelsStore.isModelRunning(selectedModel)) {
			return null;
		}

		return allItems.find((item) => item.option.model === model) ?? null;
	});
	// by id, since the same file comes as a different item from each list
	const isTreeItem = (item: ModelItem) =>
		(selectedGroup?.items.some((file) => file.option.id === item.option.id) ?? false) ||
		item.option.id === dictationItem?.option.id;
	let restQuickItems = $derived(quickItems.filter((item) => !isTreeItem(item)));

	// the tree's gutter is the avatar's column; with no avatars it narrows to a sliver, so a model's
	// line stays level with the rows around it
	let withAvatars = $derived(HuggingFaceService.isEnabled());
	let gutter = $derived(withAvatars ? 'w-6' : 'w-2');

	// the models whose other files are unveiled below the one that matters here
	const revealedQuants = new SvelteSet<string>();

	function toggleRevealed(key: string) {
		if (revealedQuants.has(key)) revealedQuants.delete(key);
		else revealedQuants.add(key);
	}

	// the models past the loaded and favorite ones: a group per family, or one for them all
	let otherGroups = $derived.by(() => {
		const items = groups.available.flatMap((group) => group.items);

		if (items.length === 0) return [];

		if (!settingsStore.config[SETTINGS_KEYS.GROUP_MODELS_BY_FAMILY]) {
			return [{ items, key: MODELS_SHEET_GROUP_KEYS.LOCAL, title: MODELS_SHEET_TEXT.LOCAL_MODELS }];
		}

		return groupModelFamilies(items, (item) => item.option.model).map((family) => ({
			items: family.entries,
			key: `${MODELS_SHEET_GROUP_KEYS.FAMILY_PREFIX}${family.key}`,
			title: family.label
		}));
	});
	let fullGroups = $derived(
		[
			...(loadedItems.length > 0
				? [
						{
							items: loadedItems,
							key: MODELS_SHEET_GROUP_KEYS.LOADED,
							title: MODELS_SHEET_TEXT.LOADED
						}
					]
				: []),
			...(favoriteItems.length > 0
				? [
						{
							items: favoriteItems,
							key: MODELS_SHEET_GROUP_KEYS.FAVORITES,
							title: MODELS_SHEET_TEXT.FAVORITES
						}
					]
				: []),
			...otherGroups
		]
			.map((group) => ({ ...group, items: group.items.filter((item) => !isTreeItem(item)) }))
			.filter((group) => group.items.length > 0)
	);

	// a held row's menu, anchored to the row; raw, so a row's item still equals the one held
	let menuItem = $state.raw<ModelItem | null>(null);
	let menuAnchor = $state<HTMLElement | null>(null);
	let menuOpen = $state(false);
	// the row under the finger, for the hold to open its menu
	let pressed = $state.raw<{ item: ModelItem; row: HTMLElement } | null>(null);

	const longPress = useLongPress({
		enabled: () => true,
		onLongPress: () => {
			if (!pressed) return;

			menuItem = pressed.item;
			menuAnchor = pressed.row;
			menuOpen = true;
		}
	});

	let menuActions = $derived.by((): MenuAction[] => {
		const item = menuItem;

		if (!item) return [];

		const { id, model } = item.option;
		const actions: MenuAction[] = [];

		// a router unloads its models; a lone server keeps its one model loaded
		if (serverStore.isRouterMode) {
			if (modelsStore.isModelLoading(model)) {
				actions.push({
					icon: Loader2,
					label: MODELS_SHEET_TEXT.CANCEL_LOADING,
					onclick: () => void modelsStore.status.cancelLoad(model)
				});
			} else if (modelsStore.isModelLoaded(model)) {
				actions.push({
					icon: PowerOff,
					label: MODELS_SHEET_TEXT.UNLOAD,
					onclick: () => void modelsStore.status.unload(model)
				});
			}
		}

		// as the desktop row's microphone and menu: a router model that hears can be linked to the
		// conversation's dictation (the one Automatic picked is kept so), and the linked one hands
		// the choice back to Automatic, giving its memory back when it was loaded for that alone
		if (serverStore.isRouterMode && voiceStore.roleOf(model) !== null) {
			const chosen = voiceStore.isDictationModel(model) && !voiceStore.dictationIsAutomatic;

			actions.push({
				icon: chosen ? MicOff : Mic,
				label: voiceStore.dictationMenuLabel(model),
				onclick: () => {
					if (!chosen) {
						voiceStore.linkDictation(model);

						return;
					}

					if (voiceStore.wouldUnloadOnUnlink(model)) {
						pendingUnlink = model;
						unlinkOpen = true;

						return;
					}

					voiceStore.unlinkDictation(model);
				}
			});
		}

		actions.push({
			icon: Info,
			label: MODELS_SHEET_TEXT.MORE_DETAILS,
			onclick: () => uiStore.openModelDetails(id)
		});

		return actions;
	});

	// each opening starts on the first page
	$effect(() => {
		if (open) pages.reset();
	});

	// the arrow keys can move the highlight to a row out of view
	$effect(() => {
		if (!highlightedId || !showFull) return;

		scrollEl
			?.querySelector(`[${MODEL_ID_ATTR}="${CSS.escape(highlightedId)}"]`)
			?.scrollIntoView({ block: 'nearest' });
	});

	let showAllBadges = $derived(
		settingsStore.config[SETTINGS_KEYS.SHOW_ALL_MODEL_BADGES_IN_SELECTOR] === true
	);

	// the height of the sheet's floating foot, which the list keeps clear below its last row
	let footHeight = $state(0);

	// switching between the short view and the full list changes the sheet's height: it grows or
	// shrinks to the new one rather than jumping, from the height measured before the switch
	const RESIZE_MS = 320;
	const RESIZE_EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
	const sheetOf = () => scrollEl?.closest<HTMLElement>('[data-vaul-drawer]') ?? null;

	// the short view's height, kept when the full list opens over it: going back, the sheet shrinks
	// to it while the pages slide, rather than waiting for the full list to leave to measure it
	let shortHeight = 0;

	$effect.pre(() => {
		const full = showFull;
		const sheet = untrack(sheetOf);

		if (!sheet || !untrack(() => open)) return;

		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

		const from = sheet.getBoundingClientRect().height;

		if (full) shortHeight = from;

		sheet.style.transition = 'none';
		sheet.style.height = `${from}px`;

		void tick().then(() => {
			let to = shortHeight;

			if (full) {
				sheet.style.height = '';
				to = sheet.getBoundingClientRect().height;
				sheet.style.height = `${from}px`;
			}

			void sheet.offsetHeight;

			const release = () => {
				sheet.style.transition = '';
				sheet.style.height = '';
			};

			if (!to || Math.abs(to - from) < 1) {
				release();

				return;
			}

			sheet.style.transition = `height ${RESIZE_MS}ms ${RESIZE_EASE}`;
			sheet.style.height = `${to}px`;

			const done = (event: TransitionEvent) => {
				if (event.target !== sheet || event.propertyName !== 'height') return;

				sheet.removeEventListener('transitionend', done);
				release();
			};

			sheet.addEventListener('transitionend', done);
		});
	});

	function openAllModels() {
		pages.push({ id: ModelsSheetPage.ALL });
		void tick().then(() => scrollEl?.scrollTo({ top: 0 }));
	}

	// the keys move a highlight through the full list, so they wait until it shows
	function handleSearchKeyDown(event: KeyboardEvent) {
		if (showFull) onSearchKeyDown?.(event);
	}
</script>

{#snippet modelRow(
	item: ModelItem,
	tree?: { leading: import('svelte').Snippet; quantOnly?: boolean }
)}
	{@const isHeld = longPress.isPressing && pressed?.item === item}
	{@const isLit = (menuOpen && menuItem === item) || (showFull && highlightedId === item.option.id)}

	<!-- the row sinks while a finger holds it, and stays lit while its menu is open or the
	     search's arrow keys are on it -->
	<InsetListRow
		bodyClass="gap-3"
		class={[
			'relative select-none [-webkit-touch-callout:none]',
			tree && 'gap-1.5',
			// only the long list skips rows out of view: the few rows the sheet opens with must
			// be drawn while it slides in, and a skipped row shows its surface without its text
			// for a moment as it enters the screen
			showFull && '[content-visibility:auto] [contain-intrinsic-size:auto_3rem]',
			isHeld && 'bg-(--surface-pressed) duration-(--row-hold-ms) ease-out',
			isLit && 'bg-(--surface-pressed)'
		]}
		style="--row-hold-ms: {ROW_PRESS_SINK_MS}ms"
		{...{ [MODEL_ID_ATTR]: item.option.id }}
		onclick={() => onSelect?.(item.option.id)}
		onclickcapture={longPress.handleClickCapture}
		oncontextmenu={longPress.handleContextMenu}
		onpointercancel={longPress.handlePointerEnd}
		onpointerdown={(event) => {
			pressed = { item, row: event.currentTarget };
			longPress.handlePointerDown(event);
		}}
		onpointermove={longPress.handlePointerMove}
		onpointerup={longPress.handlePointerEnd}
	>
		{#snippet leading()}
			{#if tree}
				{@render tree.leading()}
			{:else}
				<ModelAvatar class="shrink-0" option={item.option} showBaseModelAvatar size="size-6" />
			{/if}
		{/snippet}

		<span class="flex min-w-0 flex-1 items-center gap-1.5">
			{#if tree?.quantOnly}
				<Badge class="h-6 shrink-0 px-2 text-caption" variant="secondary">
					{quantOf(item.option)}
				</Badge>

				<ModelDraftSidecars draftSidecars={badgedDraftSidecars(item.option)} showQuant />
			{:else}
				<!-- the parameters, the quant and the drafts; the tags on request -->
				<ModelId
					class="min-w-0"
					draftSidecars={item.option.draftSidecars}
					hideCapabilities
					hideModalities
					{hideOrgName}
					hideQuantization={false}
					hideTags={showAllBadges ? undefined : true}
					modelId={item.option.model}
					tags={item.option.tags}
				/>
			{/if}
		</span>

		<!-- what the model does now: the chat's, or the one that transcribes dictation -->
		{@render loadDot([item.option])}
	</InsetListRow>
{/snippet}

<!-- the tree: a model in several files is a line naming it that folds them, each file hanging
     off it on a curved elbow under its avatar, as in the desktop list -->
{#snippet elbow(last: boolean, width = gutter)}
	<span aria-hidden="true" class={['relative shrink-0 self-stretch', width]}>
		<span class="absolute top-0 left-1/2 h-1/2 w-3 rounded-bl-md border-b border-l border-border/70"
		></span>

		{#if !last}
			<span class={[TREE_LINE, 'top-0 bottom-0 left-1/2']}></span>
		{/if}
	</span>
{/snippet}

{#snippet dictationNode(last = true)}
	{#if dictationItem}
		{@const item = dictationItem}

		{#snippet leading()}
			<span class="flex shrink-0 items-center gap-1.5 self-stretch">
				{@render elbow(last)}

				<Mic class="size-4 shrink-0 text-muted-foreground" />

				<ModelAvatar class="shrink-0" option={item.option} showBaseModelAvatar size="size-6" />
			</span>
		{/snippet}

		{@render modelRow(item, { leading })}
	{/if}
{/snippet}

{#snippet railedAvatar(option: ModelOption)}
	<span class={['relative flex shrink-0 items-center self-stretch', !withAvatars && 'w-0 -mr-3']}>
		<ModelAvatar class="shrink-0" {option} showBaseModelAvatar size="size-6" />

		<span
			aria-hidden="true"
			class={[TREE_LINE, 'top-[calc(50%+0.75rem)] bottom-0', withAvatars ? 'left-1/2' : 'left-1']}
		></span>
	</span>
{/snippet}

<!-- a model in several files is the row of the one that matters here - the conversation's, else
     the one that is up - with the dictation model hanging off it and a row that unveils the other
     files -->
{#snippet modelTree(group: ModelItemGroup, hasChild = false)}
	{#if group.items.length > 1}
		{@const primary =
			group.items.find((item) => item.option.id === activeId) ??
			group.items.find((item) => modelsStore.isModelRunning(item.option.model)) ??
			group.base}
		{@const others = group.items.filter((item) => item !== primary)}
		{@const revealed = revealedQuants.has(group.key)}

		{#snippet leading()}
			{@render railedAvatar(primary.option)}
		{/snippet}

		{@render modelRow(primary, { leading })}

		{#if hasChild}
			{@render dictationNode(false)}
		{/if}

		{#if revealed}
			{#each others as item (item.option.id)}
				{#snippet quantLeading()}
					{@render elbow(false)}
				{/snippet}

				{@render modelRow(item, { leading: quantLeading, quantOnly: true })}
			{/each}
		{/if}

		<InsetListRow
			bodyClass="gap-3 text-muted-foreground"
			class="relative gap-1.5 select-none"
			onclick={() => toggleRevealed(group.key)}
		>
			{#snippet leading()}
				{@render elbow(true)}
			{/snippet}

			<span class="min-w-0 flex-1 truncate text-body-sm">
				{revealed
					? MODELS_SHEET_TEXT.HIDE_OTHER_QUANTS
					: MODELS_SHEET_TEXT.OTHER_QUANTS(others.length)}
			</span>

			{#if revealed}
				<ChevronDown class="size-4 shrink-0" />
			{:else}
				<ChevronRight class="size-4 shrink-0" />
			{/if}
		</InsetListRow>
	{:else if hasChild}
		{#snippet leading()}
			{@render railedAvatar(group.base.option)}
		{/snippet}

		{@render modelRow(group.base, { leading })}

		{@render dictationNode()}
	{:else}
		{@render modelRow(group.base)}
	{/if}
{/snippet}

{#snippet selectedList()}
	{#if selectedGroup}
		<InsetList title={MODELS_SHEET_TEXT.SELECTED}>
			{@render modelTree(selectedGroup, dictationItem !== null)}
		</InsetList>
	{/if}
{/snippet}

<!-- the state of a model or of any of its files: the dot the desktop rows show -->
{#snippet loadDot(files: ModelOption[])}
	<ModelLoadControl
		isLoaded={files.some((file) => modelsStore.isModelRunning(file.model))}
		isLoading={files.some((file) => modelsStore.isModelLoading(file.model))}
		option={files[0]}
		showAction={false}
	/>
{/snippet}

<!-- the chat's model, when the server no longer lists it: shown, and not to be picked -->
{#snippet unavailableRow(model: string)}
	<InsetList>
		<InsetListRow aria-disabled="true" as="div" bodyClass="gap-3 text-fg-danger">
			<ModelId class="min-w-0 flex-1" {hideOrgName} hideQuantization modelId={model} />

			<span class="shrink-0 text-caption">{MODELS_SHEET_TEXT.NOT_AVAILABLE}</span>
		</InsetListRow>
	</InsetList>
{/snippet}

<!-- a held row's menu: it shows no trigger, anchored to the row as a held chat row's is -->
<div hidden>
	<DropdownMenuActions
		bind:open={menuOpen}
		actions={menuActions}
		align="center"
		anchor={menuAnchor}
		triggerIcon={MoreHorizontal}
		triggerTooltip={MODELS_SHEET_TEXT.MODEL_ACTIONS}
	/>
</div>

<!-- the details drawer opens over the picker: the picker stays open under its backdrop -->
<Drawer.Root bind:open {onOpenChange} shouldScaleBackground={false}>
	<Drawer.Content
		class={[
			'gap-0 overflow-hidden',
			showFull ? SHEET_FULL_HEIGHT_CLASS : SHEET_AUTO_HEIGHT_CLASS,
			SHEET_CONTENT_CLASS,
			uiStore.isModelDetailsOpen && 'z-40'
		]}
		onCloseAutoFocus={(event) => {
			if (!onCloseFocus) return;

			event.preventDefault();
			onCloseFocus();
		}}
		onOpenAutoFocus={(event) => event.preventDefault()}
		overlayClass={uiStore.isModelDetailsOpen ? 'z-40' : undefined}
		style="--sheet-foot: {footHeight}px"
	>
		<SheetHeader
			canGoBack={pages.canGoBack}
			onBack={pages.pop}
			title={page.id === ModelsSheetPage.ALL
				? MODELS_SHEET_TEXT.ALL_MODELS
				: MODELS_SHEET_TEXT.SELECT_MODEL}
		/>

		<Drawer.Description class="sr-only">{MODELS_SHEET_TEXT.DESCRIPTION}</Drawer.Description>

		<!-- the first page's boxes, the reasoning row and the search keep one gap (the foot's top
		     padding), which is also the search's gap from the sheet's foot; the full list's titled
		     groups sit further apart -->
		<SheetPages
			bind:ref={scrollEl}
			class="px-4 pb-(--sheet-foot) {showFull ? 'gap-6' : 'gap-4'}"
			pageKey={page.id}
			{pages}
		>
			{#if unavailableModel}
				{@render unavailableRow(unavailableModel)}
			{/if}

			{#if showFull}
				{#if isEmpty}
					<p class="px-4 py-3 text-body-sm text-muted-foreground">{emptyMessage}</p>
				{:else}
					{@render selectedList()}

					{#each fullGroups as group (group.key)}
						<InsetList title={group.title}>
							{#each modelItemGroups(group.items) as model (model.key)}
								{@render modelTree(model)}
							{/each}
						</InsetList>
					{/each}
				{/if}
			{:else}
				<!-- plain rows in one rounded group, as the add sheet's -->
				{@render selectedList()}

				{#if restQuickItems.length > 0}
					<InsetList>
						{#each modelItemGroups(restQuickItems) as model (model.key)}
							{@render modelTree(model)}
						{/each}
					</InsetList>
				{:else if isEmpty && !selectedGroup}
					<p class="px-4 text-body-sm text-muted-foreground">{emptyMessage}</p>
				{/if}

				<InsetList>
					<InsetListRow chevron onclick={openAllModels}>
						<span class="flex-1">{MODELS_SHEET_TEXT.ALL_MODELS}</span>
					</InsetListRow>
				</InsetList>
			{/if}
		</SheetPages>

		<!-- the reasoning effort, then the search at the sheet's foot: a plain text field in the chat
		     form's shape; both keep the lists' gutter -->
		<!-- the foot floats over the list with no fill of its own, so the rows scroll under the
		     search and show through around it; the list keeps the foot's height clear at its end -->
		<div
			bind:clientHeight={footHeight}
			class="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col gap-4 px-4 pt-4 pb-[max(1rem,var(--safe-area-bottom))] *:pointer-events-auto"
		>
			<!-- the full list, on the All models page or under a search, has the sheet to itself: the
			     reasoning row steps aside, and stays mounted so its levels are as they were left -->
			{#if hasEffort}
				<div class={showFull ? 'hidden' : 'contents'}>
					<ModelsSelectorReasoning variant="list" />
				</div>
			{/if}

			<SearchInput
				inputClass="h-12 max-md:h-12 rounded-(--chat-form-single-row-radius) bg-(--surface-glass) backdrop-blur-2xl dark:bg-(--surface-glass)"
				onInput={(value) => onSearchChange?.(value)}
				onKeyDown={handleSearchKeyDown}
				placeholder={MODELS_SHEET_TEXT.SEARCH_PLACEHOLDER}
				value={searchTerm}
			/>
		</div>
	</Drawer.Content>
</Drawer.Root>

{#if unlinkOpen}
	<DialogConfirmDictationUnlink model={pendingUnlink} onClose={() => (unlinkOpen = false)} />
{/if}
