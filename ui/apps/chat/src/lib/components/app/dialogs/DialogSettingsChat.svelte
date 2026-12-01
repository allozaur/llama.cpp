<script lang="ts">
	import * as Dialog from '@ggml-org/llama-ui/ui/dialog';
	import { Settings, X } from '@lucide/svelte';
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
		<!-- the whole dialog scrolls, under its title, and is cut off at its own edge -->
		<Dialog.Header class="sticky top-0 z-10 bg-inherit p-4 md:px-6" showCloseButton={false}>
			<Dialog.Title class="flex items-center gap-2">
				<Settings class="size-icon-lg" />

				<span>Settings</span>
			</Dialog.Title>

			<Dialog.Close
				class="absolute top-4 right-4 rounded-xs opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:outline-hidden max-md:top-1 max-md:right-1 {PANEL_CLOSE_MOBILE_CLASS}"
			>
				<X class="size-4" />

				<span class="sr-only">Close</span>
			</Dialog.Close>
		</Dialog.Header>

		<div class="md:px-4">
			<SettingsChat onClose={() => (open = false)} />
		</div>
	</Dialog.Content>
</Dialog.Root>
