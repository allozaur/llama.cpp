import { BuiltInTool, ToolResponseField } from '#lib/enums/index.ts';
import { GitService } from '#lib/services/git.service.ts';
import { ToolsService } from '#lib/services/tools.service.ts';
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('#lib/services/tools.service.ts', () => ({
	ToolsService: { executeToolRaw: vi.fn() }
}));

const read = vi.mocked(ToolsService.executeToolRaw);
const commit = '0123456789abcdef0123456789abcdef01234567';

beforeEach(() => {
	read.mockReset();
});

it('reads a nested branch from the main checkout without consulting packed refs', async () => {
	read.mockResolvedValueOnce({ [ToolResponseField.PLAIN_TEXT]: commit + '\n' });

	expect(await GitService.branchCommit('/repo/', 'feature/menu')).toBe(commit);
	expect(read).toHaveBeenCalledExactlyOnceWith(
		BuiltInTool.SERVER_READ_FILE,
		{ path: '/repo/.git/refs/heads/feature/menu' },
		undefined
	);
});

it('matches only the exact branch when the ref is packed', async () => {
	read.mockResolvedValueOnce({}).mockResolvedValueOnce({
		[ToolResponseField.PLAIN_TEXT]: [
			'# pack-refs with: peeled',
			'0'.repeat(40) + ' refs/heads/main-old',
			commit + ' refs/heads/main'
		].join('\n')
	});

	expect(await GitService.branchCommit('/repo', 'main')).toBe(commit);
	expect(read).toHaveBeenLastCalledWith(
		BuiltInTool.SERVER_READ_FILE,
		{ path: '/repo/.git/packed-refs' },
		undefined
	);
});

it('does not follow a branch name that escapes the refs directory', async () => {
	expect(await GitService.branchCommit('/repo', '../../config')).toBeNull();
	expect(read).not.toHaveBeenCalled();
});
