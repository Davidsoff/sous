import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';

export interface Author {
	name: string;
	email: string;
}

export interface GitOptions {
	dir: string;
	remote: string | null;
	branch: string;
	/** Extra environment for every git call: credentials, SSH command. */
	env?: Record<string, string>;
	committer: Author;
}

export interface LogEntry {
	hash: string;
	author: string;
	email: string;
	date: string;
	message: string;
}

export class GitError extends Error {
	constructor(
		message: string,
		readonly args: string[],
		readonly stderr: string
	) {
		super(message);
		this.name = 'GitError';
	}
}

const SEP = '\x1f';
const REC = '\x1e';

/** Git configuration passed through the environment, so tokens never land in `.git/config` or argv. */
export function gitConfigEnv(entries: Array<[string, string]>): Record<string, string> {
	const env: Record<string, string> = { GIT_CONFIG_COUNT: String(entries.length) };
	entries.forEach(([key, value], i) => {
		env[`GIT_CONFIG_KEY_${i}`] = key;
		env[`GIT_CONFIG_VALUE_${i}`] = value;
	});
	return env;
}

export function tokenAuthEnv(username: string, token: string): Record<string, string> {
	const basic = Buffer.from(`${username}:${token}`).toString('base64');
	return gitConfigEnv([['http.extraHeader', `Authorization: Basic ${basic}`]]);
}

