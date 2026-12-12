<script lang="ts">
	import {
		InsetList,
		InsetListRow,
		SheetHeader,
		SheetPages,
		useSheetPages
	} from '@ggml-org/llama-ui/app/sheets';
	import { SHEET_CONTENT_CLASS } from '@ggml-org/llama-ui/constants';
	import * as Drawer from '@ggml-org/llama-ui/ui/drawer';
	import { Skeleton } from '@ggml-org/llama-ui/ui/skeleton';
	import { Camera, Folder, Paperclip, PencilRuler, Plus } from '@lucide/svelte';
	import { ChatFormCurrentWorkingDirectory } from '#lib/chat/components/app/chat/index.ts';
	import { ChatFormPickerPromptOrigin, DialogPrompt } from '#lib/chat/components/app/index.ts';
	import SettingsSheetTools, {
		type SettingsToolsView
	} from '#lib/chat/components/app/settings/SettingsSheet/SettingsSheetTools.svelte';
	import {
		ADVANCED_ENABLED,
		ATTACHMENT_MENU_TEXT,
		BUILT_IN_TOOLS_GROUP_KEY,
		BUILT_IN_TOOLS_LABEL,
		PROMPT_ICON,
		PROMPT_SKELETON_ROWS,
		PROMPT_USE_OPTIONS,
		SHEET_SHORT_HEIGHT_CLASS,
		SKILL_ICON
	} from '#lib/chat/constants/index.ts';
	import { getChatFormActionsContext } from '#lib/chat/contexts/index.ts';
	import {
		AddSheetPage,
		AttachmentAction,
		SettingsSheetPage,
		ToolSource
	} from '#lib/chat/enums/index.ts';
	import { useAttachmentMenu } from '#lib/chat/hooks/use-attachment-menu.svelte.ts';
	import { type PromptItem, usePromptList } from '#lib/chat/hooks/use-prompt-list.svelte.ts';
	import { useToolsPanel } from '#lib/chat/hooks/use-tools-panel.svelte.ts';
	import { SkillToolsService } from '#lib/chat/services/skill-tools.service.ts';
	import { harnessStore } from '#lib/chat/stores/harness.svelte.ts';
	import { chatStore, promptsStore, toolsStore } from '#lib/chat/stores/index.ts';
	import { getToolDisplay } from '#lib/chat/utils/index.ts';
	import { page as appPage } from '$app/state';
	import type { Snippet } from 'svelte';

	interface Props {
		class?: string;
		trigger: Snippet<[{ disabled: boolean; onclick?: () => void }]>;
	}

	let { class: className = '', trigger }: Props = $props();

	const chatFormActions = getChatFormActionsContext();

	/**
	 * The sheet's pages: the root menu, the prompts and what a picked one is used for, the skills, the
	 * tools settings (their own pages, a level down each) and the working directory picker.
	 */
	type Page =
		| { id: AddSheetPage.PROMPT_USE; item: PromptItem }
		| { id: AddSheetPage.PROMPTS }
		| { id: AddSheetPage.ROOT }
		| { id: AddSheetPage.SKILLS }
		| { id: AddSheetPage.TOOLS; view: SettingsToolsView }
		| { id: AddSheetPage.WORKING_DIRECTORY };

	// what is typed into the working directory page's search, cleared with each visit
	let workingDirectoryQuery = $state('');

	let drawerOpen = $state(false);
	let isPromptDialogOpen = $state(false);
	const pages = useSheetPages<Page>({ id: AddSheetPage.ROOT });
	const page = $derived(pages.page);

	/** What the camera row's picker takes: a photo. */
	const CAMERA_ACCEPT = 'image/*';

	let cameraInput: HTMLInputElement | undefined = $state();
	let filesInput: HTMLInputElement | undefined = $state();

	const attachmentMenu = useAttachmentMenu(
		() => ({
			hasAudioModality: chatFormActions.hasAudioModality,
			hasVideoModality: chatFormActions.hasVideoModality,
			hasVisionModality: chatFormActions.hasVisionModality
		}),
		() => ({
			onFileUpload: chatFormActions.onFileUpload,
			onSystemPromptClick: chatFormActions.onSystemPromptClick
		}),
		() => {
			drawerOpen = false;
		}
	);

	// the sheet's own pickers keep it open while the native picker is up; it closes once files arrive
	const canPickFiles = $derived(!!chatFormActions.onFilesSelect);
	// the camera only makes sense for a model that can see what it gives
	const canUseCamera = $derived(chatFormActions.hasVisionModality && canPickFiles);

	const prompts = usePromptList();
	const promptUses = $derived(
		PROMPT_USE_OPTIONS.filter((option) => !option.needsSystemMessage || chatStore.systemPrompt)
	);

	// the Skills page's list, every source's, read each time the page opens
	let skillListings = $state.raw<Awaited<ReturnType<typeof SkillToolsService.listings>>>([]);
	let isLoadingSkills = $state(false);
	const toolsPanel = useToolsPanel();
	const computerGroup = $derived(toolsPanel.computerGroup);
	const computerOn = $derived(!!computerGroup && toolsPanel.isGroupChecked(computerGroup));
	// every tool the Tools pages list, the built-in ones and the MCP servers' too
	const toolCounts = $derived(toolsPanel.allToolCounts);

	const title = $derived.by(() => {
		if (page.id === AddSheetPage.PROMPTS) return ATTACHMENT_MENU_TEXT.PROMPT;

		if (page.id === AddSheetPage.PROMPT_USE) return page.item.entry.title;

		if (page.id === AddSheetPage.SKILLS) return ATTACHMENT_MENU_TEXT.SKILLS;

		if (page.id === AddSheetPage.WORKING_DIRECTORY) return ATTACHMENT_MENU_TEXT.WORKING_DIRECTORY;

		if (page.id === AddSheetPage.TOOLS) return toolsTitle(page.view);

		return ATTACHMENT_MENU_TEXT.ADD_TO_CHAT;
	});

	function open() {
		pages.reset();
		drawerOpen = true;
	}

	function push(next: Page) {
		// opening a page is the need for what it lists
		if (next.id === AddSheetPage.PROMPTS) void prompts.load();
		else if (next.id === AddSheetPage.SKILLS) void loadSkills();
		else if (next.id !== AddSheetPage.PROMPT_USE) toolsPanel.handleOpen();

		pages.push(next);
	}

	/** The title of a tools settings page: the tool's or the group's name, or Tools. */
	function toolsTitle(view: SettingsToolsView): string {
		const groups = toolsStore.toolGroups;

		if (view.id === SettingsSheetPage.TOOL) {
			const entry = groups.flatMap((group) => group.tools).find((t) => t.key === view.toolKey);

			return entry ? getToolDisplay(entry).label : ATTACHMENT_MENU_TEXT.TOOLS;
		}

		if (view.id === SettingsSheetPage.TOOL_GROUP) {
			return view.groupKey === BUILT_IN_TOOLS_GROUP_KEY
				? (harnessStore.label ?? BUILT_IN_TOOLS_LABEL)
				: (groups.find((group) => group.key === view.groupKey)?.label ??
						ATTACHMENT_MENU_TEXT.TOOLS);
		}

		return ATTACHMENT_MENU_TEXT.TOOLS;
	}

	async function loadSkills() {
		isLoadingSkills = true;
		skillListings = await SkillToolsService.listings();
		isLoadingSkills = false;
	}

	function openWorkingDirectory() {
		workingDirectoryQuery = '';
		push({ id: AddSheetPage.WORKING_DIRECTORY });
	}

	function handleAddFiles() {
		if (canPickFiles) {
			filesInput?.click();
		} else {
			attachmentMenu.callbacks[AttachmentAction.FILE_UPLOAD]();
		}
	}

	function handleFilesSelect(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const files = input.files ? Array.from(input.files) : [];

		// cleared so the same file can be picked again
		input.value = '';

		if (files.length === 0) return;

		drawerOpen = false;
		chatFormActions.onFilesSelect?.(files);
	}

	// without the Library, which comes with the advanced build, the prompts are the MCP servers'
	let hasPrompts = $derived(ADVANCED_ENABLED || toolsStore.isSourceEnabled(ToolSource.MCP));
