import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir } from 'node:fs/promises';
import nodePath from 'node:path';
import { defined } from '../cooklang/defined';
import { InputError } from './input';

export interface Author {
	name: string;
	email: string;
}

export interface GitOptions {
	dir: string;
	remote: string | null;
	branch: string;
	env?: Record<string, string>;
	committer: Author;
	networkTimeoutMs?: number;
}

// A backstop only: Git itself stops an HTTP transfer that stalls (see run()).
export const NETWORK_TIMEOUT_MS = 30 * 60_000;

export interface LogEntry {
	hash: string;
	author: string;
	email: string;
	date: string;
	message: string;
}

export interface Commit {
	hash: string;
	paths: string[];
}

export class GitError extends Error {
	readonly args: string[];

	constructor(
		message: string,
		gitArguments: string[],
		readonly stderr: string,
		options?: ErrorOptions
	) {
		super(message, options);
		this.name = 'GitError';
		this.args = gitArguments;
	}
}

const SEP = '\u{1F}';
const REC = '\u{1E}';
// Git revision syntax, not a template placeholder.
const COMMIT = '^{commit}';

// Passed through the environment so tokens never land in `.git/config` or argv.
export function gitConfigEnvironment(entries: [string, string][]): Record<string, string> {
	const env: Record<string, string> = { GIT_CONFIG_COUNT: String(entries.length) };
	for (const [index, [key, value]] of entries.entries()) {
		env[`GIT_CONFIG_KEY_${String(index)}`] = key;
		env[`GIT_CONFIG_VALUE_${String(index)}`] = value;
	}
	return env;
}

export function tokenAuthEnvironment(username: string, token: string): Record<string, string> {
	const basic = Buffer.from(`${username}:${token}`).toString('base64');
	return gitConfigEnvironment([['http.extraHeader', `Authorization: Basic ${basic}`]]);
}

function quote(path: string): string {
	const escaped = path.replaceAll("'", String.raw`'\''`);
	return `'${escaped}'`;
}

export function sshEnvironment(keyFile: string, knownHostsFile: string | null): Record<string, string> {
	const hosts = knownHostsFile
		? `-o UserKnownHostsFile=${quote(knownHostsFile)} -o StrictHostKeyChecking=yes`
		: '-o StrictHostKeyChecking=accept-new';
	// SSH closes a connection to a server that stops answering; the Git low-speed limit covers HTTP only.
	const alive = '-o ConnectTimeout=30 -o ServerAliveInterval=15';
	return { GIT_SSH_COMMAND: `ssh -i ${quote(keyFile)} -o IdentitiesOnly=yes ${hosts} ${alive}` };
}

export function parseLog(output: string): LogEntry[] {
	return output
		.split(REC)
		.map((record) => record.trim())
		.filter(Boolean)
		.map((record) => {
			const [hash = '', author = '', email = '', date = '', message = ''] = record.split(SEP);
			return { hash, author, email, date, message };
		});
}

export class GitRepository {
	constructor(readonly options: GitOptions) {}

	private network(arguments_: string[]): Promise<string> {
		return this.run(arguments_, {}, this.options.networkTimeoutMs ?? NETWORK_TIMEOUT_MS);
	}

	private async tryRun(arguments_: string[]): Promise<string | null> {
		try {
			return await this.run(arguments_);
		} catch {
			return null;
		}
	}

	private async create(): Promise<void> {
		const entries = await readdir(this.dir);
		const { remote, branch } = this.options;
		if (remote && entries.length === 0) await this.clone(remote, branch);
		else await this.run(['init', '--initial-branch', branch]);
	}

	private async clone(remote: string, branch: string): Promise<void> {
		try {
			await this.network(['clone', '--branch', branch, '--', remote, '.']);
		} catch (error) {
			if (!(error instanceof GitError) || !/could not find remote branch|not found/iv.test(error.stderr)) throw error;
			await this.network(['clone', '--', remote, '.']);
			await this.run(['checkout', '-B', branch]);
		}
	}

	// `git add` refuses paths that are neither on disk nor in the index, like a never-committed file that was deleted.
	private async existingOrTracked(paths: string[]): Promise<string[]> {
		const listed = await this.run(['ls-files', '-z', '--', ...paths]);
		const tracked = new Set(listed.split('\0'));
		return paths.filter((path) => tracked.has(path) || existsSync(nodePath.join(this.dir, path)));
	}

	get dir(): string {
		return this.options.dir;
	}

	// A timeout of 0 means no time limit.
	run(arguments_: string[], extraEnvironment: Record<string, string> = {}, timeoutMs = 0): Promise<string> {
		return new Promise((resolve, reject) => {
			const command = defined(arguments_[0]);
			execFile(
				'git',
				arguments_,
				{
					cwd: this.options.dir,
					env: {
						...process.env,
						GIT_TERMINAL_PROMPT: '0',
						GIT_LITERAL_PATHSPECS: '1',
						// Stop an HTTP transfer that stays below 1000 bytes per second for 60 s.
						GIT_HTTP_LOW_SPEED_LIMIT: '1000',
						GIT_HTTP_LOW_SPEED_TIME: '60',
						GIT_COMMITTER_NAME: this.options.committer.name,
						GIT_COMMITTER_EMAIL: this.options.committer.email,
						...this.options.env,
						...extraEnvironment
					},
					maxBuffer: 64 * 1024 * 1024,
					timeout: timeoutMs
				},
				(error, stdout, stderr) => {
					if (error?.killed) {
						reject(new GitError(`git ${command} took longer than ${String(timeoutMs / 1000)} s`, arguments_, stderr));
					} else if (error) {
						const detail = stderr.trim() || error.message;
						reject(new GitError(`git ${command} failed: ${detail}`, arguments_, stderr));
					} else {
						resolve(stdout);
					}
				}
			);
		});
	}

