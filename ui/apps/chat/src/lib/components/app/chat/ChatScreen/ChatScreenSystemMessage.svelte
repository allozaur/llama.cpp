<script lang="ts">
	import { MessageSquareText } from '@lucide/svelte';
	import { CHAT_SIDE_PANEL_ROWS_CLASS } from '#lib/constants/index.ts';
	import { conversationSystemMessage } from '#lib/hooks/use-chat-side-panel-cards.svelte.ts';

	const ICON_CLASS = 'size-icon-md shrink-0 text-muted-foreground';

	let expanded = $state(false);

	const content = $derived(conversationSystemMessage());
</script>

<!-- read only: a session keeps the system message it started with -->
<ul class={CHAT_SIDE_PANEL_ROWS_CLASS}>
	<li>
		<button
			aria-expanded={expanded}
			class="flex w-full cursor-pointer gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-(--action-ghost-hover)"
			onclick={() => (expanded = !expanded)}
			type="button"
		>
			<MessageSquareText class={[ICON_CLASS, 'mt-0.5']} />

			<span
				class={[
					'min-w-0 whitespace-pre-wrap break-words text-muted-foreground',
					!expanded && 'line-clamp-4'
				]}
			>
				{content}
			</span>
		</button>
	</li>
</ul>