</script>

<!-- hidden pickers: capture opens the camera on phones, the plain input the system file picker -->
<input
	bind:this={cameraInput}
	accept={CAMERA_ACCEPT}
	capture="environment"
	class="hidden"
	onchange={handleFilesSelect}
	type="file"
/>

<input bind:this={filesInput} class="hidden" multiple onchange={handleFilesSelect} type="file" />

<div class="flex items-center gap-1 {className}">
	<Drawer.Root bind:open={drawerOpen}>
		{@render trigger({ disabled: chatFormActions.disabled, onclick: open })}

		<Drawer.Content class="gap-0 {SHEET_SHORT_HEIGHT_CLASS} {SHEET_CONTENT_CLASS}">
			<SheetHeader canGoBack={pages.canGoBack} onBack={pages.pop} {title} />

			<Drawer.Description class="sr-only">{ATTACHMENT_MENU_TEXT.DESCRIPTION}</Drawer.Description>

			<SheetPages
				class="gap-4 px-3 pb-[max(1rem,var(--safe-area-bottom))]"
				keepFirstPageHeight
				pageKey={JSON.stringify(page)}
				{pages}
			>
				{#if page.id === AddSheetPage.ROOT}
					{@render rootPage()}
				{:else if page.id === AddSheetPage.PROMPTS}
					{@render promptsPage()}
				{:else if page.id === AddSheetPage.PROMPT_USE}
					{@render promptUsePage(page.item)}
				{:else if page.id === AddSheetPage.SKILLS}
					{@render skillsPage()}
				{:else if page.id === AddSheetPage.TOOLS}
					<!-- the tools settings, as the settings sheet draws them: each page a level down -->
					<SettingsSheetTools
						onOpen={(view) => pages.push({ id: AddSheetPage.TOOLS, view })}
						view={page.view}
					/>
				{:else if page.id === AddSheetPage.WORKING_DIRECTORY}
					<!-- a pick, a clear or the search's close goes back to the first page -->
					<ChatFormCurrentWorkingDirectory
						bind:query={workingDirectoryQuery}
						directory={chatFormActions.workingDirectoryPath}
						embedded
						isOpen
						onChange={(directory) => chatFormActions.onWorkingDirectoryChange?.(directory)}
						onClose={pages.pop}
						showChip={false}
						showWorktreeToggle={!appPage.params.id}
					/>
				{/if}
			</SheetPages>
		</Drawer.Content>
	</Drawer.Root>
</div>

<!-- outside the sheet, which is gone by the time the dialog opens -->
<DialogPrompt bind:open={isPromptDialogOpen} onSave={(draft) => void promptsStore.add(draft)} />

{#snippet rootPage()}
	<InsetList>
		{#if canUseCamera}
			<InsetListRow icon={Camera} onclick={() => cameraInput?.click()}>
				{ATTACHMENT_MENU_TEXT.CAMERA}
			</InsetListRow>
		{/if}

		<InsetListRow icon={Paperclip} onclick={handleAddFiles}>
			<span class="flex-1">{ATTACHMENT_MENU_TEXT.ADD_FILES}</span>

			{#if attachmentMenu.supportedModalities.length > 0}
				<span class="flex items-center gap-1 text-muted-foreground">
					{#each attachmentMenu.supportedModalities as modality (modality.label)}
						<modality.icon aria-label={modality.label} class="size-3" />
					{/each}
				</span>
			{/if}
		</InsetListRow>
	</InsetList>

	{#if hasPrompts}
		<InsetList>
			<InsetListRow chevron icon={PROMPT_ICON} onclick={() => push({ id: AddSheetPage.PROMPTS })}>
				<span class="flex-1">{ATTACHMENT_MENU_TEXT.PROMPT}</span>
			</InsetListRow>
		</InsetList>
	{/if}

	<!-- what `/skill` and the desktop's Use skill offer, while a source offers skills -->
	{#if chatFormActions.onSkillSelect}
		<InsetList>
			<InsetListRow chevron icon={SKILL_ICON} onclick={() => push({ id: AddSheetPage.SKILLS })}>
				<span class="flex-1">{ATTACHMENT_MENU_TEXT.USE_SKILL}</span>
			</InsetListRow>
		</InsetList>
	{/if}

	<!-- the folder the Computer works in while it is on: a phone has no folder chip under the
	     composer. The Computer itself is on with `--agent`, and switched off in Tools -->
	{#if computerOn && chatFormActions.onWorkingDirectoryClick}
		<InsetList>
			<InsetListRow chevron icon={Folder} onclick={openWorkingDirectory}>
				<span class="shrink-0">{ATTACHMENT_MENU_TEXT.WORKING_DIRECTORY}</span>

				<span class="min-w-0 flex-1 truncate text-right text-body-sm text-muted-foreground">
					{chatFormActions.workingDirectory ?? ATTACHMENT_MENU_TEXT.NONE}
				</span>
			</InsetListRow>
		</InsetList>
	{/if}

	<!-- every tool a chat can have, the built-in ones and the MCP servers' too: their settings
	     open a level down, in this sheet -->
	{#if toolCounts.total > 0}
		<InsetList>
			<InsetListRow
				chevron
				icon={PencilRuler}
				onclick={() => push({ id: AddSheetPage.TOOLS, view: { id: SettingsSheetPage.TOOLS } })}
			>
				<span class="flex-1">{ATTACHMENT_MENU_TEXT.TOOLS}</span>

				<span class="text-body-sm text-muted-foreground tabular-nums">
					{toolCounts.enabled}/{toolCounts.total}
				</span>
			</InsetListRow>
		</InsetList>
	{/if}
{/snippet}

{#snippet promptsPage()}
	<!-- a new prompt goes to the Library, which comes with the advanced build -->
	{#if ADVANCED_ENABLED}
		<InsetList>
			<InsetListRow
				icon={Plus}
				onclick={() => {
					drawerOpen = false;
					isPromptDialogOpen = true;
				}}
			>
				{ATTACHMENT_MENU_TEXT.CREATE_PROMPT}
			</InsetListRow>
		</InsetList>
	{/if}

	{#each prompts.groups as group (group.source.id)}
		<InsetList title={group.source.label}>
			{#each group.entries as entry (entry.id)}
				<!-- a prompt's uses open a level down -->
				<InsetListRow
					bodyClass="flex-col items-start gap-0.5 py-2.5"
					chevron
					onclick={() =>
						push({ id: AddSheetPage.PROMPT_USE, item: { entry, source: group.source } })}
				>
					<!-- the library's prompts sit under its own title: only another origin is named -->
					{#if entry.origin !== group.source.label}
						<ChatFormPickerPromptOrigin {entry} source={group.source} />
					{/if}

					<span class="line-clamp-1 text-left">{entry.title}</span>

					{#if entry.excerpt ?? entry.description}
						<span class="line-clamp-2 text-left text-body-sm text-muted-foreground">
							{entry.excerpt ?? entry.description}
						</span>
					{/if}
				</InsetListRow>
			{/each}
		</InsetList>
	{/each}

	<!-- a source that has not answered yet holds its place -->
	{#each prompts.pendingSources as source (source.id)}
		<InsetList title={source.label}>
			<!-- eslint-disable-next-line @typescript-eslint/no-unused-vars -->
			{#each { length: PROMPT_SKELETON_ROWS } as _, index (index)}
				<div aria-hidden="true" class="flex flex-col gap-2 px-4 py-3">
					<Skeleton class="h-4 w-2/5" />

					<Skeleton class="h-3.5 w-4/5" />
				</div>
			{/each}
		</InsetList>
	{/each}
{/snippet}

{#snippet promptUsePage({ entry, source }: PromptItem)}
	<InsetList>
		{#each promptUses as option (option.use)}
			<InsetListRow
				bodyClass="flex-col items-start gap-0.5 py-2.5"
				icon={option.icon}
				onclick={() => {
					drawerOpen = false;
					chatFormActions.onPromptUse?.(source, entry, option.use);
				}}
			>
				<span class="text-left">{option.label}</span>

				<span class="text-left text-body-sm text-muted-foreground">{option.description}</span>
			</InsetListRow>
		{/each}
	</InsetList>
{/snippet}

{#snippet skillsPage()}
	{#if !isLoadingSkills && skillListings.every((listing) => listing.skills.length === 0)}
		<p class="px-3 py-2 text-body-sm text-muted-foreground">{ATTACHMENT_MENU_TEXT.NO_SKILLS}</p>
	{/if}

	{#each skillListings as listing (listing.source.id)}
		{#if listing.skills.length > 0}
			<InsetList>
				{#each listing.skills as { entry, source } (entry.id)}
					<InsetListRow
						bodyClass="flex-col items-start gap-0.5 py-2.5"
						onclick={() => {
							drawerOpen = false;
							chatFormActions.onSkillSelect?.(source, entry);
						}}
					>
						<ChatFormPickerPromptOrigin {entry} {source} />

						<span class="line-clamp-1 text-left">{entry.name}</span>

						{#if entry.description}
							<span class="line-clamp-2 text-left text-body-sm text-muted-foreground">
								{entry.description}
							</span>
						{/if}
					</InsetListRow>
				{/each}
			</InsetList>
		{/if}
	{/each}
{/snippet}
