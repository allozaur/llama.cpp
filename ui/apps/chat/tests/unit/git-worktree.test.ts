import {
	parseWorktreeList,
	shellQuote,
	worktreeBranch,
	worktreeCreateScript,
	worktreeFolder,
	worktreePath
} from '@ggml-org/llama-ui/chat/utils/git-worktree.ts';
import { describe, expect, it } from 'vitest';

const ID = '8f14e45f-ceea-467f-a0e6-5d0c2a9e7b11';

describe('git worktree helpers', () => {
	it('names the branch by the whole session id', () => {
		expect(worktreeBranch(ID)).toBe(`llama/${ID}`);
	});

	it('puts the worktree in the repository root, whatever slashes the root ends with', () => {
		expect(worktreeFolder('/repo//')).toBe('/repo/.llama/worktrees');
		expect(worktreePath('/repo', ID)).toBe(`/repo/.llama/worktrees/${ID}`);
	});

	it('quotes a path so a shell reads it as one word', () => {
		expect(shellQuote("/a b/it's")).toBe(`'/a b/it'\\''s'`);
	});

	it('lists each worktree git names once, the main checkout first', () => {
		const porcelain = [
			'worktree /repo',
			'HEAD 1111111111111111111111111111111111111111',
			'branch refs/heads/master',
			'',
			`worktree /repo/.llama/worktrees/${ID}`,
			'HEAD 2222222222222222222222222222222222222222',
			`branch refs/heads/llama/${ID}`,
			'',
			'worktree /repo'
		].join('\n');

		expect(parseWorktreeList(porcelain)).toEqual(['/repo', `/repo/.llama/worktrees/${ID}`]);
	});

	it('finds nothing in output that names no worktree', () => {
		expect(parseWorktreeList('')).toEqual([]);
		expect(parseWorktreeList('fatal: not a git repository')).toEqual([]);
	});
});

describe('worktree creation script', () => {
	it('runs as one script that a POSIX shell accepts and that prints the path last', async () => {
		const { execFileSync } = await import('node:child_process');
		const { mkdtempSync, realpathSync } = await import('node:fs');
		const { tmpdir } = await import('node:os');
		const { join } = await import('node:path');
		const repo = realpathSync(mkdtempSync(join(tmpdir(), 'wt repo ')));
		const sh = (script: string) => execFileSync('sh', ['-c', script], { encoding: 'utf8' }).trim();

		sh(
			`cd '${repo}' && git init -q && git -c user.name=t -c user.email=t@t commit -q --allow-empty -m init`
		);

		const path = `${repo}/.llama/worktrees/${ID}`;

		expect(sh(worktreeCreateScript(`${repo}/`, ID))).toBe(path);
		// a second call finds it made, and makes nothing
		expect(sh(worktreeCreateScript(repo, ID))).toBe(path);
		expect(sh(`git -C '${repo}' status --porcelain`)).toBe('');
		expect(sh(`git -C '${path}' branch --show-current`)).toBe(`llama/${ID}`);
	});

	it('fails outside a repository', async () => {
		const { execFileSync } = await import('node:child_process');
		const { mkdtempSync } = await import('node:fs');
		const { tmpdir } = await import('node:os');
		const { join } = await import('node:path');
		const folder = mkdtempSync(join(tmpdir(), 'not-a-repo-'));

		expect(() =>
			execFileSync('sh', ['-c', worktreeCreateScript(folder, ID)], { stdio: 'ignore' })
		).toThrow();
	});
});

describe('the working directory note of a worktree session', () => {
	it('tells the model whose worktree it is and on which branch, and reads back for the UI', async () => {
		const { formatCwdMessage, parseCwdMessage } =
			await import('@ggml-org/llama-ui/chat/utils/path-display.ts');
		const path = `/home/me/repo/.llama/worktrees/${ID}`;
		const message = formatCwdMessage(path, '/home/me', {
			branch: `llama/${ID}`,
			repo: '/home/me/repo'
		});

		expect(message).toContain('This is a git worktree of [file:///home/me/repo](~/repo)');
		expect(message).toContain(`its own branch \`llama/${ID}\``);
		expect(parseCwdMessage(message)).toEqual({
			display: `~/repo/.llama/worktrees/${ID}`,
			path,
			worktreeOf: { branch: `llama/${ID}`, display: '~/repo', path: '/home/me/repo' }
		});
	});

	it('reads a note without a worktree as before', async () => {
		const { formatCwdMessage, parseCwdMessage } =
			await import('@ggml-org/llama-ui/chat/utils/path-display.ts');

		expect(parseCwdMessage(formatCwdMessage('/home/me/repo', '/home/me'))).toEqual({
			display: '~/repo',
			path: '/home/me/repo'
		});
	});
});
