<script lang="ts">
	import ChatMessageVisual from './ChatMessageVisual.svelte';
	import { buttonVariants } from '@ggml-org/llama-ui/ui/button';
	import * as Dialog from '@ggml-org/llama-ui/ui/dialog';
	import { Maximize2, Minimize2 } from '@lucide/svelte';

	interface Props {
		compact?: boolean;
		html: string;
		title: string;
	}

	let { compact = false, html, title }: Props = $props();
	let open = $state(false);
</script>

<Dialog.Root bind:open>
	<Dialog.Trigger
		aria-label="Full screen"
		class={buttonVariants({
			class: compact ? 'size-8' : '',
			size: compact ? 'icon-sm' : 'xs',
			variant: 'ghost'
		})}
		title="Full screen"
	>
		<Maximize2 class="size-icon-sm" />

		{#if !compact}Full screen{/if}
	</Dialog.Trigger>

	<Dialog.Content
		class="top-0! left-0! h-dvh! max-h-none! w-screen! max-w-none! translate-x-0! translate-y-0! rounded-none! border-0 bg-background pt-(--titlebar-area-height) data-[state=closed]:zoom-out-100 data-[state=open]:zoom-in-100"
		variant="panel"
	>
		<div class="flex shrink-0 items-center gap-3 border-b border-divider px-4 py-2">
			<Dialog.Title class="min-w-0 flex-1 truncate text-label font-medium">{title}</Dialog.Title>

			<Dialog.Close class={buttonVariants({ size: 'sm', variant: 'ghost' })}>
				<Minimize2 class="size-icon-sm" />
				Exit full screen
			</Dialog.Close>
		</div>

		<div class="min-h-0 flex-1 p-4">
			<ChatMessageVisual {html} onExitFullscreen={() => (open = false)} {title} />
		</div>
	</Dialog.Content>
</Dialog.Root>
