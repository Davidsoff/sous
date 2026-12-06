import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';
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

// A backstop only: git itself stops an HTTP transfer that stalls (see run()).
export const NETWORK_TIMEOUT_MS = 30 * 60_000;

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

// Passed through the environment so tokens never land in `.git/config` or argv.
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
	// ssh closes a connection to a server that stops answering; the git low-speed limit covers HTTP only.
	const alive = '-o ConnectTimeout=30 -o ServerAliveInterval=15';
	return { GIT_SSH_COMMAND: `ssh -i ${quote(keyFile)} -o IdentitiesOnly=yes ${hosts} ${alive}` };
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

	// A timeout of 0 means no time limit.
	run(args: string[], extraEnv: Record<string, string> = {}, timeoutMs = 0): Promise<string> {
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
						// Stop an HTTP transfer that stays below 1000 bytes per second for 60 s.
						GIT_HTTP_LOW_SPEED_LIMIT: '1000',
						GIT_HTTP_LOW_SPEED_TIME: '60',
						GIT_COMMITTER_NAME: this.options.committer.name,
						GIT_COMMITTER_EMAIL: this.options.committer.email,
						...this.options.env,
						...extraEnv
					},
					maxBuffer: 64 * 1024 * 1024,
					timeout: timeoutMs
				},
				(error, stdout, stderr) => {
					if (error?.killed) {
						reject(new GitError(`git ${args[0]} took longer than ${timeoutMs / 1000} s`, args, String(stderr)));
					} else if (error) {
						const detail = String(stderr).trim() || error.message;
						reject(new GitError(`git ${args[0]} failed: ${detail}`, args, String(stderr)));
					} else {
						resolve(String(stdout));
					}
				}
			);
		});
	}

	private network(args: string[]): Promise<string> {
		return this.run(args, {}, this.options.networkTimeoutMs ?? NETWORK_TIMEOUT_MS);
	}

	async init(): Promise<void> {
		await mkdir(this.dir, { recursive: true });
		const hasGit = existsSync(join(this.dir, '.git'));
		if (!hasGit) {
			const entries = await readdir(this.dir);
			if (this.options.remote && entries.length === 0) {
				await this.network(['clone', '--branch', this.options.branch, '--', this.options.remote, '.']).catch(async (error) => {
					if (!(error instanceof GitError) || !/not found|Could not find remote branch/i.test(error.stderr)) throw error;
					await this.network(['clone', '--', this.options.remote!, '.']);
					await this.run(['checkout', '-B', this.options.branch]);
				});
			} else {
				await this.run(['init', '--initial-branch', this.options.branch]);
			}
		}
		if (this.options.remote) {
			const current = (await this.run(['remote'])).split('\n');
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

	async commit(message: string, author: Author, paths: string[] | null = null): Promise<string | null> {
		const targets = paths ? await this.existingOrTracked(paths) : ['.'];
		if (targets.length === 0) return null;
		await this.run(['add', '--all', '--', ...targets]);
		const staged = await this.run(['diff', '--cached', '--name-only']);
		if (!staged) return null;
		await this.run(['commit', '--quiet', '--no-verify', '-m', message], {
			GIT_AUTHOR_NAME: author.name,
			GIT_AUTHOR_EMAIL: author.email
		});
		return this.head();
	}

	// `git add` refuses paths that are neither on disk nor in the index, like a never-committed file that was deleted.
	private async existingOrTracked(paths: string[]): Promise<string[]> {
		const unique = [...new Set(paths)];
		const tracked = new Set((await this.run(['ls-files', '-z', '--', ...unique])).split('\0'));
		return unique.filter((path) => tracked.has(path) || existsSync(join(this.dir, path)));
	}

	// On conflicting lines the local change wins; the remote version stays in history.
	async sync(): Promise<{ pushed: boolean }> {
		if (!this.options.remote) return { pushed: false };
		const branch = this.options.branch;
		const before = await this.head();
		await this.network(['fetch', '--quiet', '--prune', 'origin']);
		const remote = `refs/remotes/origin/${branch}`;
		const remoteHash = await this.run(['rev-parse', '--verify', '--quiet', remote]).catch(() => '');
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
			await this.run(['rebase', '--abort']).catch(() => undefined);
			throw error;
		}
		const ahead = Number(await this.run(['rev-list', '--count', `${remote}..HEAD`]));
		if (ahead > 0) await this.network(['push', '--quiet', 'origin', `HEAD:${branch}`]);
		return { pushed: ahead > 0 };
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

	// Follows renames by asking for the path at that commit.
	async show(hash: string, path: string): Promise<string> {
		if (!/^[0-9a-f]{7,64}$/i.test(hash)) throw new InputError('That is not a version hash');
		const names = await this.run(['log', '--follow', '--name-only', '--format=%H', '--', path]);
		let found = path;
		const lines = names.split('\n').filter(Boolean);
		for (let i = 0; i < lines.length - 1; i++) {
			if (lines[i].startsWith(hash)) {
				found = lines[i + 1];
				break;
			}
		}
		const object = `${hash}^{commit}:${found}`;
		// A hash git does not know, or a version without this recipe, is the client's mistake: 400, not 502.
		await this.run(['rev-parse', '--verify', '--quiet', object]).catch(() => {
			throw new InputError('This version of the recipe does not exist');
		});
		return this.run(['show', object]);
	}
}

// An SSH key wins over a token.
export function remoteAuthEnv(config: {
	token: string | null;
	tokenUser: string;
	sshKeyFile: string | null;
	knownHostsFile: string | null;
}): Record<string, string> {
	if (config.sshKeyFile) return sshEnv(config.sshKeyFile, config.knownHostsFile);
	if (config.token) return tokenAuthEnv(config.tokenUser, config.token);
	return {};
}
