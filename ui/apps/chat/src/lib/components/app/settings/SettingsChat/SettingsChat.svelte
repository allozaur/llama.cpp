<script lang="ts">
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { RefreshCw } from '@lucide/svelte';
	import {
		SettingsChatConnectorsTab,
		SettingsChatDesktopSidebar,
		SettingsChatFields,
		SettingsChatImportExportTab,
		SettingsChatMobileHeader,
		SettingsChatVoiceTab,
		SettingsFooter,
		SettingsResetButton
	} from '#lib/components/app/settings/index.ts';
	import {
		NUMERIC_FIELDS,
		POSITIVE_INTEGER_FIELDS,
		SETTINGS_KEYS,
		SETTINGS_SECTION_SLUGS,
		settingsChatSections
	} from '#lib/constants/index.ts';
	import { ColorMode } from '#lib/enums/ui.enums.ts';
	import { agenticMode } from '#lib/stores/agentic-mode.svelte.ts';
	import { deviceStore, modelsStore, serverStore, settingsStore } from '#lib/stores/index.ts';
	import type { SettingsSection, SettingsSectionTitle } from '#lib/types/index.ts';
	import { isSettingShownOn } from '#lib/utils/index.ts';
	import { setMode } from 'mode-watcher';
	import { tick } from 'svelte';
	import { fade } from 'svelte/transition';
	interface Props {
		initialSection?: string;
		/** Where the phone's section tabs pin, see SettingsChatMobileHeader */
		mobileHeaderClass?: string;
		onSectionChange?: (section: SettingsSectionTitle) => void;
		onClose?: () => void;
	}

	let { initialSection, mobileHeaderClass, onClose, onSectionChange }: Props = $props();

	let activeSlug = $derived(initialSection ?? SETTINGS_SECTION_SLUGS.GENERAL);

	let contentEl = $state<HTMLDivElement>();

	// a new section starts at its top, whether the dialog, the drawer or the page scrolls
	function scrollToTop() {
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
	// saved elsewhere meanwhile (a connector added, say) are not written back over
	let baseline: SettingsConfigType = { ...settingsStore.config };

	// the sections of the dialog: Connectors only while Enable connectors is on. Tools are not
	// one of them here: on a desktop they open under the chat form, from the + menu
	const sections = $derived(
		settingsChatSections(
			agenticMode.fromServer,
			localConfig[SETTINGS_KEYS.ENABLE_CONNECTORS] !== false
		).filter((section) => section.slug !== SETTINGS_SECTION_SLUGS.TOOLS)
	);

	function handleSectionChange(section: SettingsSectionTitle) {
		const found = sections.find((s) => s.title === section);

		if (found && found.slug !== activeSlug) {
			activeSlug = found.slug;
			void tick().then(scrollToTop);
		}

		onSectionChange?.(section);
	}

	let currentSection = $derived(
		sections.find((section) => section.slug === activeSlug) || sections[0]
	);

	// a setting for another kind of device is left out
	let sectionFields = $derived(
		(currentSection.fields ?? []).filter((field) => isSettingShownOn(field, deviceStore.isMobile))
	);

	// inputs hand back strings for numeric fields, so compare stringified values
	let hasChanges = $derived.by(() => {
		return changedKeys().length > 0;
	});

	let mobileHeader: { updateCarousel: () => void } | undefined;

	let fetchInitiated = false;

	$effect(() => {
		if (serverStore.isRouterMode && currentSection.fields?.length && !fetchInitiated) {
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
		mobileHeader?.updateCarousel();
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
						const entryByMinMax = sections
							.flatMap((section) => section.fields ?? [])
							.find((entry) => entry.key === field);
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

<div in:fade={{ duration: 150 }} class="mx-auto flex size-full flex-col">
	<div class="flex flex-1 flex-col md:flex-row md:gap-4">
		<SettingsChatDesktopSidebar
			isActive={(section: SettingsSection) => section.slug === activeSlug}
			onSectionChange={handleSectionChange}
			{sections}
		/>

		<SettingsChatMobileHeader
			bind:this={mobileHeader}
			class={mobileHeaderClass}
			isActive={(section: SettingsSection) => section.slug === activeSlug}
			onSectionChange={handleSectionChange}
			{sections}
		/>

		<div bind:this={contentEl} class="mx-auto max-w-2xl px-4 flex-1 md:mt-4">
			<div class="space-y-6 pt-3">
				<div class="grid">
					{#if currentSection.slug === SETTINGS_SECTION_SLUGS.EXTENSIONS}
						<SettingsChatConnectorsTab />
					{:else if currentSection.slug === SETTINGS_SECTION_SLUGS.IMPORT_EXPORT}
						<SettingsChatImportExportTab />
					{:else if currentSection.slug === SETTINGS_SECTION_SLUGS.VOICE && currentSection.fields}
						<SettingsChatVoiceTab
							fields={sectionFields}
							{localConfig}
							onConfigChange={handleConfigChange}
						/>
					{:else if currentSection.fields}
						<div class="space-y-6">
							<SettingsChatFields
								fields={sectionFields}
								{localConfig}
								onConfigChange={handleConfigChange}
								onThemeChange={handleThemeChange}
							/>

							{#if currentSection.slug === SETTINGS_SECTION_SLUGS.GENERAL}
								<div class="flex justify-end gap-2">
									<SettingsResetButton onReset={handleReset} />

									<Button onclick={() => window.location.reload()} variant="outline">
										<RefreshCw class="size-icon-md" />
										Reload app
									</Button>
								</div>
							{/if}
						</div>
					{/if}
				</div>

				<div class="mt-8 border-t border-border/30 pt-6 pb-6">
					<p class="text-caption text-muted-foreground">
						Settings are saved in browser's localStorage
					</p>
				</div>
			</div>

			<SettingsFooter {hasChanges} onSave={handleSave} />
		</div>
	</div>
</div>
