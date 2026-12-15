<script lang="ts">
	import ServerEditor from './ServerEditor.svelte';
	import * as Dialog from '@ggml-org/llama-ui/ui/dialog';
	import { Drawer, DrawerContent, DrawerTitle } from '@ggml-org/llama-ui/ui/drawer';
	import { ServerKind } from '#lib/enums/index.ts';
	import { deviceStore } from '#lib/stores/index.ts';
	import type { Server } from '#lib/types/index.ts';

	/** Named for assistive tech only: the editor shows its own heading. */
	const TITLE = 'Server';

	interface Props {
		server?: Server | null;
		/** Kind a new server starts on; the form still switches between them. */
		defaultKind?: ServerKind;
		/** Access code a new pairing starts from, e.g. the one this machine advertises. */
		defaultCode?: string;
		onOpenChange?: (open: boolean) => void;
		/** A remote server was paired; its tunnel is open. */
		onPaired?: (server: Server) => void;
		onSaved?: (server: Server) => void;
		open?: boolean;
	}

	let {
		defaultCode,
		defaultKind,
		onOpenChange,
		onPaired,
		onSaved,
		open = $bindable(false),
		server = null
	}: Props = $props();

	function handleOpenChange(value: boolean) {
		open = value;
		onOpenChange?.(value);
	}
</script>

<!-- the editor on its own, for adding a server from outside the Servers dialog (the model
     selector, the "no server" alert); a fresh editor each time it opens -->
{#snippet editor()}
	{#if open}
		<ServerEditor
			{defaultCode}
			{defaultKind}
			onClose={() => handleOpenChange(false)}
			{onPaired}
			{onSaved}
			{server}
		/>
	{/if}
{/snippet}

{#if deviceStore.isMobile}
	<!-- a bottom sheet on a phone: the keyboard stays clear of the fields, the actions in thumb reach -->
	<Drawer bind:open onOpenChange={handleOpenChange}>
		<DrawerContent class="overflow-hidden">
			<DrawerTitle class="sr-only">{TITLE}</DrawerTitle>

			<div class="min-h-0 flex-1 overflow-y-auto px-4 pt-2 pb-safe-4">
				{@render editor()}
			</div>
		</DrawerContent>
	</Drawer>
{:else}
	<Dialog.Root onOpenChange={handleOpenChange} {open}>
		<Dialog.Content class="max-w-2xl!">
			<Dialog.Title class="sr-only">{TITLE}</Dialog.Title>

			{@render editor()}
		</Dialog.Content>
	</Dialog.Root>
{/if}
