<script lang="ts">
	import { huggingFaceAccountCanSignIn, isHuggingFaceMcpUrl } from '../../hf-account';
	import { mcpStore } from '../../stores/index.svelte';
	import { ModelOrgAvatar } from '@ggml-org/llama-ui/models';
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { Loader2, LogIn, LogOut, ShieldCheck } from '@lucide/svelte';
	import { HUGGING_FACE_ENABLED } from '#lib/constants/app.constants.ts';
	import { huggingFace } from '#lib/stores/huggingface.svelte.ts';
	import type { MCPServerSettingsEntry } from '#lib/types/index.ts';

	interface Props {
		server: MCPServerSettingsEntry;
	}

	let { server }: Props = $props();

	/** The sign-in pops up in its own window, named so a second click reuses it. */
	const POPUP_NAME = 'llama-huggingface-sign-in';
	const POPUP_FEATURES = 'popup,width=520,height=720';

	// the Hub's MCP server is signed in with the Hugging Face account, once that account is set up
	let applies = $derived(HUGGING_FACE_ENABLED && isHuggingFaceMcpUrl(server.url));
	let account = $derived(huggingFace.user);
	// the token's scopes are not reactive: read them again each time a sign-in ends
	let canAct = $derived.by(() => {
		void huggingFace.isSigningInWithHf;

		return applies && huggingFaceAccountCanSignIn();
	});
	let isSigningIn = $derived(huggingFace.isSigningInWithHf);
	let isSignedInNeedsAccess = $derived(applies && account !== null && !canAct && !isSigningIn);
	let signingOut = $state(false);

	// a sign-in started here reconnects the server, so it picks up the account's token
	let reconnectWhenSignedIn = $state(false);

	$effect(() => {
		if (reconnectWhenSignedIn && canAct && !isSigningIn) {
			reconnectWhenSignedIn = false;
			void reconnect();
		}
	});

	function signIn() {
		// the popup opens in the click itself: a browser blocks one opened after an await
		const popup = window.open('', POPUP_NAME, POPUP_FEATURES);

		reconnectWhenSignedIn = true;
		void huggingFace.signInWithHuggingFace(popup);
	}

	function cancelSignIn() {
		reconnectWhenSignedIn = false;
		huggingFace.cancelSignInWithHf();
	}

	async function signOut() {
		signingOut = true;

		try {
			huggingFace.signOut();
			await reconnect();
		} finally {
			signingOut = false;
		}
	}

	/** Connects again, with the account's token if there is one, without it otherwise. */
	async function reconnect() {
		await mcpStore.disconnectServer(server.id);
		mcpStore.clearHealthCheck(server.id);
		await mcpStore.runHealthCheck(server, true);
	}
</script>

{#if applies}
	<div class="rounded-xl bg-muted/50 px-3 py-2.5">
		{#if isSigningIn}
			<div class="flex items-center justify-between gap-3">
				<p class="flex items-center gap-2 text-caption text-muted-foreground">
					<Loader2 class="size-icon-md shrink-0 animate-spin" />

					Finish signing in to Hugging Face in the window that opened.
				</p>

				<Button onclick={cancelSignIn} size="sm" variant="ghost">Cancel</Button>
			</div>
		{:else if canAct}
			<div class="flex items-center justify-between gap-3">
				<div class="flex min-w-0 items-center gap-2 text-body-sm">
					{#if account}
						<ModelOrgAvatar org={account.name} size="size-6" />
					{:else}
						<ShieldCheck class="size-icon-md shrink-0" />
					{/if}

					<span class="min-w-0 truncate text-muted-foreground">
						Signed in as <span class="font-medium text-foreground"
							>{account?.name ?? 'Hugging Face'}</span
						>. This server uses your account.
					</span>
				</div>

				<Button disabled={signingOut} onclick={signOut} size="sm" variant="ghost">
					<LogOut class="size-icon-md" />

					Sign out
				</Button>
			</div>
		{:else}
			<div class="flex flex-wrap items-center justify-between gap-3">
				<p class="text-caption text-muted-foreground">
					{isSignedInNeedsAccess
						? 'Sign in again to let this server use your Hugging Face account.'
						: 'Sign in with Hugging Face to use your account with this server.'}
				</p>

				<Button onclick={signIn} size="sm">
					<LogIn class="size-icon-md" />

					{isSignedInNeedsAccess ? 'Sign in again' : 'Sign in with Hugging Face'}
				</Button>
			</div>
		{/if}

		{#if huggingFace.oauthError && !isSigningIn}
			<p class="mt-2 text-caption text-destructive">{huggingFace.oauthError}</p>
		{/if}
	</div>
{/if}
