<script lang="ts">
	import {
		CHAT_SIDE_PANEL_EMPTY_TEXT,
		CHAT_SIDE_PANEL_ROWS_CLASS,
		CHAT_SIDE_PANEL_ROWS_END_CLASS,
		CHAT_SIDE_PANEL_TITLES
	} from '#lib/constants/index.ts';
	import type { ChatSidePanel } from '#lib/enums/index.ts';
	import { chatSidePanelStore } from '#lib/stores/index.ts';

	interface Props {
		class?: string;
		panels: ChatSidePanel[];
	}

	let { class: className = '', panels }: Props = $props();
</script>

<section class={['flex flex-col gap-2 p-4', className]}>
	<span class="font-medium">{CHAT_SIDE_PANEL_EMPTY_TEXT.ADD}</span>

	<ul class={[CHAT_SIDE_PANEL_ROWS_CLASS, CHAT_SIDE_PANEL_ROWS_END_CLASS]}>
		{#each panels as panel (panel)}
			<li>
				<button
					class="flex h-8 w-full items-center rounded-md px-2 text-left hover:bg-(--action-ghost-hover)"
					onclick={() => chatSidePanelStore.dock(panel)}
					type="button"
				>
					{CHAT_SIDE_PANEL_TITLES[panel]}
				</button>
			</li>
		{/each}
	</ul>

	<p class="text-caption text-muted-foreground">{CHAT_SIDE_PANEL_EMPTY_TEXT.HINT}</p>
</section>
