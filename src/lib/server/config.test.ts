import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from './config';

describe('loadConfig', () => {
	it('has sensible defaults', () => {
		expect(loadConfig({})).toEqual({
			git: {
				dir: './data/recipes',
				remote: null,
				branch: 'main',
				token: null,
				tokenUser: 'x-access-token',
				sshKeyFile: null,
				knownHostsFile: null,
				committer: { name: 'Sous', email: 'sous@localhost' }
			},
			auth: {
				mode: 'forward-auth',
				userHeader: 'remote-user',
				nameHeader: 'remote-name',
				emailHeader: 'remote-email',
				groupsHeader: 'remote-groups',
				allowedGroups: [],
				trustedProxies: [],
				devUser: { id: 'cook', name: 'cook', email: 'cook@localhost' }
			},
			llm: { model: null, visionModel: null, baseUrl: null, apiKey: null, maxOutputTokens: 16_000 },
			plansDir: 'Plans',
			commitDelayMs: 20_000,
			syncDelayMs: 3000,
			syncIntervalMs: 60_000,
			maxImageBytes: 15 * 1024 * 1024,
			allowPrivateImportHosts: false
		});
	});

	it('reads every setting', () => {
		const config = loadConfig({
			RECIPES_DIR: '/data',
			GIT_REMOTE_URL: ' https://git.example/r.git ',
			GIT_BRANCH: 'recipes',
			GIT_TOKEN: 't',
			GIT_TOKEN_USER: 'oauth2',
			GIT_SSH_KEY_FILE: '/k',
			GIT_KNOWN_HOSTS_FILE: '/h',
			GIT_COMMITTER_NAME: 'Bot',
			GIT_COMMITTER_EMAIL: 'bot@x',
			AUTH_MODE: 'none',
			AUTH_USER_HEADER: 'X-User',
			AUTH_NAME_HEADER: 'X-Name',
			AUTH_EMAIL_HEADER: 'X-Email',
			AUTH_GROUPS_HEADER: 'X-Groups',
			AUTH_ALLOWED_GROUPS: 'family, , guests',
			AUTH_TRUSTED_PROXIES: '10.0.0.0/8',
			DEV_USER: 'sam',
			DEV_USER_NAME: 'Sam',
			DEV_USER_EMAIL: 'sam@x',
			LLM_MODEL: 'anthropic:claude-opus-5-5',
			LLM_VISION_MODEL: 'openai:gpt',
			LLM_BASE_URL: 'https://ollama:11434/v1',
			LLM_API_KEY: 'k',
			LLM_MAX_OUTPUT_TOKENS: '500',
			PLANS_DIR: 'Menus',
			COMMIT_DELAY_SECONDS: '0',
			SYNC_DELAY_SECONDS: '1.5',
			SYNC_INTERVAL_SECONDS: '0',
			MAX_IMAGE_MB: '2',
			IMPORT_ALLOW_PRIVATE_HOSTS: 'Yes'
		});
		expect(config.git).toEqual({
			dir: '/data',
			remote: 'https://git.example/r.git',
			branch: 'recipes',
			token: 't',
			tokenUser: 'oauth2',
			sshKeyFile: '/k',
			knownHostsFile: '/h',
			committer: { name: 'Bot', email: 'bot@x' }
		});
		expect(config.auth).toEqual({
			mode: 'none',
			userHeader: 'x-user',
			nameHeader: 'x-name',
			emailHeader: 'x-email',
			groupsHeader: 'x-groups',
			allowedGroups: ['family', 'guests'],
			trustedProxies: ['10.0.0.0/8'],
			devUser: { id: 'sam', name: 'Sam', email: 'sam@x' }
		});
		expect(config.llm).toEqual({
			model: 'anthropic:claude-opus-5-5',
			visionModel: 'openai:gpt',
			baseUrl: 'https://ollama:11434/v1',
			apiKey: 'k',
			maxOutputTokens: 500
		});
		expect(config.plansDir).toBe('Menus');
		expect(config.commitDelayMs).toBe(0);
		expect(config.syncDelayMs).toBe(1500);
		expect(config.syncIntervalMs).toBe(0);
		expect(config.maxImageBytes).toBe(2 * 1024 * 1024);
		expect(config.allowPrivateImportHosts).toBe(true);
	});

	it.each(['1', 'true', 'ON', 'yes'])('reads %s as true', (value) => {
		expect(loadConfig({ IMPORT_ALLOW_PRIVATE_HOSTS: value }).allowPrivateImportHosts).toBe(true);
	});
	it.each(['0', 'no', 'truthy', '', 'xon', 'only', '10', 'yesno', 'truely'])('reads %j as false', (value) => {
		expect(loadConfig({ IMPORT_ALLOW_PRIVATE_HOSTS: value }).allowPrivateImportHosts).toBe(false);
	});

	it('treats blank values as unset', () => {
		expect(loadConfig({ GIT_BRANCH: '  ', LLM_MODEL: '' }).git.branch).toBe('main');
	});

	it('rejects bad values', () => {
		expect(() => loadConfig({ AUTH_MODE: 'oidc' })).toThrow(ConfigError);
		expect(() => loadConfig({ AUTH_MODE: 'oidc' })).toThrow('AUTH_MODE must be');
		expect(() => loadConfig({ MAX_IMAGE_MB: 'lots' })).toThrow('MAX_IMAGE_MB must be zero or more');
		expect(() => loadConfig({ SYNC_DELAY_SECONDS: '-1' })).toThrow(ConfigError);
		expect(() => loadConfig({ SYNC_DELAY_SECONDS: 'Infinity' })).toThrow(ConfigError);
		const error = new ConfigError('x');
		expect(error.name).toBe('ConfigError');
	});
});

