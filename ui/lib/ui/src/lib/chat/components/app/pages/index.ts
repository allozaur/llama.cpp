/**
 *
 * PAGES
 *
 * What a chat app's routes render: each route of ui/apps/chat and ui/apps/code is a file that
 * renders one of these, so the apps share their pages and differ only in what they pass them.
 *
 */

export { default as ChatPage } from './ChatPage.svelte';
export { default as ChatPagesLayout } from './ChatPagesLayout.svelte';
export { default as ErrorPage } from './ErrorPage.svelte';
export { default as LibraryPage } from './LibraryPage.svelte';
export { default as ModelsPage } from './ModelsPage.svelte';
export { default as NewChatPage } from './NewChatPage.svelte';
export { default as SearchPage } from './SearchPage.svelte';
export { default as SettingsPage } from './SettingsPage.svelte';
