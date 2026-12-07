import { describe, expect, it } from 'vitest';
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
