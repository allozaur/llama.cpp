<script lang="ts">
	import { ChevronDown } from '@lucide/svelte';
	import { TruncatedText } from '#lib/components/app/index.ts';
	import { SIDEBAR_ROW_INSET_START_CLASS } from '#lib/constants/index.ts';
	import { sidebarDragStore } from '#lib/stores/index.ts';
	import type { Component, Snippet } from 'svelte';

	interface Props {
		class?: string;
		/** Section id the heading drags its section by; a section without one stays where it is. */
		dragId?: string;
		/** Keeps the heading lit, e.g. while its menu is open. */
		highlighted?: boolean;
		icon?: Component;
		label: string;
		onToggle: () => void;
		open: boolean;
		/** Sits at the far end, e.g. a "more actions" menu. */
		trailing?: Snippet;
	}

	let {
		class: className = '',
		dragId,
		highlighted = false,
		icon: Icon,
		label,
		onToggle,
		open,
		trailing
	}: Props = $props();
</script>

<!-- the whole row folds the section, all but its trailing menu; the chevron
     follows the title, not the far end, as it folds what the title names. It
     shows on hover, and stays while the section is folded so a folded
     section still reads as one -->
<!-- dragging the title moves the whole section among the others -->
<!-- quiet until its section is under the pointer or holds the focus (see the drop zone's group) -->
<div
	class={[
		'group/heading flex h-8 min-w-0 shrink-0 items-center gap-0.5 pr-1 text-caption font-semibold transition-colors max-md:h-9 max-md:text-body max-md:font-medium',
		highlighted
			? 'text-foreground'
			: 'text-muted-foreground group-hover/section:text-foreground group-focus-within/section:text-foreground',
		className
	]}
>
	<button
		aria-expanded={open}
		class={[
			'flex h-full min-w-0 flex-1 cursor-pointer items-center gap-1 rounded-md text-left transition-colors hover:text-foreground',
			SIDEBAR_ROW_INSET_START_CLASS
		]}
		onclick={onToggle}
		onpointerdown={(event) => dragId && sidebarDragStore.pressSection(event, dragId)}
		type="button"
	>
		{#if Icon}
			<Icon class="h-3.5 w-3.5 shrink-0" />
		{/if}

		<TruncatedText showTooltip={false} text={label} />

		<ChevronDown
			aria-hidden="true"
			class="h-3.5 w-3.5 shrink-0 transition-[opacity,rotate] duration-200 ease-out group-hover/heading:opacity-100 [button:focus-visible_&]:opacity-100 {open
				? 'opacity-0'
				: '-rotate-90 opacity-100'}"
		/>
	</button>

	{#if trailing}
		<div class="shrink-0">{@render trailing()}</div>
	{/if}
</div>
