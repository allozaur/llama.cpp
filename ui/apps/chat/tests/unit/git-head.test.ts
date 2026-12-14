import {
	parentPath,
	parseGitDirPointer,
	parseGitHead
} from '@ggml-org/llama-ui/chat/utils/git-head.ts';
import { describe, expect, it } from 'vitest';

describe('parseGitHead', () => {
	it('names the branch HEAD follows', () => {
		expect(parseGitHead('ref: refs/heads/feat/side-panel\n')).toEqual({
			isDetached: false,
			label: 'feat/side-panel'
		});
	});

	it('shortens the commit of a detached HEAD', () => {
		expect(parseGitHead('c2f2f673f0a1b2c3d4e5f60718293a4b5c6d7e8f\n')).toEqual({
			isDetached: true,
			label: 'c2f2f67'
		});
	});

	it('gives up on anything else', () => {
		expect(parseGitHead('')).toBeNull();
		expect(parseGitHead('ref: refs/heads/')).toBeNull();
		expect(parseGitHead('gitdir: /repo/.git/worktrees/a')).toBeNull();
	});
});

describe('parseGitDirPointer', () => {
	it('takes an absolute git directory as it is', () => {
		expect(parseGitDirPointer('gitdir: /repo/.git/worktrees/a\n', '/repo/trees/a')).toBe(
			'/repo/.git/worktrees/a'
		);
	});

	it('takes a relative one from the worktree', () => {
		expect(parseGitDirPointer('gitdir: ../.git/modules/sub', '/repo/sub/')).toBe(
			'/repo/sub/../.git/modules/sub'
		);
	});

	it('gives up on a file that is no pointer', () => {
		expect(parseGitDirPointer('ref: refs/heads/main', '/repo')).toBeNull();
		expect(parseGitDirPointer('gitdir: ', '/repo')).toBeNull();
	});
});

describe('parentPath', () => {
	it('walks up to the root and stops there', () => {
		expect(parentPath('/Users/dev/project/')).toBe('/Users/dev');
		expect(parentPath('/Users')).toBe('');
		expect(parentPath('project')).toBe('');
	});
});
