<script lang="ts">
	import { ChevronRight, Loader2, Square } from '@lucide/svelte';
	import { RouterService } from '#lib/services/router.service.ts';
	import { chatStore } from '#lib/stores/index.ts';
	import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
	import { goto } from '#lib/utils/navigation.ts';

	let { child, task }: { child: DatabaseConversation; task?: string } = $props();

	const running = $derived(chatStore.getAllLoadingChats().includes(child.id));
	const model = $derived(serverSessions.modelOf(child.id));
</script>

<div class="group/preview relative my-6 w-full max-w-[28rem]">
	<button
		class="flex w-full cursor-pointer items-center gap-3 rounded-xl bg-muted/60 p-3 text-left transition-colors group-hover/preview:bg-muted"
		onclick={() => void goto(RouterService.chat(child.id))}
		type="button"
	>
		<span class="min-w-0 flex-1">
			<span class={['flex items-center gap-3', running && 'pl-6']}>
				<span class="min-w-0 flex-1 truncate text-body-sm leading-5 font-medium">{child.name}</span>

				{#if model}
					<span class="max-w-[40%] truncate text-caption text-muted-foreground" title={model}
						>{model}</span
					>
				{/if}
			</span>

			<span class="mt-1 block truncate text-caption text-muted-foreground"
				>{#if child.needsInput}<span class="text-amber-700 dark:text-amber-400"
						>Needs your input</span
					>{:else}{child.summary ||
						task ||
						(running ? 'Working...' : 'Open sub-session')}{/if}</span
			>
		</span>

		<ChevronRight class="size-4 shrink-0 text-muted-foreground" />
	</button>

	{#if running}
		<button
			aria-label="Stop generation"
			class="absolute top-1.5 left-1 flex size-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground"
			onclick={() => void chatStore.stopGenerationForChat(child.id)}
			title="Stop generation"
			type="button"
		>
			<Loader2
				class="size-3.5 animate-spin group-hover/preview:hidden group-focus-within/preview:hidden"
			/>

			<Square
				class="hidden size-3 fill-current text-destructive group-hover/preview:block group-focus-within/preview:block"
			/>
		</button>
	{/if}
</div>