describe('secrets from files', () => {
	const directory = mkdtempSync(path.join(tmpdir(), 'sous-config-'));
	afterAll(() => {
		rmSync(directory, { recursive: true, force: true });
	});
	const file = (name: string, content: string) => {
		const secretPath = path.join(directory, name);
		writeFileSync(secretPath, content);
		return secretPath;
	};
	type Config = ReturnType<typeof loadConfig>;
	const secret = 'tok-SECRET-123';
	const cases = [
		['GIT_TOKEN', (c: Config) => c.git.token],
		['LLM_API_KEY', (c: Config) => c.llm.apiKey]
	] as const;

	describe.each(cases)('%s', (name, read) => {
		const fileName = `${name}_FILE`;
		it('is null if unset', () => {
			expect(read(loadConfig({}))).toBeNull();
		});
		it('reads the variable', () => {
			expect(read(loadConfig({ [name]: 'from-env' }))).toBe('from-env');
		});
		it('reads the file', () => {
			const config = loadConfig({ [fileName]: file(`${name}-plain`, 'from-file') });
			expect(read(config)).toBe('from-file');
		});
		it('removes the trailing newline', () => {
			const unix = loadConfig({ [fileName]: file(`${name}-unix`, 'from-file\n') });
			const windows = loadConfig({ [fileName]: file(`${name}-windows`, 'from-file\r\n') });
			expect(read(unix)).toBe('from-file');
			expect(read(windows)).toBe('from-file');
		});
		it('removes white space at both ends', () => {
			const both = loadConfig({ [fileName]: file(`${name}-both`, ' x ') });
			const lead = loadConfig({ [fileName]: file(`${name}-lead`, '\n\t x') });
			expect(read(both)).toBe('x');
			expect(read(lead)).toBe('x');
		});
		it('keeps the lines of a multi-line file', () => {
			const config = loadConfig({ [fileName]: file(`${name}-multi`, '\na\nb\n') });
			expect(read(config)).toBe('a\nb');
		});
		it('treats a blank path as unset', () => {
			expect(read(loadConfig({ [fileName]: '  ', [name]: 'from-env' }))).toBe('from-env');
		});
		it('rejects both forms and never shows the value', () => {
			const secretPath = file(`${name}-both-forms`, secret);
			const call = () => loadConfig({ [name]: secret, [fileName]: secretPath });
			expect(call).toThrow(ConfigError);
			expect(call).toThrow(`Set only one of ${name} and ${fileName}`);
			expect(call).not.toThrow(secret);
		});
		it('rejects a missing file and names the path', () => {
			const secretPath = path.join(directory, `${name}-missing`);
			const call = () => loadConfig({ [fileName]: secretPath });
			expect(call).toThrow(ConfigError);
			expect(call).toThrow(`${fileName} cannot be read: ${secretPath}`);
			expect(call).not.toThrow(secret);
		});
		it('rejects an empty file and never shows contents', () => {
			const secretPath = file(`${name}-empty`, ' \n');
			const call = () => loadConfig({ [fileName]: secretPath });
			expect(call).toThrow(`${fileName} is empty: ${secretPath}`);
			expect(call).not.toThrow(secret);
		});
		it('rejects a directory', () => {
			expect(() => loadConfig({ [fileName]: directory })).toThrow(`${fileName} cannot be read: ${directory}`);
		});
	});

	describe('with an SSH key', () => {
		const ssh = '/etc/sous/git/ssh-privatekey';
		it('ignores a missing GIT_TOKEN_FILE file', () => {
			const missing = path.join(directory, 'ssh-missing');
			const config = loadConfig({ GIT_SSH_KEY_FILE: ssh, GIT_TOKEN_FILE: missing });
			expect(config.git.token).toBeNull();
			expect(config.git.sshKeyFile).toBe(ssh);
		});
		it('ignores an empty GIT_TOKEN_FILE file and a directory', () => {
			const empty = file('ssh-empty', '\n');
			expect(loadConfig({ GIT_SSH_KEY_FILE: ssh, GIT_TOKEN_FILE: empty }).git.token).toBeNull();
			expect(loadConfig({ GIT_SSH_KEY_FILE: ssh, GIT_TOKEN_FILE: directory }).git.token).toBeNull();
		});
		it('does not read a valid GIT_TOKEN_FILE file', () => {
			const valid = file('ssh-valid', `${secret}\n`);
			expect(loadConfig({ GIT_SSH_KEY_FILE: ssh, GIT_TOKEN_FILE: valid }).git.token).toBeNull();
		});
		it('skips the both-set error', () => {
			const valid = file('ssh-both', secret);
			const config = loadConfig({ GIT_SSH_KEY_FILE: ssh, GIT_TOKEN: secret, GIT_TOKEN_FILE: valid });
			expect(config.git.token).toBe(secret);
		});
		it('keeps a plain GIT_TOKEN', () => {
			expect(loadConfig({ GIT_SSH_KEY_FILE: ssh, GIT_TOKEN: secret }).git.token).toBe(secret);
		});
		it('counts a whitespace-only GIT_SSH_KEY_FILE as unset', () => {
			const missing = path.join(directory, 'ws-missing');
			expect(() => loadConfig({ GIT_SSH_KEY_FILE: '  ', GIT_TOKEN_FILE: missing })).toThrow(`GIT_TOKEN_FILE cannot be read: ${missing}`);
		});
		it('still reads GIT_TOKEN_FILE without an SSH key', () => {
			const valid = file('no-ssh', secret);
			expect(loadConfig({ GIT_TOKEN_FILE: valid }).git.token).toBe(secret);
		});
	});
});
