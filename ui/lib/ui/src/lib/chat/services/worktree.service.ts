/**
 * WorktreeService - a conversation's own git worktree.
 *
 * A chat started in a folder of a git repository, with the Worktree box ticked, works in a
 * worktree of that repository rather than in the folder: under the repository's `.llama/worktrees/`
 * folder, on a `llama/<session id>` branch made from HEAD, so the agent's edits never touch the
 * checkout the user works in. The worktree is the conversation's: it is made once, when the
 * conversation is, and removed with it while it holds no work.
 *
 * git runs through llama-server's shell tool, directly rather than through the agent's
 * approvals, as the folder picker's search does. Every step is best-effort: a folder outside a
 * repository, a server without the tool or git failing all leave the chat in the folder it was
 * started in.
 */
import { WORKTREE_COMMAND_TIMEOUT_S } from '#lib/chat/constants/index.ts';
import { BuiltInTool, WorktreeRemoval } from '#lib/chat/enums/index.ts';
import { ToolsService } from '#lib/chat/services/tools.service.ts';
import {
	parseWorktreeList,
	shellQuote,
	worktreeCreateScript
} from '#lib/chat/utils/git-worktree.ts';
import { parseExecShellCommandExitStatus } from '#lib/chat/utils/index.ts';

/** What a command printed, or null when it failed or could not run. */
async function run(command: string): Promise<string | null> {
	try {
		const res = await ToolsService.executeToolRaw(BuiltInTool.SERVER_EXEC_SHELL_COMMAND, {
			command,
			timeout: WORKTREE_COMMAND_TIMEOUT_S
		});
		const output = typeof res.plain_text_response === 'string' ? res.plain_text_response : '';
		const status = parseExecShellCommandExitStatus(output);

		if (!status || status.code !== 0) return null;

		return output.slice(0, output.length - status.rawText.length).trim();
	} catch {
		return null;
	}
}

const git = (directory: string, args: string) => run(`git -C ${shellQuote(directory)} ${args}`);

export class WorktreeService {
	/**
	 * The session's worktree of the repository holding `directory`: made on a branch of its own
	 * from HEAD, or the one made before, in one call to the server. Null when there is none to be
	 * had, and the chat works in `directory` itself.
	 */
	static async create(directory: string, sessionId: string): Promise<string | null> {
		const printed = await run(worktreeCreateScript(directory, sessionId));

		return printed?.split('\n').at(-1)?.trim() || null;
	}

	/** The worktrees of the repository at `repoRoot`, its main checkout first. */
	static async list(repoRoot: string): Promise<string[]> {
		const porcelain = await git(repoRoot, 'worktree list --porcelain');

		return porcelain === null ? [] : parseWorktreeList(porcelain);
	}

	/**
	 * Removes a session's worktree while it holds no work: changes or new files keep it in
	 * place. Its branch stays either way, with what was committed on it.
	 */
	static async remove(path: string): Promise<WorktreeRemoval> {
		const repoRoot = (
			await git(path, 'rev-parse --path-format=absolute --git-common-dir')
		)?.replace(/\/\.git\/?$/, '');

		// only a worktree git knows is removed, never a folder that merely sits where one was
		if (!repoRoot || !(await WorktreeService.list(repoRoot)).includes(path)) {
			return WorktreeRemoval.FAILED;
		}

		const changes = await git(path, 'status --porcelain');

		if (changes === null) return WorktreeRemoval.FAILED;

		if (changes) return WorktreeRemoval.KEPT;

		const removed = await git(repoRoot, `worktree remove ${shellQuote(path)}`);

		return removed === null ? WorktreeRemoval.FAILED : WorktreeRemoval.REMOVED;
	}
}
