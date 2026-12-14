<script lang="ts">
	import { PanelLeftClose, PanelLeftOpen } from '@lucide/svelte';
	import { ActionIcon, Logo } from '#lib/chat/components/app/index.ts';
	import { ROUTES } from '#lib/chat/constants/index.ts';
	import { TooltipSide } from '#lib/chat/enums/index.ts';
	import { uiStore } from '#lib/chat/stores/index.ts';
	import { resolve } from '$app/paths';

	interface Props {
		/** On desktop the logo toggles the sidebar; on a phone it leads to the start page. */
		isLogoToggle: boolean;
		/** The collapsed sidebar's hidden strip, which shows the logo with no fill. */
		isStripHidden: boolean;
		/** The pointer came onto the logo, to peek the collapsed sidebar. */
		onLogoEnter: () => void;
		onLogoLeave: () => void;
		/** The logo of an open sidebar that doesn't toggle it, on a phone: goes to the start page. */
		onStart: (event?: MouseEvent) => void;
		onToggle: () => void;
	}

	let { isLogoToggle, isStripHidden, onLogoEnter, onLogoLeave, onStart, onToggle }: Props =
		$props();

	// the logo key: a phone's glass key fill; on desktop the sidebar's own neutral
	// surface, more muted than the hovered row's
	const CORNER_KEY_FILL =
		'matte-key max-md:bg-card! max-md:hover:bg-card! max-md:dark:bg-muted-foreground/15! max-md:dark:hover:bg-muted-foreground/15! md:bg-(--surface-muted)! md:hover:bg-(--surface-muted)!';

	let logoHovered = $state(false);
</script>

<div class="px-2 flex items-center justify-between">
	<div
		class="relative"
		onmouseenter={() => {
			logoHovered = true;
			onLogoEnter();
		}}
		onmouseleave={() => {
			logoHovered = false;
			onLogoLeave();
		}}
		role="button"
		tabindex="0"
	>
		<!-- the chat form's add-button key whenever the sidebar shows, open or peeking;
		     no fill while it is hidden; hover and focus never change the fill -->
		<ActionIcon
			ariaLabel={!uiStore.isSidebarExpanded
				? 'Expand navigation'
				: isLogoToggle
					? 'Collapse navigation'
					: 'Go to start'}
			class="pointer-events-auto size-10 rounded-full! md:size-9 {isStripHidden
				? 'bg-transparent! hover:bg-transparent!'
				: CORNER_KEY_FILL}"
			href={uiStore.isSidebarExpanded && !isLogoToggle ? resolve(ROUTES.START) : undefined}
			icon={isLogoToggle && logoHovered
				? uiStore.isSidebarExpanded
					? PanelLeftClose
					: PanelLeftOpen
				: Logo}
			iconSize="size-4.5 md:size-4"
			onclick={!uiStore.isSidebarExpanded || isLogoToggle ? onToggle : onStart}
			size="lg"
			tooltip={!uiStore.isSidebarExpanded
				? 'Open Sidebar'
				: isLogoToggle
					? 'Close Sidebar'
					: undefined}
			tooltipSide={TooltipSide.RIGHT}
		/>
	</div>
</div>
