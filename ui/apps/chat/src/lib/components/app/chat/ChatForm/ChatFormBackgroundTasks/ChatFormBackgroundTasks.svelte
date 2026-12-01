<script lang="ts">
	// The chip under the chat form that counts the commands llama-server keeps running for this
	// conversation (dev servers, watchers, builds), and the dialog it opens to read and stop them.
	import ChatFormBackgroundTasksList from './ChatFormBackgroundTasksList.svelte';
	import { Button, buttonVariants } from '@ggml-org/llama-ui/ui/button';
	import * as Dialog from '@ggml-org/llama-ui/ui/dialog';
	import { SquareTerminal, X } from '@lucide/svelte';
	import ChatScreenSidePanelGrip from '#lib/components/app/chat/ChatScreen/ChatScreenSidePanelGrip.svelte';
	import {
		BACKGROUND_TASKS_DIALOG_DESCRIPTION,
		BACKGROUND_TASKS_DIALOG_TITLE,
		BACKGROUND_TASKS_RUNNING_LABEL,
		BACKGROUND_TASKS_STOP_ALL_LABEL,
		CHAT_FORM_CONTROL_TEXT_CLASS
	} from '#lib/constants/index.ts';
	import { ChatSidePanel } from '#lib/enums/index.ts';
	import {
		backgroundTasksStore as store,
		chatSidePanelStore,
		conversationsStore
	} from '#lib/stores/index.ts';

	// a hidden tab lets go of its event stream: a browser only opens a few connections to one
	// server, across all of its tabs
	let hidden = $state(globalThis.document?.hidden ?? false);

	// derived, so the stream is opened again only when one of the two really changes
	const conversationId = $derived(conversationsStore.activeConversation?.id ?? '');
	const follow = $derived(store.available && !hidden);

	$effect(() => store.watch(conversationId, follow));

	const count = $derived(store.tasks.length);

	// docked, the list is on screen beside the chat: the chip has nothing left to open
	const isDocked = $derived(chatSidePanelStore.isDocked(ChatSidePanel.BACKGROUND_TASKS));

	// how far the grip has carried the dialog from the middle of the window
	let carried = $state({ x: 0, y: 0 });
	const isCarried = $derived(chatSidePanelStore.drag?.panel === ChatSidePanel.BACKGROUND_TASKS);

	// a dialog dropped at the side closes where it was let go; the next one opens in the middle
	$effect.pre(() => {
		if (store.dialogOpen) carried = { x: 0, y: 0 };
	});
</script>

<svelte:document onvisibilitychange={() => (hidden = document.hidden)} />

{#if store.available && count > 0 && !isDocked}
	<!-- one of the controls under the chat form, dressed as the working directory beside it -->
	<div class="grid">
		<button
			class={[
				buttonVariants({ class: CHAT_FORM_CONTROL_TEXT_CLASS, size: 'xs', variant: 'ghost' }),
				'min-w-0 text-muted-foreground'
			]}
			data-background-tasks-chip
			onclick={() => (store.dialogOpen = true)}
			type="button"
		>
			<SquareTerminal class="size-icon-sm" />

			<span class="truncate">{BACKGROUND_TASKS_RUNNING_LABEL(count)}</span>
		</button>
	</div>
{/if}

<Dialog.Root bind:open={store.dialogOpen}>
	<!-- the grip carries the dialog off by the translate that centres it; let go short of the side,
	     it glides back. The dim lifts while it is carried, so the place it would land shows -->
	<Dialog.Content
		class={[
			'flex max-h-[calc(100vh-4rem)] flex-col gap-0 p-0 md:w-[calc(100vw-4rem)]! md:max-w-3xl!',
			!isCarried && 'transition-[translate]'
		]}
		overlayClass={isCarried ? 'opacity-0 transition-opacity' : 'transition-opacity'}
		style="translate: calc(-50% + {carried.x}px) calc(-50% + {carried.y}px)"
	>
		<Dialog.Header
			class="flex-row items-center gap-2 border-b border-border/40 p-4"
			showCloseButton={false}
		>
			<Dialog.Title class="text-body-sm font-semibold">{BACKGROUND_TASKS_DIALOG_TITLE}</Dialog.Title
			>

			{#if count > 1}
				<Button onclick={() => void store.stopAll()} size="xs" variant="secondary">
					{BACKGROUND_TASKS_STOP_ALL_LABEL}
				</Button>
			{/if}

			{#if chatSidePanelStore.canDock}
				<ChatScreenSidePanelGrip
					bind:offset={carried}
					class="ml-auto"
					onDock={() => (store.dialogOpen = false)}
					panel={ChatSidePanel.BACKGROUND_TASKS}
				/>
			{/if}

			<Dialog.Close
				aria-label="Close"
				class="{chatSidePanelStore.canDock
					? ''
					: 'ml-auto'} inline-flex cursor-pointer items-center justify-center rounded-md p-1.5 text-muted-foreground/70 transition-colors hover:bg-muted-foreground/10 hover:text-foreground"
				type="button"
			>
				<X class="size-icon-md" />
			</Dialog.Close>
		</Dialog.Header>

		<Dialog.Description class="sr-only">{BACKGROUND_TASKS_DIALOG_DESCRIPTION}</Dialog.Description>

		<ChatFormBackgroundTasksList class="overflow-y-auto p-4" />
	</Dialog.Content>
</Dialog.Root>