export function sshEnv(keyFile: string, knownHostsFile: string | null): Record<string, string> {
	const quote = (path: string) => `'${path.replace(/'/g, `'\\''`)}'`;
	const hosts = knownHostsFile
		? `-o UserKnownHostsFile=${quote(knownHostsFile)} -o StrictHostKeyChecking=yes`
		: '-o StrictHostKeyChecking=accept-new';
	return { GIT_SSH_COMMAND: `ssh -i ${quote(keyFile)} -o IdentitiesOnly=yes ${hosts}` };
}

export function parseLog(output: string): LogEntry[] {
	return output
		.split(REC)
		.map((record) => record.trim())
		.filter(Boolean)
		.map((record) => {
			const [hash, author, email, date, message] = record.split(SEP);
			return { hash, author, email, date, message: message ?? '' };
		});
}

export class GitRepo {
	constructor(readonly options: GitOptions) {}

	get dir(): string {
		return this.options.dir;
	}

	run(args: string[], extraEnv: Record<string, string> = {}): Promise<string> {
		return new Promise((resolve, reject) => {
			execFile(
				'git',
				args,
				{
					cwd: this.options.dir,
					env: {
						...process.env,
						GIT_TERMINAL_PROMPT: '0',
						GIT_LITERAL_PATHSPECS: '1',
						GIT_COMMITTER_NAME: this.options.committer.name,
						GIT_COMMITTER_EMAIL: this.options.committer.email,
						...this.options.env,
						...extraEnv
					},
					maxBuffer: 64 * 1024 * 1024
				},
				(error, stdout, stderr) => {
					if (error) {
						const detail = String(stderr).trim() || error.message;
						reject(new GitError(`git ${args[0]} failed: ${detail}`, args, String(stderr)));
					} else {
						resolve(String(stdout));
					}
				}
			);
		});
	}

	/** Clones the remote into an empty directory, or prepares a local repository when there is no remote. */
	async init(): Promise<void> {
		await mkdir(this.dir, { recursive: true });
		const hasGit = existsSync(join(this.dir, '.git'));
		if (!hasGit) {
			const entries = await readdir(this.dir);
			if (this.options.remote && entries.length === 0) {
				await this.run(['clone', '--branch', this.options.branch, '--', this.options.remote, '.']).catch(async (error) => {
					if (!(error instanceof GitError) || !/not found|Could not find remote branch/i.test(error.stderr)) throw error;
					await this.run(['clone', '--', this.options.remote!, '.']);
					await this.run(['checkout', '-B', this.options.branch]);
				});
			} else {
				await this.run(['init', '--initial-branch', this.options.branch]);
				if (this.options.remote) await this.run(['remote', 'add', 'origin', this.options.remote]);
			}
		}
		if (this.options.remote) {
			const current = (await this.run(['remote'])).split('\n').map((r) => r.trim());
			if (!current.includes('origin')) await this.run(['remote', 'add', 'origin', this.options.remote]);
			else await this.run(['remote', 'set-url', 'origin', this.options.remote]);
		}
	}

	async head(): Promise<string | null> {
		try {
			return (await this.run(['rev-parse', '--verify', '--quiet', 'HEAD'])).trim() || null;
		} catch {
			return null;
		}
	}

	async isDirty(): Promise<boolean> {
		return (await this.run(['status', '--porcelain'])).trim() !== '';
	}

	/** Stages the paths (or everything) and commits; returns the new commit or null if nothing changed. */
	async commit(message: string, author: Author, paths: string[] | null = null): Promise<string | null> {
		const targets = paths ? await this.existingOrTracked(paths) : ['.'];
		if (targets.length === 0) return null;
		await this.run(['add', '--all', '--', ...targets]);
		const staged = await this.run(['diff', '--cached', '--name-only']);
		if (!staged.trim()) return null;
		await this.run(['commit', '--quiet', '--no-verify', '-m', message], {
			GIT_AUTHOR_NAME: author.name,
			GIT_AUTHOR_EMAIL: author.email
		});
		return this.head();
	}

	/** `git add` refuses paths that are neither on disk nor in the index, like a never-committed file that was deleted. */
	private async existingOrTracked(paths: string[]): Promise<string[]> {
		const unique = [...new Set(paths)];
		const tracked = new Set((await this.run(['ls-files', '-z', '--', ...unique])).split('\0').filter(Boolean));
		return unique.filter((path) => tracked.has(path) || existsSync(join(this.dir, path)));
	}

	async remoteBranchExists(): Promise<boolean> {
		const out = await this.run(['ls-remote', '--heads', 'origin', this.options.branch]);
		return out.trim() !== '';
	}

	/**
	 * Fetches, replays local commits on top of the remote and pushes.
	 * On conflicting lines the local change wins; the remote version stays in history.
	 */
	async sync(): Promise<{ pulled: boolean; pushed: boolean }> {
		if (!this.options.remote) return { pulled: false, pushed: false };
		const branch = this.options.branch;
		const before = await this.head();
		if (!(await this.remoteBranchExists())) {
			if (!before) return { pulled: false, pushed: false };
			await this.run(['push', '--quiet', '-u', 'origin', `HEAD:${branch}`]);
			return { pulled: false, pushed: true };
		}
		await this.run(['fetch', '--quiet', 'origin', branch]);
		const remote = `origin/${branch}`;
		if (!before) {
			await this.run(['reset', '--quiet', '--hard', remote]);
			return { pulled: true, pushed: false };
		}
		try {
			await this.run(['rebase', '--quiet', '-X', 'theirs', remote]);
		} catch (error) {
			await this.run(['rebase', '--abort']).catch(() => undefined);
			throw error;
		}
		const after = await this.head();
		const ahead = Number((await this.run(['rev-list', '--count', `${remote}..HEAD`])).trim());
		if (ahead > 0) await this.run(['push', '--quiet', 'origin', `HEAD:${branch}`]);
		const merged = (await this.run(['rev-list', '--count', `${before}..${after}`])).trim();
		return { pulled: Number(merged) > 0, pushed: ahead > 0 };
	}

	async log(path: string | null, limit = 50): Promise<LogEntry[]> {
		const format = ['%H', '%an', '%ae', '%aI', '%s'].join(SEP) + REC;
		const args = ['log', `--max-count=${limit}`, `--format=${format}`];
		if (path) args.push('--follow', '--', path);
		try {
			return parseLog(await this.run(args));
		} catch (error) {
			if (error instanceof GitError && /does not have any commits/.test(error.stderr)) return [];
			throw error;
		}
	}

	/** The file as it was in a commit; follows renames by asking for the path at that commit. */
	async show(hash: string, path: string): Promise<string> {
		if (!/^[0-9a-f]{7,64}$/i.test(hash)) throw new GitError('Invalid revision', ['show'], '');
		const names = await this.run(['log', '--follow', '--name-only', '--format=%H', '--', path]);
		let found = path;
		const lines = names.split('\n').map((l) => l.trim()).filter(Boolean);
		for (let i = 0; i < lines.length - 1; i++) {
			if (lines[i] === hash || lines[i].startsWith(hash)) {
				found = lines[i + 1];
				break;
			}
		}
		return this.run(['show', `${hash}:${found}`]);
	}
}

/** Credentials for the remote, given to git through the environment. An SSH key wins over a token. */
export function remoteAuthEnv(config: { token: string | null; tokenUser: string; sshKeyFile: string | null; knownHostsFile: string | null }): Record<string, string> {
	if (config.sshKeyFile) return sshEnv(config.sshKeyFile, config.knownHostsFile);
	if (config.token) return tokenAuthEnv(config.tokenUser, config.token);
	return {};
}
