<script lang="ts">
	import { MCP_SKILL_DYNAMIC_RESOURCES } from '../../skills/constants';
	import { MCP_SKILL_ICON } from '../../skills/icon';
	import { mcpStore } from '../../stores/index.svelte';
	import McpSkillReadButton from '../skills/McpSkillReadButton.svelte';
	import McpServerDetailsSection from './McpServerDetailsSection.svelte';
	import { MCP_SERVER_CARD_TEXT as TEXT } from '#lib/chat/extensions/mcp/constants/index.ts';
	import { untrack } from 'svelte';

	interface Props {
		/** The app's id of a connected server that publishes skills. */
		serverId: string;
	}

	let { serverId }: Props = $props();

	let listing = $derived(mcpStore.skills.listingOf(serverId));
	let skills = $derived(listing?.skills ?? []);

	// showing the server's skills is the first need for its listing
	$effect(() => {
		const id = serverId;

		// the listing reports its own failure
		untrack(() => void mcpStore.skills.list(id).catch(() => {}));
	});
</script>

<McpServerDetailsSection
	hint={TEXT.SKILLS_HINT}
	icon={MCP_SKILL_ICON}
	title={skills.length ? `${TEXT.SKILLS} · ${skills.length}` : TEXT.SKILLS}
>
	{#if listing?.error}
		<p class="px-4 pb-3 text-caption text-muted-foreground">{TEXT.SKILLS_FAILED(listing.error)}</p>
	{:else if skills.length > 0}
		<!-- a long list scrolls inside its section, not the page -->
		<ul
			class="flex max-h-80 flex-col divide-y divide-border/50 overflow-y-auto px-4 pb-1 dark:divide-border/35"
		>
			{#each skills as skill (skill.uri)}
				<li class="flex items-start gap-3 py-2.5">
					<span class="flex min-w-0 flex-1 flex-col gap-0.5">
						<span class="font-mono text-caption">{skill.frontmatter.name}</span>

						<span class="line-clamp-3 text-caption text-muted-foreground">
							{skill.frontmatter.description}
						</span>
					</span>

					{#if skill.resources === MCP_SKILL_DYNAMIC_RESOURCES}
						<!-- no digests to verify its files against: the app does not load it -->
						<span class="shrink-0 text-caption text-muted-foreground"
							>{TEXT.SKILL_UNVERIFIABLE}</span
						>
					{:else}
						<McpSkillReadButton {serverId} {skill} />
					{/if}
				</li>
			{/each}
		</ul>
	{:else if listing?.isLoading}
		<p class="px-4 pb-3 text-caption text-muted-foreground">{TEXT.SKILLS_LISTING}</p>
	{/if}
</McpServerDetailsSection>
