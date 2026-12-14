<script lang="ts">
	import { DIVIDER_CLASS } from '@ggml-org/llama-ui/constants';
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import * as Dialog from '@ggml-org/llama-ui/ui/dialog';
	import ChatMessages from '#lib/chat/components/app/chat/ChatMessages/ChatMessages.svelte';

	interface Props {
		open: boolean;
		messages?: DatabaseMessage[];
		onConfirm: () => void;
		onCancel: () => void;
	}

	let { messages = [], onCancel, onConfirm, open = $bindable() }: Props = $props();

	function handleOpenChange(newOpen: boolean) {
		if (!newOpen) {
			onCancel();
		}
	}
</script>

<Dialog.Root onOpenChange={handleOpenChange} {open}>
	<Dialog.Content class="sm:max-w-3xl" variant="panel">
		<Dialog.Header variant="bar">
			<Dialog.Title>Import conversation?</Dialog.Title>
		</Dialog.Header>

		<Dialog.Body>
			<div
				class="max-h-[60vh] overflow-y-auto rounded-md border border-border/30 bg-muted/50 p-4 matte-well dark:border-border/20 dark:bg-muted/80"
			>
				<ChatMessages {messages} />
			</div>
		</Dialog.Body>

		<Dialog.Footer class="border-t {DIVIDER_CLASS} px-4 py-3">
			<Button onclick={onCancel} variant="outline">Cancel</Button>

			<Button onclick={onConfirm}>Import</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
