import type { BlockList } from 'node:net';
import nodePath from 'node:path';
import { proxyList, trustWarning } from './auth';
import { loadConfig, type AppConfig } from './config';
import { GitRepository, remoteAuthEnvironment } from './git';
import { createModels } from './import/llm';
import { safeFetch } from './import/safe-fetch';
import type { ImportDependencies } from './import';
import { requireOutside } from './secret-file';
import { RecipeStore } from './store';
import { createProductFile, openPicnicConnection, type PicnicConnection, type ProductSources } from './supermarket';
import { openPicnic } from './supermarket/picnic-client';

export interface AppContext extends ProductSources {
	config: AppConfig;
	store: RecipeStore;
	proxies: BlockList | undefined;
	importer: ImportDependencies;
	picnic: PicnicConnection;
}

const cache: { context?: Promise<AppContext> } = {};

async function create(): Promise<AppContext> {
	const config = loadConfig(process.env);
	const warning = trustWarning(config.auth);
	if (warning) console.warn(warning);
	if (config.secrets.dir !== null) requireOutside(config.secrets.dir, config.git.dir);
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
		appAuthor: config.git.committer,
		plansDir: config.plansDir
	});
	const models = createModels(config.llm);
	const fetchPage: ImportDependencies['fetchPage'] = (url, accept, maxBytes) =>
		safeFetch(url, { allowPrivate: config.allowPrivateImportHosts, accept, maxBytes });
	const importer: ImportDependencies = {
		fetchPage,
		textModel: models.text,
		visionModel: models.vision,
		maxOutputTokens: config.llm.maxOutputTokens
	};
	const picnic = await openPicnicConnection(config.secrets, openPicnic);
	await store.start();
	return { config, store, proxies, importer, picnic, productFile: createProductFile(fetchPage) };
}

// A failed start is not cached, so the next request tries again.
async function createOrForget(): Promise<AppContext> {
	try {
		return await create();
	} catch (error) {
		delete cache.context;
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
