<script lang="ts">
	import type { HfShareScope, HfTraceFile } from '@ggml-org/llama-huggingface';
	import { HfLogo, HfShareDialog } from '@ggml-org/llama-huggingface/svelte';
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { Loader2 } from '@lucide/svelte';
	import { ChatMessages } from '#lib/components/app/chat/index.ts';
	import { CONVERSATION_SHARE_TEXT as TEXT, HUGGING_FACE_ENABLED } from '#lib/constants/index.ts';
	import { ConversationShareScope } from '#lib/enums/index.ts';
	import { ConversationTransferService } from '#lib/services/conversation-transfer.service.ts';
	import { environmentSessions } from '#lib/stores/environment-sessions.svelte.ts';
	import {
		conversationsStore,
		huggingFace,
		signOutOfHuggingFace,
		uiStore
	} from '#lib/stores/index.ts';
	import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
	import type { ExportedConversation } from '#lib/types/index.ts';
	import { sessionShareTrace } from '#lib/utils/conversation-trace.ts';
	import { buildConversationTrace, buildTracePreview, copyToClipboard } from '#lib/utils/index.ts';
	import { untrack } from 'svelte';
	import { toast } from 'svelte-sonner';

	// what a conversation is, for the share dialog: its branches as scopes, and its trace

	let options = $derived(uiStore.conversationShare);
	let snapshot = $state.raw<ExportedConversation>();
	let session = $state(false);
	$effect.pre(() => {
		const request = options;

		return untrack(() => {
			snapshot = undefined;
			const source =
				request &&
				(environmentSessions.find(request.conversationId) ??
					serverSessions.conversations.find((row) => row.id === request.conversationId));

			session = !!source;

			if (!request) return;

			let cancelled = false;

			const load = source
				? serverSessions.exported(source, environmentSessions.client(source.id), true)
				: conversationsStore
						.getConversationsForExport([request.conversationId])
						.then(([data]) => data);

			void load
				.then((data) => {
					if (cancelled) return;

					if (!data) throw new Error(TEXT.CONVERSATION_NOT_FOUND);

					snapshot = data;
				})
				.catch((error) => {
					if (cancelled) return;

					uiStore.conversationShare = null;
					toast.error(String(error));
				});

			return () => {
				cancelled = true;
			};
		});
	});

	function traceFor(leaf: string, includeAttachments = false) {
		if (!snapshot) return undefined;

		return session
			? sessionShareTrace(snapshot, leaf)
			: buildConversationTrace(snapshot, { includeAttachments, upToMessageId: leaf });
	}

	function scopeOf(id: ConversationShareScope, label: string, leafId: string): HfShareScope {
		const path = traceFor(leafId, true)?.messages ?? [];

		return {
			// nothing to count while the messages load
			detail: path.length ? TEXT.messageCount(path.length) : undefined,
			hasAttachments: path.some((message) => !!message.extra?.length),
			id,
			isEmpty: !path.length,
			label
		};
	}

	let scopes = $derived([
		...(options?.messageId
			? [scopeOf(ConversationShareScope.UP_TO_MESSAGE, TEXT.SCOPE_UP_TO_MESSAGE, options.messageId)]
			: []),
		scopeOf(ConversationShareScope.ALL, TEXT.SCOPE_ALL, snapshot?.conv.currNode ?? '')
	]);

	/** The last message of a scope's branch: the picked one, or where the conversation is. */
	function leafOf(scope: string): string {
		return scope === ConversationShareScope.UP_TO_MESSAGE && options?.messageId
			? options.messageId
			: (snapshot?.conv.currNode ?? '');
	}

	async function buildTrace(scope: string, includeAttachments: boolean): Promise<HfTraceFile> {
		const trace = traceFor(leafOf(scope), includeAttachments);

		if (!trace?.messages.length) throw new Error(TEXT.CONVERSATION_NOT_FOUND);

		return {
			commitMessage: TEXT.commitMessage(trace.conv.name),
			content: ConversationTransferService.serializeSessionToJsonl(trace),
			path: ConversationTransferService.generateConversationFilename(trace.conv, trace.messages),
			preview: buildTracePreview(trace)
		};
	}
</script>

<!-- the shared messages as the chat shows them, as the drop-import preview does -->
{#snippet sharedMessages(scope: string)}
	{@const rows = traceFor(leafOf(scope), true)?.messages ?? []}
	{#if session}
		{#each rows as row (row.id)}
			<p class="mb-3 whitespace-pre-wrap break-words">
				<strong>{row.role === 'user' ? 'You' : 'Assistant'}</strong><br />{row.content}
			</p>
		{/each}
	{:else}
		<ChatMessages messages={rows} />
	{/if}
{/snippet}

{#snippet previewScope(scope: string)}
	<details class="text-body-sm">
		<summary class="cursor-pointer">Review shared text</summary>

		<p class="my-2 text-muted-foreground">
			Only the title and conversation text are shared. Check for sensitive information before
			uploading.
		</p>

		<div class="max-h-40 overflow-auto">{@render sharedMessages(scope)}</div>
	</details>
{/snippet}

{#snippet signIn()}
	<div class="flex flex-col gap-4">
		<p class="text-body-sm text-muted-foreground">{TEXT.SIGN_IN_HINT}</p>

		<Button
			disabled={huggingFace.isSigningInWithHf}
			onclick={() => huggingFace.signInWithHuggingFacePopup()}
		>
			{#if huggingFace.isSigningInWithHf}
				<Loader2 class="animate-spin" />
			{:else}
				<HfLogo />
			{/if}

			{TEXT.SIGN_IN}
		</Button>

		{#if huggingFace.isSigningInWithHf}
			<p class="text-caption text-muted-foreground">
				{TEXT.SIGN_IN_PENDING}
				<button class="underline" onclick={() => huggingFace.cancelSignInWithHf()} type="button">
					{TEXT.SIGN_IN_CANCEL}
				</button>
			</p>
		{:else if huggingFace.oauthError}
			<p class="text-caption text-destructive">{huggingFace.oauthError}</p>
		{/if}
	</div>
{/snippet}

{#if HUGGING_FACE_ENABLED}
	<HfShareDialog
		bind:open={() => options !== null, (open) => !open && (uiStore.conversationShare = null)}
		account={huggingFace}
		{buildTrace}
		onCopyLink={(url) => void copyToClipboard(url, TEXT.LINK_COPIED)}
		onShared={() => toast.success(TEXT.SHARED)}
		onSignOut={() => void signOutOfHuggingFace()}
		previewScope={session ? previewScope : undefined}
		{scopes}
		{sharedMessages}
		{signIn}
		subject={snapshot ? TEXT.subject(snapshot.conv.name) : TEXT.SUBJECT_FALLBACK}
	/>
{/if}
