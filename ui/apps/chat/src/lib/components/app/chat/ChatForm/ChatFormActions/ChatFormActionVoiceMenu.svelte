<!-- Choose the microphone and transcription language from the microphone context menu. -->
<script lang="ts">
	import * as ContextMenu from '@ggml-org/llama-ui/ui/context-menu';
	import {
		listMicrophones,
		type Microphone,
		VOICE_MICROPHONE_AUTO,
		VOICE_MICROPHONE_DEFAULT
	} from '@ggml-org/llama-voice';
	import { Check } from '@lucide/svelte';
	import {
		ICON_CLASS_DEFAULT,
		SETTINGS_KEYS,
		VOICE_LANGUAGE_CODES,
		VOICE_MENU_TEXT,
		VOICE_SETTINGS_LABEL
	} from '#lib/constants/index.ts';
	import { settingsStore } from '#lib/stores/index.ts';
	import type { Snippet } from 'svelte';

	interface Props {
		children: Snippet;
		disabled?: boolean;
	}

	let { children, disabled = false }: Props = $props();

	const MIC_KEY = SETTINGS_KEYS.VOICE_MICROPHONE;
	const LANGUAGE_KEY = SETTINGS_KEYS.VOICE_TRANSCRIPTION_LANGUAGE;

	let microphones = $state<Microphone[]>([]);

	let open = $state(false);

	let config = $derived(settingsStore.config);
	let micCurrent = $derived(String(config[MIC_KEY] ?? VOICE_MICROPHONE_AUTO));
	let languageCurrent = $derived(String(config[LANGUAGE_KEY] ?? '').trim());

	let micOptions = $derived.by(() => {
		const list = microphones
			.map((mic, index) => ({
				label: mic.label || VOICE_SETTINGS_LABEL.microphone(index + 1),
				value: mic.deviceId
			}))
			.filter((option) => option.value);
		const fixed = [VOICE_MICROPHONE_AUTO, VOICE_MICROPHONE_DEFAULT];

		// a microphone picked earlier that is not plugged in now stays visible as the choice
		if (!fixed.includes(micCurrent) && !list.some((option) => option.value === micCurrent)) {
			list.push({ label: VOICE_SETTINGS_LABEL.disconnectedMicrophone, value: micCurrent });
		}

		return [
			{ label: VOICE_SETTINGS_LABEL.automatic, value: VOICE_MICROPHONE_AUTO },
			{ label: VOICE_SETTINGS_LABEL.systemDefault, value: VOICE_MICROPHONE_DEFAULT },
			...list
		];
	});

	const languageNames = new Intl.DisplayNames(undefined, { type: 'language' });

	let languageOptions = $derived.by(() => {
		const codes: string[] = [...VOICE_LANGUAGE_CODES];

		// a language typed in earlier stays visible as the choice
		if (languageCurrent && !codes.includes(languageCurrent)) codes.push(languageCurrent);

		return codes
			.map((code) => ({ label: languageName(code), value: code }))
			.sort((a, b) => a.label.localeCompare(b.label));
	});

	let languageLabel = $derived(
		languageCurrent ? languageName(languageCurrent) : VOICE_MENU_TEXT.AUTO_LANGUAGE
	);

	function languageName(code: string): string {
		try {
			return languageNames.of(code) ?? code;
		} catch {
			return code;
		}
	}

	// the browser names its microphones only once the page may use one, so the list is read
	// again each time the menu opens
	function refreshMicrophones() {
		listMicrophones().then(
			(list) => (microphones = list),
			() => (microphones = [])
		);
	}

	function set(key: string, value: string) {
		settingsStore.updateConfig(key, value);
	}
</script>

{#snippet checkmark(selected: boolean)}
	{#if selected}
		<Check class="{ICON_CLASS_DEFAULT} shrink-0 text-(--action-primary)" />
	{/if}
{/snippet}

<ContextMenu.Root bind:open onOpenChange={(isOpen) => isOpen && refreshMicrophones()}>
	<ContextMenu.Trigger class="contents" {disabled}>
		{@render children()}
	</ContextMenu.Trigger>

	<ContextMenu.Content class="w-72">
		<ContextMenu.Group>
			<ContextMenu.Label>{VOICE_MENU_TEXT.MICROPHONE}</ContextMenu.Label>

			{#each micOptions as option (option.value)}
				<ContextMenu.Item class="gap-3" onSelect={() => set(MIC_KEY, option.value)}>
					<span class="min-w-0 flex-1">{option.label}</span>

					{@render checkmark(option.value === micCurrent)}
				</ContextMenu.Item>
			{/each}
		</ContextMenu.Group>

		<ContextMenu.Separator />

		<ContextMenu.Sub>
			<ContextMenu.SubTrigger class="gap-3">
				<span class="flex-1">{VOICE_MENU_TEXT.LANGUAGE}</span>

				<span class="truncate text-muted-foreground">{languageLabel}</span>
			</ContextMenu.SubTrigger>

			<ContextMenu.SubContent class="max-h-80 w-56 overflow-y-auto">
				<ContextMenu.Item class="gap-3" onSelect={() => set(LANGUAGE_KEY, '')}>
					<span class="flex-1">{VOICE_MENU_TEXT.AUTO_LANGUAGE}</span>

					{@render checkmark(!languageCurrent)}
				</ContextMenu.Item>

				<ContextMenu.Separator />

				{#each languageOptions as option (option.value)}
					<ContextMenu.Item class="gap-3" onSelect={() => set(LANGUAGE_KEY, option.value)}>
						<span class="flex-1">{option.label}</span>

						{@render checkmark(option.value === languageCurrent)}
					</ContextMenu.Item>
				{/each}
			</ContextMenu.SubContent>
		</ContextMenu.Sub>
	</ContextMenu.Content>
</ContextMenu.Root>
