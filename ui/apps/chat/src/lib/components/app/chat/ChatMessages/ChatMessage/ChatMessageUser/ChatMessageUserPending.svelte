<!--
	A message waiting for the reply before it to end. Edit takes it back into the chat form, where sending it queues
	it again; cancel takes it back there too, without the focus; send immediately stops the reply.
-->
<script lang="ts">
	import { ArrowUp, Edit, X } from '@lucide/svelte';
	import { ActionIcon, ChatMessageUserBubble } from '#lib/components/app/index.ts';

	interface Props {
		class?: string;
		content: string;
		extras?: DatabaseMessageExtra[];
		onSendImmediately: () => void;
		/** Takes the message out of the queue into the chat form, focused, to be edited. */
		onEdit: () => void;
		/** Takes the message out of the queue, back into the chat form as a draft. */
		onCancel: () => void;
	}

	let {
		class: className = '',
		content,
		extras = [],
		onCancel,
		onEdit,
		onSendImmediately
	}: Props = $props();
</script>

<div
	aria-label="Pending user message"
	class="group flex flex-col items-end gap-3 transition-opacity hover:opacity-80 md:gap-2 {className}"
	role="group"
>
	<ChatMessageUserBubble
		attachments={extras}
		cardBgClass="dark:bg-primary/8"
		{content}
		maxHeightStyle="overflow-wrap: anywhere; word-break: break-word;"
		textColorClass="text-muted-foreground"
	/>

	<div class="max-w-4/5">
		<div class="relative flex h-6 items-center justify-between">
			<div class="right-0 flex items-center gap-2 opacity-100 transition-opacity">
				<div
					class="pointer-events-auto inset-0 flex items-center gap-1 opacity-0 transition-all duration-150 group-hover:opacity-100"
				>
					<ActionIcon icon={Edit} onclick={onEdit} tooltip="Edit" />

					<ActionIcon icon={X} onclick={onCancel} tooltip="Cancel" />

					<ActionIcon icon={ArrowUp} onclick={onSendImmediately} tooltip="Send immediately" />
				</div>
			</div>
		</div>
	</div>
</div>
