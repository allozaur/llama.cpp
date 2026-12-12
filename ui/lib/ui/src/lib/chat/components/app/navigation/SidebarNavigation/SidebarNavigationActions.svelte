<script lang="ts">
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { KeyboardShortcutInfo } from '#lib/chat/components/app/index.ts';
	import {
		ICON_CLASS_DEFAULT,
		ICON_STRIP_TRANSITION_DELAY_MULTIPLIER,
		ICON_STRIP_TRANSITION_DURATION,
		SIDEBAR_ACTIONS_ITEMS,
		SIDEBAR_ROW_RADIUS_CLASS
	} from '#lib/chat/constants/index.ts';
	import { SidebarAction } from '#lib/chat/enums/index.ts';
	import { deviceStore, uiStore } from '#lib/chat/stores/index.ts';
	import type { DesktopIconStripItem } from '#lib/chat/types/index.ts';
	import { hapticTap } from '#lib/chat/utils/index.ts';
	import { goto } from '#lib/chat/utils/navigation.ts';
	import { page } from '$app/state';
	import type { Component } from 'svelte';
	import { onMount } from 'svelte';
	import { circIn } from 'svelte/easing';
	import { fade } from 'svelte/transition';

	interface Props {
		class: string;
		/** The items to show: the sidebar's own actions unless given. */
		items?: DesktopIconStripItem[];
		onAction?: (action: SidebarAction) => void;
		/** Follows a route item, so a phone can open its page behind the sidebar and then close it. */
		onNavigate?: (go: () => Promise<unknown>) => void;
		/** Lists Search too, where the sidebar has no round search key at its top. */
		showSearch?: boolean;
	}

	let {
		class: className,
		items = SIDEBAR_ACTIONS_ITEMS,
		onAction,
		onNavigate,
		showSearch = false
	}: Props = $props();

	// search is the round key at the top of the sidebar, unless shown here. The models manager stays desktop-only: a
	// phone picks its models in the selector, and reaches a new chat and the settings from the keys
	// pinned at its bottom instead. Models and Settings wait behind their settings
	const PHONE_HIDDEN_ACTIONS: SidebarAction[] = [
		SidebarAction.MANAGE_MODELS,
		SidebarAction.NEW_CHAT,
		SidebarAction.SETTINGS
	];
	const actions = $derived(
		items.filter(
			(item) =>
				(showSearch || item.action !== SidebarAction.SEARCH) &&
				uiStore.isSidebarActionShown(item.action) &&
				!(deviceStore.isMobile && item.action && PHONE_HIDDEN_ACTIONS.includes(item.action))
		)
	);
	let initialized = $state(false);
	let showIcons = $state(false);

	onMount(() => {
		showIcons = true;

		setTimeout(() => {
			initialized = true;
		}, ICON_STRIP_TRANSITION_DELAY_MULTIPLIER * actions.length);
	});

	/** Click handler of one icon strip item: a sidebar action or a route. */
	function itemClickHandler(item: DesktopIconStripItem): (() => void) | undefined {
		const { action, route } = item;

		if (action) {
			return () => onAction?.(action);
		}

		if (route) {
			return () => (onNavigate ? onNavigate(() => goto(route)) : void goto(route));
		}

		return undefined;
	}

	function isItemActive(item: DesktopIconStripItem): boolean {
		if (item.activeRouteId) {
			return page.route.id === item.activeRouteId;
		}

		if (item.activeRoutePrefix) {
			return !!page.route.id?.startsWith(item.activeRoutePrefix);
		}

		if (item.activeUrlIncludes) {
			return page.url?.hash?.includes(item.activeUrlIncludes) ?? false;
		}

		return false;
	}
</script>

{#snippet itemIcon(IconComponent: Component)}
	<IconComponent class="{ICON_CLASS_DEFAULT} max-md:size-5.5" />
{/snippet}

<!-- the rows sit flush one under the other, as the conversations do, so the pointer is always
     over one of them; a phone sizes them for a thumb -->
<div class="{className} flex flex-col">
	{#each actions as item, i (item.tooltip)}
		{@const isActive = isItemActive(item)}
		{@const itemOnClick = itemClickHandler(item)}
		{@const itemTransition = {
			delay: !initialized ? i * ICON_STRIP_TRANSITION_DELAY_MULTIPLIER : 0,
			duration: ICON_STRIP_TRANSITION_DURATION,
			easing: circIn
		}}

		{#if showIcons}
			<div transition:fade={itemTransition}>
				<Button
					class="w-full min-w-9 justify-between px-2 transition-[scale] backdrop-blur-none! hover:bg-foreground/10 hover:shadow-none hover:[&>kbd]:opacity-100 {SIDEBAR_ROW_RADIUS_CLASS} md:h-10 max-md:h-12 max-md:px-3 max-md:text-body {isActive
						? 'selected-row-surface text-accent-foreground'
						: ''}"
					href={item.route}
					onclick={() => {
						// a phone confirms the tap by feel, as a native list does
						if (deviceStore.isMobile) hapticTap();

						itemOnClick?.();
					}}
					size="default"
					variant="ghost"
				>
					<span class="flex min-w-0 items-center gap-2 px-0.5 max-md:gap-3.5">
						{@render itemIcon(item.icon)}

						{#if showIcons}
							<span
								in:fade={itemTransition}
								out:fade={itemTransition}
								class="min-w-0 truncate opacity-(--sidebar-fade)">{item.tooltip}</span
							>
						{/if}
					</span>

					{#if item.keys}
						<KeyboardShortcutInfo keys={item.keys} />
					{/if}
				</Button>
			</div>
		{/if}
	{/each}
</div>
