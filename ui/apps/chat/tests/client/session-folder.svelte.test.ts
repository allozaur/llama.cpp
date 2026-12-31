import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
import { afterEach, expect, it } from 'vitest';
const parent = {
	currNode: null,
	cwd: '/git/project',
	id: 'parent',
	lastModified: 1,
	name: 'Parent',
	server: true,
	worktree: '/git/project/.llama/worktrees/parent'
};
const child = {
	...parent,
	cwd: parent.worktree,
	id: 'child',
	parentSessionId: parent.id,
	worktree: undefined
};

afterEach(() => {
	serverSessions.conversations = [];
});
it('shows the picked folder for shared checkouts without changing tool paths', () => {
	serverSessions.conversations = [parent, child];
	expect(serverSessions.projectFolder(child)).toBe(parent.cwd);
	expect(
		serverSessions.projectFolder({ ...child, id: 'grandchild', parentSessionId: child.id })
	).toBe(parent.cwd);
	expect(child.cwd).toBe(parent.worktree);
});
it('preserves independent folders and respects environment boundaries', () => {
	serverSessions.conversations = [parent];
	expect(serverSessions.projectFolder({ ...child, cwd: '/git/docs' })).toBe('/git/docs');
	expect(serverSessions.projectFolder({ ...child, environment: 'remote' })).toBe(child.cwd);
	expect(serverSessions.projectFolder(parent)).toBe(parent.cwd);
});
