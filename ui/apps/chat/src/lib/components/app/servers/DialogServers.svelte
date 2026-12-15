<script lang="ts">
	import ServersManager from './ServersManager.svelte';
	import * as Dialog from '@ggml-org/llama-ui/ui/dialog';
	import { deviceStore } from '#lib/stores/index.ts';

	interface Props {
		open?: boolean;
		onOpenChange?: (open: boolean) => void;
	}

	let { onOpenChange, open = $bindable(false) }: Props = $props();

	const TITLE = 'Servers';

	function handleOpenChange(value: boolean) {
		open = value;
		onOpenChange?.(value);
	}
</script>

<!-- the servers the models come from, as the MCP servers dialog lists its own -->
<Dialog.Root onOpenChange={handleOpenChange} {open}>
	<Dialog.Content
		class="md:h-[calc(100vh-4rem)]! md:max-h-240! md:w-[calc(100vw-4rem)]! md:max-w-176! backdrop-filter-none!"
		onOpenAutoFocus={(event) => deviceStore.isMobile && event.preventDefault()}
		variant="panel"
	>
		<!-- the dialog's frosting on a layer of its own, so the form's sticky Back button can blur
		     too (WebKit draws no backdrop blur inside an element that has one) -->
		<div
			aria-hidden="true"
			class="pointer-events-none absolute inset-0 -z-10 rounded-[inherit] backdrop-blur-(--blur-surface) backdrop-saturate-150"
		></div>

		<Dialog.Header variant="bar">
			<Dialog.Title>{TITLE}</Dialog.Title>
		</Dialog.Header>

		<Dialog.Body>
			<ServersManager />
		</Dialog.Body>
	</Dialog.Content>
</Dialog.Root>
