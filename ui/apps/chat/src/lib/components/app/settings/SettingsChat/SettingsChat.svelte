<script lang="ts">
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { RefreshCw } from '@lucide/svelte';
	import { CollapsibleSection } from '#lib/components/app/index.ts';
	import {
		SettingsChatEssentials,
		SettingsChatFields,
		SettingsChatImportExportTab,
		SettingsChatToolsTab,
		SettingsChatVoiceTab,
		SettingsFooter,
		SettingsHuggingFaceAccount,
		SettingsResetButton
	} from '#lib/components/app/settings/index.ts';
	import SettingsGroup from '#lib/components/app/settings/SettingsGroup.svelte';
	import {
		NUMERIC_FIELDS,
		POSITIVE_INTEGER_FIELDS,
		SETTINGS_CHAT_SECTIONS,
		SETTINGS_ESSENTIAL_FIELDS,
		SETTINGS_KEYS,
		SETTINGS_SECTION_SLUGS,
		SETTINGS_SECTION_TITLES,
		settingsChatSections
	} from '#lib/constants/index.ts';
	import { ColorMode } from '#lib/enums/ui.enums.ts';
	import { agenticMode } from '#lib/stores/agentic-mode.svelte.ts';
	import { deviceStore, modelsStore, serverStore, settingsStore } from '#lib/stores/index.ts';
	import { isSettingShownOn } from '#lib/utils/index.ts';
	import { setMode } from 'mode-watcher';
	import { fade } from 'svelte/transition';
	const ADVANCED_LABEL = 'Advanced settings';
	/** The first section's heading, which stands where the dialog's title would. */
	const GENERAL_HEADING = 'General settings';

	interface Props {
		onClose?: () => void;
	}

	let { onClose }: Props = $props();

	let localConfig: SettingsConfigType = $state({ ...settingsStore.config });
	// the config as the form last read it: Save writes only what was changed since, so settings
	// saved elsewhere meanwhile (an MCP server added, say) are not written back over
	let baseline: SettingsConfigType = { ...settingsStore.config };

	// the tools and MCP servers show on a server that runs agents
	const showMcpServers = $derived(
		settingsChatSections(agenticMode.enabled, false).some(
			(section) => section.slug === SETTINGS_SECTION_SLUGS.TOOLS
		)
	);

	// General lists the few settings most people change; every other one waits under
	// Advanced settings, grouped by the section it belongs to
	const advancedGroups = $derived(
		settingsChatSections(agenticMode.enabled)
			.map((section) => ({
				fields: (section.fields ?? []).filter(
					(field) => !field.isEssential && isSettingShownOn(field, deviceStore.isMobile)
				),
				slug: section.slug,
				title: section.title
			}))
			.filter((group) => group.fields.length > 0)
	);

	// a setting for another kind of device is left out
	let sectionFields = $derived(
		SETTINGS_ESSENTIAL_FIELDS.filter((field) =>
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

{#snippet advancedTrigger()}
	<span class="text-title">{ADVANCED_LABEL}</span>
{/snippet}

<div in:fade={{ duration: 150 }} class="mx-auto flex size-full flex-col">
	<div class="flex flex-1 flex-col">
		<div class="w-full flex-1 px-4 md:px-0">
			<div class="space-y-6 pt-2.5 md:pt-0">
				<div class="grid">
					<div class="space-y-10">
						<SettingsGroup title={GENERAL_HEADING}>
							<SettingsChatEssentials
								fields={sectionFields}
								{localConfig}
								onConfigChange={handleConfigChange}
								onThemeChange={handleThemeChange}
							/>
						</SettingsGroup>

						{#if showMcpServers}
							<div class="border-t border-border/30 pt-10">
								<SettingsGroup title={SETTINGS_SECTION_TITLES.TOOLS}>
									<SettingsChatToolsTab />
								</SettingsGroup>
							</div>
						{/if}

						<div class="border-t border-border/30 pt-10">
							<SettingsGroup title={SETTINGS_SECTION_TITLES.IMPORT_EXPORT}>
								<SettingsChatImportExportTab />
							</SettingsGroup>
						</div>

						<CollapsibleSection
							defaultOpen={false}
							trigger={advancedTrigger}
							triggerClass="flex w-full items-center border-t border-border/30 pt-10 text-left"
						>
							<div class="space-y-12 pt-6">
								{#each advancedGroups as group (group.slug)}
									<SettingsGroup sub title={group.title}>
										{#if group.slug === SETTINGS_SECTION_SLUGS.VOICE}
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

								<SettingsHuggingFaceAccount />

								<div class="flex justify-end gap-2">
									<SettingsResetButton onReset={handleReset} />

									<Button onclick={() => window.location.reload()} variant="outline">
										<RefreshCw class="size-icon-md" />
										Reload app
									</Button>
								</div>
							</div>
						</CollapsibleSection>
					</div>
				</div>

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
