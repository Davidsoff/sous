import type { BlockList } from 'node:net';
import { resolve } from 'node:path';
import { proxyList } from './auth';
import { loadConfig, type AppConfig } from './config';
import { GitRepo, remoteAuthEnv } from './git';
import { createModels } from './import/llm';
import { safeFetch } from './import/safe-fetch';
import type { ImportDeps } from './import';
import { RecipeStore } from './store';

export interface AppContext {
	config: AppConfig;
	store: RecipeStore;
	proxies: BlockList | undefined;
	importer: ImportDeps;
}

let current: Promise<AppContext> | null = null;

async function create(): Promise<AppContext> {
	const config = loadConfig(process.env);
	const proxies = config.auth.trustedProxies.length ? proxyList(config.auth.trustedProxies) : undefined;
	const repo = new GitRepo({
		dir: resolve(config.git.dir),
		remote: config.git.remote,
		branch: config.git.branch,
		committer: config.git.committer,
		env: remoteAuthEnv(config.git)
	});
	const store = new RecipeStore(repo, {
		commitDelayMs: config.commitDelayMs,
		syncDelayMs: config.syncDelayMs,
		syncIntervalMs: config.syncIntervalMs,
		appAuthor: config.git.committer
	});
	const models = createModels(config.llm);
	const importer: ImportDeps = {
		fetchPage: (url, accept, maxBytes) => safeFetch(url, { allowPrivate: config.allowPrivateImportHosts, accept, maxBytes }),
		textModel: models.text,
		visionModel: models.vision,
		maxOutputTokens: config.llm.maxOutputTokens
	};
	await store.start();
	return { config, store, proxies, importer };
}

/** The app's one store and configuration, started on first use. */
export function appContext(): Promise<AppContext> {
	current ??= create().catch((error) => {
		current = null;
		throw error;
	});
	return current;
}

/** Commits and pushes anything pending before the process exits. */
export async function shutdown(): Promise<void> {
	if (!current) return;
	const context = await current.catch(() => null);
	await context?.store.stop();
}
