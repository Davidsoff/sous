import { readFileSync } from 'node:fs';
import type { Author } from './git';

type AuthMode = 'forward-auth' | 'none';

export interface AuthConfig {
	mode: AuthMode;
	userHeader: string;
	nameHeader: string;
	emailHeader: string;
	groupsHeader: string;
	allowedGroups: string[];
	trustedProxies: string[];
	devUser: { id: string; name: string; email: string };
}

interface GitConfig {
	dir: string;
	remote: string | null;
	branch: string;
	token: string | null;
	tokenUser: string;
	sshKeyFile: string | null;
	knownHostsFile: string | null;
	committer: Author;
}

export interface LlmConfig {
	model: string | null;
	visionModel: string | null;
	baseUrl: string | null;
	apiKey: string | null;
	maxOutputTokens: number;
}

export interface SecretsConfig {
	// The AES-256 key of the encrypted file (ADR 0012).
	key: Buffer | null;
	dir: string | null;
}

export interface AppConfig {
	git: GitConfig;
	auth: AuthConfig;
	llm: LlmConfig;
	secrets: SecretsConfig;
	plansDir: string;
	commitDelayMs: number;
	syncDelayMs: number;
	syncIntervalMs: number;
	maxImageBytes: number;
	allowPrivateImportHosts: boolean;
}

export class ConfigError extends Error {
	constructor(message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = 'ConfigError';
	}
}

type Environment = Record<string, string | undefined>;

function text(env: Environment, key: string): string | null {
	// eslint-disable-next-line sous/no-plain-object-lookup -- each key is the name of an environment variable in this file, not input.
	const value = env[key]?.trim() ?? '';
	return value === '' ? null : value;
}

function secret(env: Environment, key: string): string | null {
	const fileKey = `${key}_FILE`;
	const path = text(env, fileKey);
	const value = text(env, key);
	if (path === null) return value;
	if (value !== null) throw new ConfigError(`Set only one of ${key} and ${fileKey}`);
	let content: string;
	try {
		content = readFileSync(path, 'utf8');
	} catch (error) {
		throw new ConfigError(`${fileKey} cannot be read: ${path}`, { cause: error });
	}
	const trimmed = content.trim();
	if (trimmed === '') throw new ConfigError(`${fileKey} is empty: ${path}`);
	return trimmed;
}

function encryptionKey(env: Environment, key: string): Buffer | null {
	const value = secret(env, key);
	if (value === null) return null;
	// 32 bytes are 43 characters of base64 and one "=".
	if (!/^[+\/0-9A-Za-z]{43}=$/v.test(value)) {
		throw new ConfigError(`${key} must be 32 random bytes in base64. Make one with: openssl rand -base64 32`);
	}
	return Buffer.from(value, 'base64');
}

function number(env: Environment, key: string, fallback: number): number {
	const value = text(env, key);
	if (value === null) return fallback;
	const parsed = Number(value);
	if (!Number.isFinite(parsed) || parsed < 0) throw new ConfigError(`${key} must be zero or more`);
	return parsed;
}

function list(env: Environment, key: string): string[] {
	return (text(env, key) ?? '')
		.split(',')
		.map((v) => v.trim())
		.filter(Boolean);
}

function isOn(env: Environment, key: string): boolean {
	return /^(?:1|on|true|yes)$/iv.test(text(env, key) ?? '');
}

export function loadConfig(env: Environment): AppConfig {
	const mode = text(env, 'AUTH_MODE') ?? 'forward-auth';
	if (mode !== 'forward-auth' && mode !== 'none') {
		throw new ConfigError('AUTH_MODE must be "forward-auth" or "none"');
	}
	const developmentId = text(env, 'DEV_USER') ?? 'cook';
	const sshKeyFile = text(env, 'GIT_SSH_KEY_FILE');
	return {
		git: {
			dir: text(env, 'RECIPES_DIR') ?? './data/recipes',
			remote: text(env, 'GIT_REMOTE_URL'),
			branch: text(env, 'GIT_BRANCH') ?? 'main',
			// git.ts prefers the SSH key, so GIT_TOKEN_FILE is not read when a key is set
			token: sshKeyFile === null ? secret(env, 'GIT_TOKEN') : text(env, 'GIT_TOKEN'),
			tokenUser: text(env, 'GIT_TOKEN_USER') ?? 'x-access-token',
			sshKeyFile,
			knownHostsFile: text(env, 'GIT_KNOWN_HOSTS_FILE'),
			committer: {
				name: text(env, 'GIT_COMMITTER_NAME') ?? 'Sous',
				email: text(env, 'GIT_COMMITTER_EMAIL') ?? 'sous@localhost'
			}
		},
		auth: {
			mode,
			userHeader: (text(env, 'AUTH_USER_HEADER') ?? 'Remote-User').toLowerCase(),
			nameHeader: (text(env, 'AUTH_NAME_HEADER') ?? 'Remote-Name').toLowerCase(),
			emailHeader: (text(env, 'AUTH_EMAIL_HEADER') ?? 'Remote-Email').toLowerCase(),
			groupsHeader: (text(env, 'AUTH_GROUPS_HEADER') ?? 'Remote-Groups').toLowerCase(),
			allowedGroups: list(env, 'AUTH_ALLOWED_GROUPS'),
			trustedProxies: list(env, 'AUTH_TRUSTED_PROXIES'),
			devUser: {
				id: developmentId,
				name: text(env, 'DEV_USER_NAME') ?? developmentId,
				email: text(env, 'DEV_USER_EMAIL') ?? `${developmentId}@localhost`
			}
		},
		llm: {
			model: text(env, 'LLM_MODEL'),
			visionModel: text(env, 'LLM_VISION_MODEL'),
			baseUrl: text(env, 'LLM_BASE_URL'),
			apiKey: secret(env, 'LLM_API_KEY'),
			maxOutputTokens: number(env, 'LLM_MAX_OUTPUT_TOKENS', 16_000)
		},
		secrets: { key: encryptionKey(env, 'SECRETS_KEY'), dir: text(env, 'SECRETS_DIR') },
		plansDir: text(env, 'PLANS_DIR') ?? 'Plans',
		commitDelayMs: number(env, 'COMMIT_DELAY_SECONDS', 20) * 1000,
		syncDelayMs: number(env, 'SYNC_DELAY_SECONDS', 3) * 1000,
		syncIntervalMs: number(env, 'SYNC_INTERVAL_SECONDS', 60) * 1000,
		maxImageBytes: number(env, 'MAX_IMAGE_MB', 15) * 1024 * 1024,
		allowPrivateImportHosts: isOn(env, 'IMPORT_ALLOW_PRIVATE_HOSTS')
	};
}
