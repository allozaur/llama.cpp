<!--
	In the working directory picker, before the chat starts: whether the agent works in a git
	worktree of the folder, made for the session on its own branch, rather than in the folder itself.
-->
<script lang="ts">
	import { Switch } from '@ggml-org/llama-ui/ui/switch';
	import * as Tooltip from '@ggml-org/llama-ui/ui/tooltip';
	import {
		ENVIRONMENT_WORKTREE_HINT,
		ENVIRONMENT_WORKTREE_LABEL,
		SETTINGS_KEYS
	} from '#lib/chat/constants/index.ts';
	import { settingsStore } from '#lib/chat/stores/index.ts';
	import type { ClassValue } from 'svelte/elements';

	interface Props {
		class?: ClassValue;
		disabled?: boolean;
	}

	let { class: className = '', disabled = false }: Props = $props();

	const id = $props.id();

	const checked = $derived(
		settingsStore.config[SETTINGS_KEYS.AGENTIC_USE_WORKTREE_FOR_CWD] === true
	);
</script>

<!-- the hint covers the word and the switch alike: the whole label is the trigger -->
<Tooltip.Root>
	<Tooltip.Trigger>
		{#snippet child({ props })}
			<label
				{...props}
				class={[
					'flex cursor-pointer items-center gap-2 text-muted-foreground select-none',
					disabled && 'cursor-not-allowed opacity-50',
					className
				]}
				for={id}
			>
				{ENVIRONMENT_WORKTREE_LABEL}

				<Switch
					{checked}
					{disabled}
					{id}
					onCheckedChange={(value) =>
						settingsStore.updateConfig(SETTINGS_KEYS.AGENTIC_USE_WORKTREE_FOR_CWD, value)}
				/>
			</label>
		{/snippet}
	</Tooltip.Trigger>

	<!-- a narrow tooltip, so the hint wraps onto a few short lines -->
	<Tooltip.Content class="max-w-60">
		<p>{ENVIRONMENT_WORKTREE_HINT}</p>
	</Tooltip.Content>
</Tooltip.Root>
