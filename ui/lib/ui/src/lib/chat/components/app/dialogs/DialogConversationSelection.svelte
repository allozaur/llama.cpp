<script lang="ts">
	import * as Dialog from '@ggml-org/llama-ui/ui/dialog';
	import { ConversationSelection } from '#lib/chat/components/app/index.ts';

	interface Props {
		conversations: DatabaseSession[];
		messageCountMap?: Map<string, number>;
		mode: 'export' | 'import';
		onCancel: () => void;
		onConfirm: (selectedConversations: DatabaseSession[]) => void;
		open?: boolean;
	}

	let {
		conversations,
		messageCountMap = new Map(),
		mode,
		onCancel,
		onConfirm,
		open = $bindable(false)
	}: Props = $props();

	let conversationSelectionRef: ConversationSelection | undefined = $state();

	let previousOpen = $state(false);

	$effect(() => {
		if (open && !previousOpen && conversationSelectionRef) {
			conversationSelectionRef.reset();
		} else if (!open && previousOpen) {
			onCancel();
		}

		previousOpen = open;
	});
</script>

<Dialog.Root bind:open>
	<Dialog.Portal>
		<Dialog.Overlay class="z-1000000" />

		<Dialog.Content class="z-1000001 max-w-2xl" variant="panel">
			<Dialog.Header variant="bar">
				<Dialog.Title>
					Select Conversations to {mode === 'export' ? 'Export' : 'Import'}
				</Dialog.Title>
			</Dialog.Header>

			<Dialog.Body class="space-y-4">
				<Dialog.Description>
					{#if mode === 'export'}
						Choose which conversations you want to export. Selected conversations will be downloaded
						as a JSON file.
					{:else}
						Choose which conversations you want to import. Selected conversations will be merged
						with your existing conversations.
					{/if}
				</Dialog.Description>

				<ConversationSelection
					bind:this={conversationSelectionRef}
					{conversations}
					isOpen={open}
					{messageCountMap}
					{mode}
					{onCancel}
					{onConfirm}
				/>
			</Dialog.Body>
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
