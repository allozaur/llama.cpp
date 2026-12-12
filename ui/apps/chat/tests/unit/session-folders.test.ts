import { folderInWorktree, worktreeBranchOf } from '@ggml-org/llama-ui/chat/utils/git-worktree.ts';
import {
	CWD_CLEARED_TEXT,
	foldersOf,
	formatCwdMessage,
	formatFoldersMessage,
	parseCwdMessage,
	parseFoldersMessage,
	sessionFolders,
	usesWorktrees,
	worktreeOfFolder,
	worktreesOf
} from '@ggml-org/llama-ui/chat/utils/index.ts';
import { describe, expect, it } from 'vitest';

const HOME = '/Users/al';
const ID = '8f14e45f-ceea-467f-a0e6-5d0c2a9e7b11';
const REPO = `${HOME}/git/llama.cpp`;
const WORKTREE = `${REPO}/.llama/worktrees/${ID}`;
const BRAND = `${HOME}/git/llama-brand`;
const BRAND_WORKTREE = `${BRAND}/.llama/worktrees/${ID}`;

describe('a session folders', () => {
	it('reads a row from before the list as its one folder, or none', () => {
		expect(foldersOf({ cwd: REPO })).toEqual([REPO]);
		expect(foldersOf({})).toEqual([]);
		expect(foldersOf({ cwd: REPO, folders: [REPO, BRAND] })).toEqual([REPO, BRAND]);
	});

	it("finds each folder's worktree, the first one's from before the map too", () => {
		const session = { cwd: REPO, worktree: WORKTREE, worktrees: { [BRAND]: BRAND_WORKTREE } };

		expect(worktreeOfFolder(session, REPO)).toBe(WORKTREE);
		expect(worktreeOfFolder(session, BRAND)).toBe(BRAND_WORKTREE);
		expect(worktreeOfFolder({ cwd: REPO }, REPO)).toBeUndefined();
		expect(sessionFolders({ ...session, folders: [REPO, BRAND] })).toEqual([
			{ folder: REPO, worktree: WORKTREE },
			{ folder: BRAND, worktree: BRAND_WORKTREE }
		]);
	});

	it('lists every worktree once, a removed folder one included, for the cleanup', () => {
		const session = {
			worktree: WORKTREE,
			worktrees: { [`${REPO}/ui`]: WORKTREE, [BRAND]: BRAND_WORKTREE, [REPO]: WORKTREE }
		};

		expect(worktreesOf(session)).toEqual([WORKTREE, BRAND_WORKTREE]);
		expect(worktreesOf({})).toEqual([]);
	});

	it('marks a session started with worktrees even when no folder got one', () => {
		expect(usesWorktrees({ worktrees: {} })).toBe(true);
		expect(usesWorktrees({ worktree: WORKTREE })).toBe(true);
		expect(usesWorktrees({})).toBe(false);
	});
});

describe('a folder in its repository worktree', () => {
	it('is the same path under the worktree, and the worktree for the root', () => {
		expect(folderInWorktree(`${REPO}/ui/apps`, WORKTREE)).toBe(`${WORKTREE}/ui/apps`);
		expect(folderInWorktree(REPO, WORKTREE)).toBe(WORKTREE);
		expect(folderInWorktree('/elsewhere', WORKTREE)).toBe(WORKTREE);
	});

	it("names the branch by the worktree's own session, as a fork shares its parent's", () => {
		expect(worktreeBranchOf(`${WORKTREE}/`)).toBe(`llama/${ID}`);
	});
});

describe('the folders message', () => {
	it('keeps the one-folder message, with its worktree, and the cleared text for none', () => {
		expect(formatFoldersMessage([], HOME)).toBe(CWD_CLEARED_TEXT);
		expect(formatFoldersMessage([{ folder: REPO }], HOME)).toBe(formatCwdMessage(REPO, HOME));
		expect(formatFoldersMessage([{ folder: REPO, worktree: WORKTREE }], HOME)).toBe(
			formatCwdMessage(WORKTREE, HOME, { branch: `llama/${ID}`, repo: REPO })
		);
		expect(parseFoldersMessage(formatCwdMessage(REPO, HOME))).toBeNull();
	});

	it('lists more folders, each copy in a worktree, and where the commands run', () => {
		const message = formatFoldersMessage(
			[{ folder: `${REPO}/ui`, worktree: WORKTREE }, { folder: BRAND }],
			HOME
		);

		expect(message).toBe(
			[
				'Set working folders to:',
				`- [file://${REPO}/ui](~/git/llama.cpp/ui): work in its copy [file://${WORKTREE}/ui](~/git/llama.cpp/.llama/worktrees/${ID}/ui) instead, in this session's git worktree on branch \`llama/${ID}\`.`,
				`- [file://${BRAND}](~/git/llama-brand)`,
				`Your commands run in [file://${WORKTREE}](~/git/llama.cpp/.llama/worktrees/${ID}); reach the other folders by their absolute paths. Work and commit in the worktrees: the checkouts of the repositories themselves stay as they are.`
			].join('\n')
		);
		expect(parseCwdMessage(message)).toBeNull();
		expect(parseFoldersMessage(message)).toEqual([
			{
				display: '~/git/llama.cpp/ui',
				path: `${REPO}/ui`,
				worktree: {
					branch: `llama/${ID}`,
					display: `~/git/llama.cpp/.llama/worktrees/${ID}/ui`,
					path: `${WORKTREE}/ui`
				}
			},
			{ display: '~/git/llama-brand', path: BRAND }
		]);
	});

	it('says nothing of worktrees when no folder has one', () => {
		const message = formatFoldersMessage([{ folder: REPO }, { folder: BRAND }], HOME);

		expect(message).not.toContain('worktree');
		expect(message).toContain(`Your commands run in [file://${REPO}](~/git/llama.cpp);`);
	});
});
