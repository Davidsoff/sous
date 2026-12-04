import type { Author } from './git';

export type AuthMode = 'forward-auth' | 'none';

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

export interface GitConfig {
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

export interface AppConfig {
	git: GitConfig;
	auth: AuthConfig;
	llm: LlmConfig;
	plansDir: string;
	commitDelayMs: number;
	syncDelayMs: number;
	syncIntervalMs: number;
	maxImageBytes: number;
	allowPrivateImportHosts: boolean;
}

export class ConfigError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'ConfigError';
	}
}

type Env = Record<string, string | undefined>;

function text(env: Env, key: string): string | null {
	const value = env[key]?.trim();
	return value ? value : null;
}

function number(env: Env, key: string, fallback: number): number {
	const value = text(env, key);
	if (value === null) return fallback;
	const parsed = Number(value);
	if (!Number.isFinite(parsed) || parsed < 0) throw new ConfigError(`${key} must be a positive number`);
	return parsed;
}

function list(env: Env, key: string): string[] {
	return (text(env, key) ?? '')
		.split(',')
		.map((v) => v.trim())
		.filter(Boolean);
}

function bool(env: Env, key: string): boolean {
	return /^(1|true|yes|on)$/i.test(text(env, key) ?? '');
}

export function loadConfig(env: Env): AppConfig {
	const mode = (text(env, 'AUTH_MODE') ?? 'forward-auth') as AuthMode;
	if (mode !== 'forward-auth' && mode !== 'none') {
		throw new ConfigError('AUTH_MODE must be "forward-auth" or "none"');
	}
	const devId = text(env, 'DEV_USER') ?? 'cook';
	return {
		git: {
			dir: text(env, 'RECIPES_DIR') ?? './data/recipes',
			remote: text(env, 'GIT_REMOTE_URL'),
			branch: text(env, 'GIT_BRANCH') ?? 'main',
			token: text(env, 'GIT_TOKEN'),
			tokenUser: text(env, 'GIT_TOKEN_USER') ?? 'x-access-token',
			sshKeyFile: text(env, 'GIT_SSH_KEY_FILE'),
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
				id: devId,
				name: text(env, 'DEV_USER_NAME') ?? devId,
				email: text(env, 'DEV_USER_EMAIL') ?? `${devId}@localhost`
			}
		},
		llm: {
			model: text(env, 'LLM_MODEL'),
			visionModel: text(env, 'LLM_VISION_MODEL'),
			baseUrl: text(env, 'LLM_BASE_URL'),
			apiKey: text(env, 'LLM_API_KEY'),
			maxOutputTokens: number(env, 'LLM_MAX_OUTPUT_TOKENS', 16000)
		},
		plansDir: text(env, 'PLANS_DIR') ?? 'Plans',
		commitDelayMs: number(env, 'COMMIT_DELAY_SECONDS', 20) * 1000,
		syncDelayMs: number(env, 'SYNC_DELAY_SECONDS', 3) * 1000,
		syncIntervalMs: number(env, 'SYNC_INTERVAL_SECONDS', 60) * 1000,
		maxImageBytes: number(env, 'MAX_IMAGE_MB', 15) * 1024 * 1024,
		allowPrivateImportHosts: bool(env, 'IMPORT_ALLOW_PRIVATE_HOSTS')
	};
}
