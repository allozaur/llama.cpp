import { parentPath, parseGitDirPointer, parseGitHead } from '#lib/utils/git-head.ts';
import { describe, expect, it } from 'vitest';

const COMMIT = '0123456789abcdef0123456789abcdef01234567';

describe('parseGitHead', () => {
	it('reads a branch', () => {
		expect(parseGitHead('ref: refs/heads/allozaur/feat/panel\n')).toEqual({
			isDetached: false,
			label: 'allozaur/feat/panel'
		});
	});

	it('reads a detached HEAD as its short commit', () => {
		expect(parseGitHead(`${COMMIT}\n`)).toEqual({ isDetached: true, label: '0123456' });
	});

	it('gives null for anything else', () => {
		expect(parseGitHead('ref: refs/heads/')).toBeNull();
		expect(parseGitHead('ref: refs/tags/v1')).toBeNull();
		expect(parseGitHead('not a head')).toBeNull();
	});
});

describe('parseGitDirPointer', () => {
	it('keeps an absolute pointer', () => {
		expect(parseGitDirPointer('gitdir: /repo/.git/worktrees/wt\n', '/wt')).toBe(
			'/repo/.git/worktrees/wt'
		);
	});

	it('takes a relative pointer from the worktree folder', () => {
		expect(parseGitDirPointer('gitdir: ../repo/.git/worktrees/wt', '/work/wt/')).toBe(
			'/work/wt/../repo/.git/worktrees/wt'
		);
	});

	it('gives null for contents that are no pointer', () => {
		expect(parseGitDirPointer('gitdir: ', '/wt')).toBeNull();
		expect(parseGitDirPointer('[core]', '/wt')).toBeNull();
	});
});

describe('parentPath', () => {
	it('gives the folder a path sits in', () => {
		expect(parentPath('/a/b/c')).toBe('/a/b');
		expect(parentPath('/a/b/')).toBe('/a');
	});

	it('gives empty for the root and a bare name', () => {
		expect(parentPath('/a')).toBe('');
		expect(parentPath('name')).toBe('');
	});
});
