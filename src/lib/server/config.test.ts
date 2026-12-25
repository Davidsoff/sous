import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from './config';

const apiKey = (env: Record<string, string>) => loadConfig(env).llm.apiKey;

describe('loadConfig', () => {
	it('has sensible defaults, also for blank values', () => {
		expect(loadConfig({ GIT_BRANCH: '  ', LLM_MODEL: '' })).toEqual({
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
			secrets: { key: null, dir: null },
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
			SECRETS_KEY: Buffer.alloc(32, 7).toString('base64'),
			SECRETS_DIR: '/secrets',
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
		expect(config.secrets).toEqual({ key: Buffer.alloc(32, 7), dir: '/secrets' });
		expect(config.plansDir).toBe('Menus');
		expect(config.commitDelayMs).toBe(0);
		expect(config.syncDelayMs).toBe(1500);
		expect(config.syncIntervalMs).toBe(0);
		expect(config.maxImageBytes).toBe(2 * 1024 * 1024);
		expect(config.allowPrivateImportHosts).toBe(true);
	});

	it('reads a switch as on only for 1, true, on and yes', () => {
		const values = { on: ['1', 'true', 'ON', 'yes'], off: ['0', 'no', 'truthy', '', 'xon', 'only', '10', 'yesno', 'truely'] };
		for (const [state, list] of Object.entries(values)) {
			for (const value of list)
				expect(loadConfig({ IMPORT_ALLOW_PRIVATE_HOSTS: value }).allowPrivateImportHosts, value).toBe(state === 'on');
		}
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
	const secret = 'tok-SECRET-123';

	it('reads a secret from its variable or its file, and never shows it when it rejects a file', () => {
		expect(apiKey({})).toBeNull();
		expect(apiKey({ LLM_API_KEY: 'from-env' })).toBe('from-env');
		expect(apiKey({ LLM_API_KEY_FILE: '  ', LLM_API_KEY: 'from-env' })).toBe('from-env');
		const files = [
			['plain', 'from-file', 'from-file'],
			['unix', 'from-file\n', 'from-file'],
			['windows', 'from-file\r\n', 'from-file'],
			['both', ' x ', 'x'],
			['lead', '\n\t x', 'x'],
			['multi', '\na\nb\n', 'a\nb']
		] as const;
		for (const [name, content, value] of files) expect(apiKey({ LLM_API_KEY_FILE: file(`key-${name}`, content) }), name).toBe(value);

		const missing = path.join(directory, 'key-missing');
		const empty = file('key-empty', ' \n');
		const cases = [
			[{ LLM_API_KEY: secret, LLM_API_KEY_FILE: file('key-both-forms', secret) }, 'Set only one of LLM_API_KEY and LLM_API_KEY_FILE'],
			[{ LLM_API_KEY_FILE: missing }, `LLM_API_KEY_FILE cannot be read: ${missing}`],
			[{ LLM_API_KEY_FILE: empty }, `LLM_API_KEY_FILE is empty: ${empty}`],
			[{ LLM_API_KEY_FILE: directory }, `LLM_API_KEY_FILE cannot be read: ${directory}`]
		] as const;
		for (const [env, message] of cases) {
			const call = () => loadConfig(env);
			expect(call).toThrow(ConfigError);
			expect(call).toThrow(message);
			expect(call).not.toThrow(secret);
		}
	});

	it('reads the encryption key from a file, and refuses one that is not 32 bytes without showing it', () => {
		const key = Buffer.alloc(32, 9);
		const text = key.toString('base64');
		expect(loadConfig({ SECRETS_KEY_FILE: file('encryption-key', `${text}\n`) }).secrets.key).toEqual(key);
		for (const wrong of [secret, text.slice(1), `x${text}`, `${text}x`]) {
			const call = () => loadConfig({ SECRETS_KEY: wrong });
			expect(call).toThrow(new ConfigError('SECRETS_KEY must be 32 random bytes in base64. Make one with: openssl rand -base64 32'));
		}
	});

	it('reads GIT_TOKEN only from its variable when an SSH key is set', () => {
		const ssh = '/etc/sous/git/ssh-privatekey';
		const valid = file('ssh-valid', `${secret}\n`);
		const missing = path.join(directory, 'ssh-missing');
		const token = (env: Record<string, string>) => loadConfig({ GIT_SSH_KEY_FILE: ssh, ...env }).git.token;
		for (const tokenFile of [missing, file('ssh-empty', '\n'), directory, valid])
			expect(token({ GIT_TOKEN_FILE: tokenFile }), tokenFile).toBeNull();
		expect(token({ GIT_TOKEN: secret, GIT_TOKEN_FILE: valid })).toBe(secret);
		expect(token({ GIT_TOKEN: secret })).toBe(secret);
		expect(loadConfig({ GIT_SSH_KEY_FILE: ssh }).git.sshKeyFile).toBe(ssh);
		expect(loadConfig({ GIT_TOKEN_FILE: valid }).git.token).toBe(secret);
		expect(() => loadConfig({ GIT_SSH_KEY_FILE: '  ', GIT_TOKEN_FILE: missing })).toThrow(`GIT_TOKEN_FILE cannot be read: ${missing}`);
	});
});
