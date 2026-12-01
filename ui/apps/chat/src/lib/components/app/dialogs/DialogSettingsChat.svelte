<script lang="ts">
	import * as Dialog from '@ggml-org/llama-ui/ui/dialog';
	import { X } from '@lucide/svelte';
	import { SettingsChat } from '#lib/components/app/settings/index.ts';
	import { PANEL_CLOSE_MOBILE_CLASS } from '#lib/constants/index.ts';
	import { deviceStore } from '#lib/stores/index.ts';

	interface Props {
		open?: boolean;
		onOpenChange?: (open: boolean) => void;
		initialSection?: string;
	}

	let { onOpenChange, open = $bindable(false) }: Props = $props();

	function handleOpenChange(value: boolean) {
		open = value;
		onOpenChange?.(value);
	}
</script>

<Dialog.Root onOpenChange={handleOpenChange} {open}>
	<Dialog.Content
		class="md:h-[calc(100vh-4rem)]! md:max-h-240! md:w-[calc(100vw-4rem)]! md:max-w-4xl! flex flex-col gap-0 overflow-y-auto p-0"
		onOpenAutoFocus={(event) => deviceStore.isMobile && event.preventDefault()}
	>
		<!-- the whole dialog scrolls and is cut off at its own edge. Its first section's heading
		     stands where a title would and scrolls away with the rest; only the close key stays -->
		<Dialog.Title class="sr-only">Settings</Dialog.Title>

		<div class="sticky top-0 z-10 h-0">
			<Dialog.Close
				class="absolute top-2 right-2 rounded-md p-2 hover:bg-muted md:top-3.5 md:right-3.5 opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:outline-hidden max-md:top-1 max-md:right-1 {PANEL_CLOSE_MOBILE_CLASS}"
			>
				<X class="size-4" />

				<span class="sr-only">Close</span>
			</Dialog.Close>
		</div>

		<div class="md:p-4">
			<SettingsChat onClose={() => (open = false)} />
		</div>
	</Dialog.Content>
</Dialog.Root>
