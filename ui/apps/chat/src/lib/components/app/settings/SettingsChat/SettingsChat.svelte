<script lang="ts">
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import * as Collapsible from '@ggml-org/llama-ui/ui/collapsible';
	import { ChevronDown, ChevronLeft, ChevronRight, RefreshCw } from '@lucide/svelte';
	import {
		SettingsChatDesktopSidebar,
		SettingsChatEssentials,
		SettingsChatFields,
		SettingsChatImportExportTab,
		SettingsMcpServers,
		SettingsChatMobileHeader,
		SettingsChatVoiceTab,
		SettingsFooter,
		SettingsHuggingFaceAccount,
		SettingsResetButton
	} from '#lib/components/app/settings/index.ts';
	import SettingsGroup from '#lib/components/app/settings/SettingsGroup.svelte';
	import type { SettingsFieldGroup } from '#lib/constants/index.ts';
	import {
		NUMERIC_FIELDS,
		POSITIVE_INTEGER_FIELDS,
		SETTINGS_API_KEY_FIELDS,
		SETTINGS_CHAT_SECTIONS,
		SETTINGS_ESSENTIAL_FIELDS,
		SETTINGS_FEATURE_FIELDS,
		SETTINGS_KEYS,
		SETTINGS_SECTION_SLUGS,
		SETTINGS_SECTION_TITLES,
		SETTINGS_VOICE_ESSENTIAL_FIELDS,
		settingsAdvancedSections
	} from '#lib/constants/index.ts';
	import { ColorMode } from '#lib/enums/ui.enums.ts';
	import { agenticMode } from '#lib/stores/agentic-mode.svelte.ts';
	import { deviceStore, modelsStore, serverStore, settingsStore } from '#lib/stores/index.ts';
	import type { SettingsSection, SettingsSectionTitle } from '#lib/types/index.ts';
	import { isSettingShownOn } from '#lib/utils/index.ts';
	import { setMode } from 'mode-watcher';
	import { fade, fly } from 'svelte/transition';

	const TEXT = {
		ADVANCED: 'Advanced settings',
		ADVANCED_GROUPS: 'Advanced',
		ADVANCED_NOTE:
			'Every other setting, by topic: the composer, messages, models, the agent, voice and developer options.',
		ADVANCED_OPEN: 'Open',
		BACK: 'Back to settings',
		FEATURES: 'Features',
		/** The first section's heading, which stands where the dialog's title would. */
		HEADING: 'Settings'
	} as const;

	/** The settings' two levels: the page itself, and the advanced settings one step in. */
	const SettingsLevel = { ADVANCED: 'advanced', MAIN: 'main' } as const;

	type SettingsLevel = (typeof SettingsLevel)[keyof typeof SettingsLevel];

	const FADE_MS = 150;
	const SLIDE_MS = 250;
	/** Where a level waits outside the view: the first one to the left, the second to the right. */
	const SLIDE_OUT_LEFT = '-100%';
	const SLIDE_OUT_RIGHT = '100%';

	interface Props {
		onClose?: () => void;
	}

	let { onClose }: Props = $props();

	let level = $state<SettingsLevel>(SettingsLevel.MAIN);
	let contentEl = $state<HTMLDivElement>();

	// a level starts at its top, whichever of the dialog or the page scrolls
	function showLevel(next: SettingsLevel) {
		level = next;

		let el: HTMLElement | null = contentEl ?? null;

		while (el) {
			const { overflowY } = getComputedStyle(el);

			if ((overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight)
				break;

			el = el.parentElement;
		}

		(el ?? document.scrollingElement)?.scrollTo({ top: 0 });
	}

	let localConfig: SettingsConfigType = $state({ ...settingsStore.config });
	// the config as the form last read it: Save writes only what was changed since, so settings
	// saved elsewhere meanwhile (an MCP server added, say) are not written back over
	let baseline: SettingsConfigType = { ...settingsStore.config };

	// a server that asks for an API key lets nobody in without one, so a saved key says it asks:
	// its field then sits with the essential settings
	const apiKeyRequired = $derived(Boolean(settingsStore.config[SETTINGS_KEYS.API_KEY]));

	// every other setting, in sections by topic with a menu beside them
	const advancedSections = $derived(
		settingsAdvancedSections(agenticMode.enabled, apiKeyRequired).map((section) => ({
			...section,
			groups: section.groups.map(shownOnThisDevice).filter(hasFields)
		}))
	);

	// an agent has more to set up, so its settings open as sections with a menu beside them:
	// General, the MCP servers, each topic, then the data. A plain chat keeps to one short page,
	// with the topics one level in.
	const showsAllSections = $derived(agenticMode.enabled);

	const allSections = $derived<SettingsSection[]>([
		...registrySections(SETTINGS_SECTION_SLUGS.GENERAL),
		...(showMcpServers ? registrySections(SETTINGS_SECTION_SLUGS.TOOLS) : []),
		...advancedSections,
		...registrySections(SETTINGS_SECTION_SLUGS.IMPORT_EXPORT)
	]);

	const menuSections = $derived(showsAllSections ? allSections : advancedSections);

	let activeSlug = $state<string>();
	let activeSection = $derived(
		menuSections.find((section) => section.slug === activeSlug) ?? menuSections[0]
	);
	let activeGroups = $derived(
		advancedSections.find((section) => section.slug === activeSection?.slug)?.groups ?? []
	);

	// with every section at hand, a section's rarely changed groups wait folded under Advanced;
	// the plain chat's sections are the advanced settings already, so they list every group
	let plainGroups = $derived(
		showsAllSections ? activeGroups.filter((group) => !group.isAdvanced) : activeGroups
	);
	let foldedGroups = $derived(
		showsAllSections ? activeGroups.filter((group) => group.isAdvanced) : []
	);
	let showFolded = $state(false);

	function registrySections(slug: string): SettingsSection[] {
		return SETTINGS_CHAT_SECTIONS.filter((section) => section.slug === slug);
	}

	function shownOnThisDevice(group: SettingsFieldGroup): SettingsFieldGroup {
		return {
			...group,
			fields: group.fields.filter((field) =>
				isSettingShownOn(field, deviceStore.isMobile)
			)
		};
	}

	function hasFields(group: SettingsFieldGroup): boolean {
		return group.fields.length > 0;
	}

	function showSection(title: SettingsSectionTitle) {
		const found = menuSections.find((section) => section.title === title);

		if (found) activeSlug = found.slug;
	}

	// a setting for another kind of device is left out
	let sectionFields = $derived(
		SETTINGS_ESSENTIAL_FIELDS.filter((field) =>
			isSettingShownOn(field, deviceStore.isMobile)
		)
	);
	let featureFields = $derived(
		SETTINGS_FEATURE_FIELDS.filter((field) =>
			isSettingShownOn(field, deviceStore.isMobile)
		)
	);

	// inputs hand back strings for numeric fields, so compare stringified values
	let hasChanges = $derived.by(() => {
		return changedKeys().length > 0;
	});

	let fetchInitiated = false;

	$effect(() => {
		if (serverStore.isRouterMode && !fetchInitiated) {
			fetchInitiated = true;

			void modelsStore
				.fetch()
				.then(() => modelsStore.fetchRouterModels())
				.then(() => modelsStore.props.fetchModalitiesForLoadedModels())
				.then(() => modelsStore.ensureFirstModelSelected());
		}
	});

	function handleThemeChange(newTheme: string) {
		localConfig.theme = newTheme;
		setMode(newTheme as ColorMode);
	}

	function handleConfigChange(key: string, value: string | boolean) {
		localConfig[key] = value;

		// discover needs the hub metadata reads: checking it turns the hub on,
		// unchecking it turns the hub back off, so the checkbox never lies
		if (key === SETTINGS_KEYS.ENABLE_DISCOVER_MODELS) {
			localConfig[SETTINGS_KEYS.USE_HUGGING_FACE_HUB] = value === true;

			// it opens from the Models page, so checking it shows Models too; unchecking it
			// leaves Models as it is, since Models is useful without it
			if (value === true) localConfig[SETTINGS_KEYS.SHOW_MODELS_MANAGER] = true;
		}
	}

	/** The keys the form changed since it last read the config. */
	function changedKeys(): string[] {
		const keys = new Set([...Object.keys(baseline), ...Object.keys(localConfig)]);

		return [...keys].filter(
			(key) => String(localConfig[key] ?? '') !== String(baseline[key] ?? '')
		);
	}

	/** Reads the config afresh into the form. */
	function readConfig() {
		baseline = { ...settingsStore.config };
		localConfig = { ...baseline };
	}

	function handleReset() {
		readConfig();
		setMode(localConfig.theme as ColorMode);
	}

	function handleSave() {
		if (
			localConfig.customJson &&
			typeof localConfig.customJson === 'string' &&
			localConfig.customJson.trim()
		) {
			try {
				JSON.parse(localConfig.customJson);
			} catch (error) {
				alert('Invalid JSON in custom parameters. Please check the format and try again.');
				console.error(error);

				return;
			}
		}

		const processedConfig: Partial<SettingsConfigType> = Object.fromEntries(
			changedKeys().map((key) => [key, localConfig[key]])
		);

		for (const field of NUMERIC_FIELDS) {
			if (processedConfig[field] !== undefined && processedConfig[field] !== '') {
				const numValue = Number(processedConfig[field]);

				if (!isNaN(numValue)) {
					if ((POSITIVE_INTEGER_FIELDS as readonly string[]).includes(field)) {
						const entryByMinMax = SETTINGS_CHAT_SECTIONS.flatMap(
							(section) => section.fields ?? []
						).find((entry) => entry.key === field);
						const lo = entryByMinMax?.min ?? 1;
						const hi = entryByMinMax?.max ?? Number.POSITIVE_INFINITY;

						processedConfig[field] = Math.max(lo, Math.min(hi, Math.round(numValue)));
					} else {
						processedConfig[field] = numValue;
					}
				} else {
					alert(`Invalid numeric value for ${field}. Please enter a valid number.`);

					return;
				}
			}
		}

		settingsStore.updateMultipleConfig(processedConfig);
		readConfig();
		onClose?.();
	}

	export function reset() {
		readConfig();
	}
</script>

<div in:fade={{ duration: FADE_MS }} class="mx-auto flex size-full flex-col">
	<div class="flex flex-1 flex-col">
		<div class="w-full flex-1 px-4 md:px-0">
			<div bind:this={contentEl} class="space-y-6 pt-2.5 md:pt-0">
				{#if showsAllSections}
					<h3 class="mb-8 text-title">{TEXT.HEADING}</h3>

					{@render sectionsWithMenu()}
				{:else}
					<!-- two levels in one cell: the first slides out to the left as the advanced
					     settings slide in from the right, and back -->
					<div class="grid overflow-x-clip *:col-start-1 *:row-start-1">
						{#if level === SettingsLevel.MAIN}
							<div
								in:fly={{ duration: SLIDE_MS, x: SLIDE_OUT_LEFT }}
								out:fly={{ duration: SLIDE_MS, x: SLIDE_OUT_LEFT }}
								class="space-y-12"
							>
								<SettingsGroup title={TEXT.HEADING}>
									{@render essentials()}
								</SettingsGroup>

								<div class="border-t border-border/30 pt-12">
									<SettingsGroup title={TEXT.FEATURES}>
										{@render features()}
									</SettingsGroup>
								</div>

								<div class="border-t border-border/30 pt-12">
									<SettingsGroup title={SETTINGS_SECTION_TITLES.VOICE}>
										<SettingsChatVoiceTab
											fields={SETTINGS_VOICE_ESSENTIAL_FIELDS}
											{localConfig}
											onConfigChange={handleConfigChange}
										/>
									</SettingsGroup>
								</div>

								<div class="border-t border-border/30 pt-12">
									<SettingsGroup title={SETTINGS_SECTION_TITLES.IMPORT_EXPORT}>
										<SettingsChatImportExportTab />
									</SettingsGroup>
								</div>

								<div class="border-t border-border/30 pt-12">
									<SettingsGroup title={TEXT.ADVANCED}>
										<div class="flex items-center justify-between gap-6">
											<p class="text-body-sm text-muted-foreground">{TEXT.ADVANCED_NOTE}</p>

											<Button onclick={() => showLevel(SettingsLevel.ADVANCED)} variant="outline">
												{TEXT.ADVANCED_OPEN}

												<ChevronRight class="size-icon-md" />
											</Button>
										</div>
									</SettingsGroup>
								</div>
							</div>
						{:else}
							<div
								in:fly={{ duration: SLIDE_MS, x: SLIDE_OUT_RIGHT }}
								out:fly={{ duration: SLIDE_MS, x: SLIDE_OUT_RIGHT }}
							>
								<div class="mb-8 flex items-center gap-2">
									<Button
										aria-label={TEXT.BACK}
										class="-ml-2"
										onclick={() => showLevel(SettingsLevel.MAIN)}
										size="icon"
										variant="ghost"
									>
										<ChevronLeft class="size-icon-md" />
									</Button>

									<h3 class="text-title">{TEXT.ADVANCED}</h3>
								</div>

								{@render sectionsWithMenu()}
							</div>
						{/if}
					</div>
				{/if}

				<div class="mt-8 border-t border-border/30 pt-6 pb-6 md:pb-0">
					<p class="text-caption text-muted-foreground">
						Settings are saved in browser's localStorage
					</p>
				</div>
			</div>

			<SettingsFooter {hasChanges} onSave={handleSave} />
		</div>
	</div>
</div>

{#snippet essentials()}
	<SettingsChatEssentials
		fields={sectionFields}
		{localConfig}
		onConfigChange={handleConfigChange}
		onThemeChange={handleThemeChange}
	/>

	{#if apiKeyRequired}
		<SettingsChatFields
			fields={SETTINGS_API_KEY_FIELDS}
			{localConfig}
			onConfigChange={handleConfigChange}
		/>
	{/if}
{/snippet}

{#snippet features()}
	<SettingsChatEssentials
		fields={featureFields}
		{localConfig}
		onConfigChange={handleConfigChange}
	/>
{/snippet}

{#snippet sectionsWithMenu()}
	<div class="flex flex-col md:flex-row md:gap-8">
		<SettingsChatDesktopSidebar
			isActive={(section) => section.slug === activeSection?.slug}
			onSectionChange={showSection}
			sections={menuSections}
		/>

		<SettingsChatMobileHeader
			isActive={(section) => section.slug === activeSection?.slug}
			onSectionChange={showSection}
			sections={menuSections}
		/>

		{#if activeSection}
			<div class="min-w-0 flex-1 space-y-12">
				{#if activeSection.slug === SETTINGS_SECTION_SLUGS.GENERAL}
					<SettingsGroup sub title={activeSection.title}>
						{@render essentials()}
					</SettingsGroup>

					<SettingsGroup sub title={TEXT.FEATURES}>
						{@render features()}
					</SettingsGroup>
				{:else if activeSection.slug === SETTINGS_SECTION_SLUGS.TOOLS}
					<SettingsMcpServers />
				{:else if activeSection.slug === SETTINGS_SECTION_SLUGS.IMPORT_EXPORT}
					<SettingsChatImportExportTab />
				{:else}
					{@render groups(plainGroups, activeSection.slug)}

					{#if foldedGroups.length > 0}
						<Collapsible.Root bind:open={showFolded}>
							<Collapsible.Trigger
								class="flex items-center gap-1 text-label text-muted-foreground hover:text-foreground"
							>
								{#if showFolded}
									<ChevronDown class="size-icon-sm" />
								{:else}
									<ChevronRight class="size-icon-sm" />
								{/if}

								{TEXT.ADVANCED_GROUPS}
							</Collapsible.Trigger>

							<Collapsible.Content>
								<div class="space-y-12 pt-8">
									{@render groups(foldedGroups, activeSection.slug)}
								</div>
							</Collapsible.Content>
						</Collapsible.Root>
					{/if}

					{#if activeSection.slug === SETTINGS_SECTION_SLUGS.DEVELOPER}
						<SettingsHuggingFaceAccount />

						<div class="flex justify-end gap-2">
							<SettingsResetButton onReset={handleReset} />

							<Button onclick={() => window.location.reload()} variant="outline">
								<RefreshCw class="size-icon-md" />
								Reload app
							</Button>
						</div>
					{/if}
				{/if}
			</div>
		{/if}
	</div>
{/snippet}

{#snippet groups(entries: SettingsFieldGroup[], slug: string)}
	{#each entries as group (group.title)}
		<SettingsGroup sub title={group.title}>
			{#if slug === SETTINGS_SECTION_SLUGS.VOICE}
				<SettingsChatVoiceTab
					fields={group.fields}
					{localConfig}
					onConfigChange={handleConfigChange}
				/>
			{:else}
				<SettingsChatFields
					fields={group.fields}
					{localConfig}
					onConfigChange={handleConfigChange}
				/>
			{/if}
		</SettingsGroup>
	{/each}
{/snippet}