	async init(): Promise<void> {
		await mkdir(this.dir, { recursive: true });
		if (!existsSync(nodePath.join(this.dir, '.git'))) await this.create();
		const { remote } = this.options;
		if (!remote) return;
		const remotes = await this.run(['remote']);
		const action = remotes.split('\n').includes('origin') ? 'set-url' : 'add';
		await this.run(['remote', action, 'origin', remote]);
	}

	async head(): Promise<string | null> {
		const output = await this.tryRun(['rev-parse', '--verify', '--quiet', 'HEAD']);
		return output?.trim() ?? null;
	}

	// Returns null when nothing changed. `paths` are the paths that the commit holds.
	async commit(message: string, author: Author, paths: string[] | null = null): Promise<Commit | null> {
		const ownPaths = paths ? [...new Set(paths)] : ['.'];
		const targets = paths ? await this.existingOrTracked(ownPaths) : ownPaths;
		if (targets.length > 0) await this.run(['add', '--all', '--', ...targets]);
		// The index can hold the files of a failed commit by another author, so the commit names its own paths.
		// A path that an earlier failed commit staged as deleted is in neither the index nor the work tree.
		const staged = await this.run(['diff', '--cached', '--name-only', '--no-renames', '-z', '--', ...ownPaths]);
		if (!staged) return null;
		const committed = staged.split('\0').filter(Boolean);
		await this.run(['commit', '--quiet', '--no-verify', '-m', message, '--', ...committed], {
			GIT_AUTHOR_NAME: author.name,
			GIT_AUTHOR_EMAIL: author.email
		});
		const hash = await this.run(['rev-parse', 'HEAD']);
		return { hash: hash.trim(), paths: committed };
	}

	// The paths that differ from HEAD in the index or the work tree, and the untracked files.
	async uncommittedPaths(): Promise<string[]> {
		const output = await this.run(['status', '--porcelain', '-z', '--no-renames', '--untracked-files=all']);
		return output
			.split('\0')
			.filter(Boolean)
			.map((entry) => entry.slice(3));
	}

	// The paths that the commits on HEAD change and the remote branch does not have. Before the first push, all commits count.
	async unpushedPaths(): Promise<string[]> {
		const [head, remoteHash] = await Promise.all([
			this.head(),
			this.tryRun(['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${this.options.branch}`])
		]);
		if (!head) return [];
		const arguments_ = ['log', '--format=', '--name-only', '--no-renames', '-z', head];
		if (remoteHash) arguments_.push('--not', remoteHash.trim());
		const output = await this.run(arguments_);
		return [...new Set(output.split('\0').filter(Boolean))];
	}

	// On conflicting lines the local change wins; the remote version stays in history.
	async sync(): Promise<{ pushed: boolean }> {
		if (!this.options.remote) return { pushed: false };
		const branch = this.options.branch;
		const before = await this.head();
		await this.network(['fetch', '--quiet', '--prune', 'origin']);
		const remote = `refs/remotes/origin/${branch}`;
		const remoteHash = await this.tryRun(['rev-parse', '--verify', '--quiet', remote]);
		if (!remoteHash) {
			if (!before) return { pushed: false };
			await this.network(['push', '--quiet', '-u', 'origin', `HEAD:${branch}`]);
			return { pushed: true };
		}
		if (!before) {
			await this.run(['reset', '--quiet', '--hard', remote]);
			return { pushed: false };
		}
		try {
			await this.run(['rebase', '--quiet', '-X', 'theirs', remote]);
		} catch (error) {
			await this.tryRun(['rebase', '--abort']);
			throw error;
		}
		const ahead = Number(await this.run(['rev-list', '--count', `${remote}..HEAD`]));
		if (ahead > 0) await this.network(['push', '--quiet', 'origin', `HEAD:${branch}`]);
		return { pushed: ahead > 0 };
	}

	async log(path: string | null, limit = 50): Promise<LogEntry[]> {
		const format = ['%H', '%an', '%ae', '%aI', '%s'].join(SEP) + REC;
		const arguments_ = ['log', `--max-count=${String(limit)}`, `--format=${format}`];
		if (path) arguments_.push('--follow', '--', path);
		try {
			return parseLog(await this.run(arguments_));
		} catch (error) {
			if (error instanceof GitError && error.stderr.includes('does not have any commits')) return [];
			throw error;
		}
	}

	// Follows renames by asking for the path at that commit.
	async show(hash: string, path: string): Promise<string> {
		if (!/^[0-9a-f]{7,64}$/iv.test(hash)) throw new InputError('That is not a version hash');
		const names = await this.run(['log', '--follow', '--name-only', '--format=%H', '--', path]);
		const lines = names.split('\n').filter(Boolean);
		const at = lines.findIndex((line) => line.startsWith(hash));
		const renamed = at === -1 ? undefined : lines[at + 1];
		const object = `${hash}${COMMIT}:${renamed ?? path}`;
		// A hash Git does not know, or a version without this recipe, is the client's mistake: 400, not 502.
		const known = await this.tryRun(['rev-parse', '--verify', '--quiet', object]);
		if (known === null) throw new InputError('This version of the recipe does not exist');
		return this.run(['show', object]);
	}
}

// An SSH key wins over a token.
export function remoteAuthEnvironment(config: {
	token: string | null;
	tokenUser: string;
	sshKeyFile: string | null;
	knownHostsFile: string | null;
}): Record<string, string> {
	if (config.sshKeyFile) return sshEnvironment(config.sshKeyFile, config.knownHostsFile);
	if (config.token) return tokenAuthEnvironment(config.tokenUser, config.token);
	return {};
}
