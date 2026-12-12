<script lang="ts">
	import * as Tooltip from '@ggml-org/llama-ui/ui/tooltip';
	import { AlertCircle, Loader2 } from '@lucide/svelte';
	import { X } from '@lucide/svelte';
	import { ActionIcon } from '#lib/chat/components/app/index.ts';
	import { isSkillManifest } from '#lib/chat/extensions/mcp/skills/format.ts';
	import { mcpStore } from '#lib/chat/extensions/mcp/stores/index.svelte.ts';
	import type { MCPResourceAttachment } from '#lib/chat/extensions/mcp/types.ts';
	import { getResourceDisplayName, getResourceIcon } from '#lib/chat/extensions/mcp/utils.ts';

	interface Props {
		attachment: MCPResourceAttachment;
		class?: string;
		onclick?: () => void;
		onRemove?: (attachmentId: string) => void;
	}

	let { attachment, class: className, onclick, onRemove }: Props = $props();

	const ResourceIcon = $derived(
		getResourceIcon(attachment.resource.mimeType, attachment.resource.uri)
	);
	// a skill's file is SKILL.md whatever the skill: its attachment says which skill in its title
	const displayName = $derived(
		isSkillManifest(attachment.resource.uri) && attachment.resource.title
			? attachment.resource.title
			: getResourceDisplayName(attachment.resource)
	);
	const serverName = $derived(mcpStore.getServerDisplayName(attachment.resource.serverName));
	const favicon = $derived(mcpStore.getServerFavicon(attachment.resource.serverName));

	function getStatusClass(attachment: MCPResourceAttachment): string {
		if (attachment.error) return 'border-line-danger-soft bg-surface-danger';

		if (attachment.loading) return 'border-border/50 bg-muted/30';

		return 'border-border/50 bg-muted/30';
	}
</script>

<Tooltip.Root>
	<Tooltip.Trigger>
		<button
			class={[
				'flex flex-shrink-0 items-center gap-1.5 rounded-md border px-2 py-0.75 text-body-sm transition-colors',
				getStatusClass(attachment),
				onclick && 'cursor-pointer hover:bg-muted/50',
				className
			]}
			disabled={!onclick}
			{onclick}
			type="button"
		>
			{#if attachment.loading}
				<Loader2 class="size-icon-xs animate-spin text-muted-foreground" />
			{:else if attachment.error}
				<AlertCircle class="size-icon-xs text-fg-danger" />
			{:else}
				<ResourceIcon class="size-icon-xs text-muted-foreground" />
			{/if}

			<span class="max-w-37.5 truncate text-caption">
				{displayName}
			</span>

			{#if onRemove}
				<ActionIcon
					class="-my-2 -mr-1.5 bg-transparent"
					icon={X}
					iconSize="size-icon-md"
					onclick={() => onRemove?.(attachment.id)}
					stopPropagationOnClick
					tooltip="Remove"
				/>
			{/if}
		</button>
	</Tooltip.Trigger>

	<Tooltip.Content>
		<div class="flex items-center gap-1 text-caption">
			{#if favicon}
				<img
					alt={attachment.resource.serverName}
					class="size-3 shrink-0 rounded-sm"
					onerror={(e) => {
						(e.currentTarget as HTMLImageElement).style.display = 'none';
					}}
					src={favicon}
				/>
			{/if}

			<span class="truncate">
				{serverName}
			</span>
		</div>
	</Tooltip.Content>
</Tooltip.Root>
