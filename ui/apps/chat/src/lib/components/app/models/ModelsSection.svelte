<script lang="ts">
	import { ChevronLeft, CircleAlert, Loader2 } from '@lucide/svelte';
	import { CollapsibleSection } from '#lib/components/app/index.ts';
	import { ServerIcon } from '#lib/components/app/servers/index.ts';
	import { modelsStore } from '#lib/stores/index.ts';
	import { getServer } from '#lib/utils/api-base.ts';
	import type { Snippet } from 'svelte';

	interface Props {
		children: Snippet;
		/** Folds under its header; off, the header is a plain heading over the content. */
		collapsible?: boolean;
		/** Renders the server's logo in the header. */
		serverId?: string;
		/** Extra classes for the chevron, to line it up with a row's own control. */
		chevronClass?: string;
		/** Number shown next to the label, omitted when undefined. */
		count?: number;
		error?: boolean;
		/** Overrides the server logo, used for sections without a server. */
		icon?: Snippet;
		label: string;
		loading?: boolean;
		/** Renders the back control, for a drilled-in server. */
		onBack?: () => void;
		/** Persists the open state under this id, e.g. a section key. */
		persistKey?: string;
		/** Start expanded; the manager collapses its hidden block. */
		defaultOpen?: boolean;
		revealChevronOnHover?: boolean;
		sectionHeaderClass?: string;
		/** Sticky class of the header, so a surface can shade it differently. */
		stickyClass?: string;
		sticky?: boolean;
	}

	let {
		chevronClass = '',
		children,
		collapsible = true,
		count,
		defaultOpen = true,
		error = false,
		icon,
		label,
		loading = false,
		onBack,
		persistKey,
		revealChevronOnHover = false,
		sectionHeaderClass = 'm-0 px-2 py-2 text-body-sm font-semibold text-muted-foreground select-none',
		serverId,
		sticky = false,
		stickyClass = 'sticky z-10 bg-popover'
	}: Props = $props();

	/** The header of a section that does not fold: a heading, with nothing to press. */
	const PLAIN_HEADER_CLASS =
		'm-0 flex items-center gap-1.5 px-2 py-2 text-body-sm font-semibold text-foreground/85 max-md:px-3';

	let triggerClass = $derived(
		`${sectionHeaderClass} flex w-full cursor-pointer items-center gap-1.5 text-left${sticky ? ` ${stickyClass}` : ''}`
	);
	// surfaces without a search block fall back to a 0 sticky height
	let triggerStyle = $derived(sticky ? 'top: var(--dropdown-sticky-height, 0px)' : '');
</script>

{#snippet header()}
	{#if onBack}
		<button
			aria-label="Back to all servers"
			class="-ml-1 inline-flex shrink-0 cursor-pointer items-center rounded-sm p-0.5 text-muted-foreground transition hover:bg-muted/60 hover:text-foreground"
			onclick={(event) => {
				// the back control must not collapse the list it is leaving
				event.stopPropagation();
				onBack?.();
			}}
			type="button"
		>
			<ChevronLeft class="size-icon-sm" />
		</button>
	{/if}

	{#if icon}
		{@render icon()}
	{:else if serverId}
		<ServerIcon class="size-icon-sm" server={getServer(serverId)} />
	{/if}

	<span class="truncate">{label}</span>

	{#if loading}
		<Loader2 class="size-icon-xs shrink-0 animate-spin" />
	{:else if error}
		<CircleAlert class="size-icon-xs shrink-0 text-destructive" />
	{/if}

	{#if count !== undefined}
		<span class="shrink-0 text-caption text-muted-foreground/70">{count}</span>
	{/if}
{/snippet}

{#if collapsible}
	<CollapsibleSection
		{chevronClass}
		defaultOpen={persistKey ? modelsStore.isGroupOpen(persistKey, defaultOpen) : defaultOpen}
		ontoggle={persistKey ? (open: boolean) => modelsStore.setGroupOpen(persistKey, open) : null}
		{revealChevronOnHover}
		{triggerClass}
		{triggerStyle}
	>
		{#snippet trigger()}
			{@render header()}
		{/snippet}

		{@render children()}
	</CollapsibleSection>
{:else}
	<section>
		<h3 class={PLAIN_HEADER_CLASS}>
			{@render header()}
		</h3>

		{@render children()}
	</section>
{/if}
