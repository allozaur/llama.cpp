<script lang="ts">
	import { ICON_CLASS_DEFAULT } from '#lib/constants/index.ts';
	import type { SettingsSection, SettingsSectionTitle } from '#lib/types/index.ts';
	import type { Snippet } from 'svelte';

	interface Props {
		/** Rendered above the menu, e.g. the way back out of a nested level. */
		children?: Snippet;
		sections: SettingsSection[];
		isActive: (section: SettingsSection) => boolean;
		onSectionChange?: (section: SettingsSectionTitle) => void;
	}

	let { children, isActive, onSectionChange, sections }: Props = $props();
</script>

<div class="sticky top-12 hidden w-64 flex-col gap-6 self-start md:flex">
	<nav class="space-y-1">
		{@render children?.()}

		{#each sections as section (section.title)}
			<button
				class="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left text-body-sm transition-colors hover:bg-accent {isActive(
					section
				)
					? 'bg-accent text-accent-foreground'
					: 'text-muted-foreground'}"
				onclick={() => onSectionChange?.(section.title)}
			>
				<section.icon class={ICON_CLASS_DEFAULT} />

				<span class="ml-2">{section.title}</span>
			</button>
		{/each}
	</nav>
</div>
