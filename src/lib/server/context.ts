import type { BlockList } from 'node:net';
import { resolve } from 'node:path';
import { proxyList, trustWarning } from './auth';
import { loadConfig, type AppConfig } from './config';
import { GitRepo as GitRepository, remoteAuthEnv as remoteAuthEnvironment } from './git';
import { createModels } from './import/llm';
import { safeFetch } from './import/safe-fetch';
import type { ImportDeps as ImportDependencies } from './import';
import { RecipeStore } from './store';

export interface AppContext {
	config: AppConfig;
	store: RecipeStore;
	proxies: BlockList | undefined;
	importer: ImportDependencies;
}

let current: Promise<AppContext> | null = null;

async function create(): Promise<AppContext> {
	const config = loadConfig(process.env);
	const warning = trustWarning(config.auth);
	if (warning) console.warn(warning);
	const proxies = config.auth.trustedProxies.length > 0 ? proxyList(config.auth.trustedProxies) : undefined;
	const repository = new GitRepository({
		dir: resolve(config.git.dir),
		remote: config.git.remote,
		branch: config.git.branch,
		committer: config.git.committer,
		env: remoteAuthEnvironment(config.git)
	});
	const store = new RecipeStore(repository, {
		commitDelayMs: config.commitDelayMs,
		syncDelayMs: config.syncDelayMs,
		syncIntervalMs: config.syncIntervalMs,
		appAuthor: config.git.committer
	});
	const models = createModels(config.llm);
	const importer: ImportDependencies = {
		fetchPage: (url, accept, maxBytes) => safeFetch(url, { allowPrivate: config.allowPrivateImportHosts, accept, maxBytes }),
		textModel: models.text,
		visionModel: models.vision,
		maxOutputTokens: config.llm.maxOutputTokens
	};
	await store.start();
	return { config, store, proxies, importer };
}

export function appContext(): Promise<AppContext> {
	current ??= create().catch((error) => {
		current = null;
		throw error;
	});
	return current;
}

export async function shutdown(): Promise<void> {
	if (!current) return;
	const context = await current.catch(() => null);
	await context?.store.stop();
}
