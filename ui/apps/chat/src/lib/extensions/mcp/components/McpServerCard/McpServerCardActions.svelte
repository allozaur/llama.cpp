<script lang="ts">
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import * as DropdownMenu from '@ggml-org/llama-ui/ui/dropdown-menu';
	import { ChevronRight, Ellipsis, Pencil, RefreshCw, Trash2 } from '@lucide/svelte';
	import { MCP_SERVER_CARD_TEXT as TEXT } from '#lib/constants/index.ts';

	interface Props {
		isHealthChecking: boolean;
		onDetails: () => void;
		onEdit: () => void;
		onRefresh: () => void;
		onDelete: () => void;
	}

	let { isHealthChecking, onDelete, onDetails, onEdit, onRefresh }: Props = $props();
</script>

<!-- the details carry everything else; the menu keeps the everyday changes one click away -->
<div class="flex w-full items-center justify-between gap-2">
	<Button class="-ml-2" onclick={onDetails} size="sm" variant="ghost">
		{TEXT.DETAILS}

		<ChevronRight />
	</Button>

	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button {...props} aria-label={TEXT.MORE} class="size-7" size="icon" variant="ghost">
					<Ellipsis class="size-icon-md" />
				</Button>
			{/snippet}
		</DropdownMenu.Trigger>

		<DropdownMenu.Content align="end">
			<DropdownMenu.Item onclick={onEdit}>
				<Pencil />

				{TEXT.EDIT}
			</DropdownMenu.Item>

			<DropdownMenu.Item disabled={isHealthChecking} onclick={onRefresh}>
				<RefreshCw />

				{TEXT.RECONNECT}
			</DropdownMenu.Item>

			<DropdownMenu.Separator />

			<DropdownMenu.Item onclick={onDelete} variant="destructive">
				<Trash2 />

				{TEXT.REMOVE}
			</DropdownMenu.Item>
		</DropdownMenu.Content>
	</DropdownMenu.Root>
</div>
