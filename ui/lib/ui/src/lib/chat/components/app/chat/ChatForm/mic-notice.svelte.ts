/**
 * Whether the note about an unavailable microphone was dismissed. It lives outside the form, so it
 * stays dismissed across chats and comes back only with a reload of the page.
 */
export const micNotice = $state({ dismissed: false });
