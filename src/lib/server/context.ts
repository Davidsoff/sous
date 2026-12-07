import type { BlockList } from 'node:net';
import nodePath from 'node:path';
import { proxyList, trustWarning } from './auth';
import { loadConfig, type AppConfig } from './config';
import { GitRepository, remoteAuthEnvironment } from './git';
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

const cache: { context: Promise<AppContext> | null } = { context: null };

async function create(): Promise<AppContext> {
	const config = loadConfig(process.env);
	const warning = trustWarning(config.auth);
	if (warning) console.warn(warning);
	const proxies = config.auth.trustedProxies.length > 0 ? proxyList(config.auth.trustedProxies) : undefined;
	const repository = new GitRepository({
		dir: nodePath.resolve(config.git.dir),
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

// A failed start is not cached, so the next request tries again.
async function createOrForget(): Promise<AppContext> {
	try {
		return await create();
	} catch (error) {
		cache.context = null;
		throw error;
	}
}

export function appContext(): Promise<AppContext> {
	cache.context ??= createOrForget();
	return cache.context;
}

export async function shutdown(): Promise<void> {
	if (!cache.context) return;
	let context: AppContext;
	try {
		context = await cache.context;
	} catch {
		return;
	}
	await context.store.stop();
}
