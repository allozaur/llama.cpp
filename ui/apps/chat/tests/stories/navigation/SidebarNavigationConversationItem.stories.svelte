<script lang="ts" module>
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import SidebarNavigationConversationItem from '#lib/components/app/navigation/SidebarNavigation/SidebarNavigationConversationItem.svelte';

	const { Story } = defineMeta({
		component: SidebarNavigationConversationItem,
		parameters: {
			layout: 'centered'
		},
		title: 'Llama Chat/Navigation/SidebarNavigationConversationItem'
	});
</script>

<script lang="ts">
	import { chatStore } from '#lib/stores/index.ts';

	const LAST_MODIFIED = Date.now() - 1000 * 60 * 42; // 42 minutes ago

	/** A session with everything the row has to say about itself. */
	function session(overrides: Partial<DatabaseSession> = {}): DatabaseSession {
		return {
			currNode: 'msg-2',
			cwd: '/Users/alex/projects/llama.cpp',
			id: 'conv-1',
			lastModified: LAST_MODIFIED,
			summary: 'Renaming the conversations store to sessions and moving the sidebar',
			title: 'Session metadata',
			...overrides
		};
	}
</script>

<Story args={{ conversation: session({ cwd: undefined, summary: undefined }) }} name="TitleOnly" />

<Story args={{ conversation: session() }} name="SummaryAndWorkingDirectory" />

<Story args={{ conversation: session({ cwd: undefined }) }} name="SummaryOnly" />

<Story args={{ conversation: session({ unread: true }) }} name="Unread" />

<Story args={{ conversation: session(), isActive: true }} name="Active" />

<!-- the mark a run leaves behind: the reply finished while this row was off screen -->
<Story
	args={{ conversation: session() }}
	name="Generating"
	play={() => {
		chatStore.setChatLoading('conv-1', true);
	}}
/>
