import { randomBytes } from 'node:crypto';
import { existsSync, symlinkSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import nodePath from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import './context';
import { alice, git, remoteWithRecipes, temporaryDirectory } from './test-helpers';

const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
	for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

const warn = () => vi.spyOn(console, 'warn').mockImplementation(() => {});

let copies = 0;

// The module keeps the context in a cache, so each test loads its own copy. The import above loads the other modules
// before the tests, so that their top-level code runs one time, outside any test.
async function contextModule(env: Record<string, string> = {}) {
	const root = temporaryDirectory();
	const remote = remoteWithRecipes(root.dir, { 'Soup.cook': '---\ntitle: Soup\n---\nBoil @water.\n' });
	const settings: Record<string, string> = {
		RECIPES_DIR: nodePath.relative(process.cwd(), nodePath.join(root.dir, 'recipes')),
		GIT_REMOTE_URL: remote,
		AUTH_MODE: 'none',
		AUTH_TRUSTED_PROXIES: '',
		LLM_MODEL: '',
		LLM_VISION_MODEL: '',
		LLM_MAX_OUTPUT_TOKENS: '',
		IMPORT_ALLOW_PRIVATE_HOSTS: '',
		SECRETS_KEY: '',
		SECRETS_DIR: '',
		COMMIT_DELAY_SECONDS: '60',
		...env
	};
	for (const [key, value] of Object.entries(settings)) vi.stubEnv(key, value);
	copies += 1;
	const copy = `./context.ts?copy=${String(copies)}`;
	const module = (await import(/* @vite-ignore */ copy)) as typeof import('./context');
	cleanups.push(async () => {
		await module.shutdown();
		root.cleanup();
	});
	return { ...module, remote };
}

async function pageServer(): Promise<string> {
	const server = createServer((request, response) => {
		response.writeHead(200, { 'content-type': 'text/plain' });
		response.end(`accept: ${request.headers.accept ?? ''}`);
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	cleanups.push(() => {
		return new Promise<void>((resolve) => {
			server.close(() => {
				resolve();
			});
		});
	});
	return `http://127.0.0.1:${String((server.address() as AddressInfo).port)}/page`;
}

describe('app context', () => {
	it('starts the store and the AI models from the environment and keeps one context', async () => {
		const warning = warn();
		const { appContext } = await contextModule({
			LLM_MODEL: 'openai:gpt-text',
			LLM_VISION_MODEL: 'openai:gpt-vision',
			LLM_MAX_OUTPUT_TOKENS: '500'
		});
		const context = await appContext();
		expect(context.store.list().map((recipe) => recipe.title)).toEqual(['Soup']);
		expect(context.config.auth.mode).toBe('none');
		expect(context.proxies).toBeUndefined();
		expect(context.importer).toMatchObject({
			textModel: { modelId: 'gpt-text' },
			visionModel: { modelId: 'gpt-vision' },
			maxOutputTokens: 500
		});
		expect(await appContext()).toBe(context);
		expect(warning).not.toHaveBeenCalled();
	});

	it.each([
		['warns when sign-in headers are trusted from any address', '', [[expect.stringMatching(/^AUTH_TRUSTED_PROXIES is not set,/v)]], false],
		['trusts sign-in headers only from the trusted proxies', '10.0.0.0/8', [], true]
	])('%s', async (_, proxies, warnings, isTrusted) => {
		const warning = warn();
		const { appContext } = await contextModule({ AUTH_MODE: 'forward-auth', AUTH_TRUSTED_PROXIES: proxies });
		const context = await appContext();
		expect(warning.mock.calls).toEqual(warnings);
		expect(context.proxies?.check('10.1.2.3') ?? false).toBe(isTrusted);
	});

	it('fetches import pages on private hosts only when the environment allows it', async () => {
		const url = await pageServer();
		const allowing = await contextModule({ IMPORT_ALLOW_PRIVATE_HOSTS: 'yes' });
		const allowed = await allowing.appContext();
		const page = await allowed.importer.fetchPage(url, 'text/x-test', 1000);
		expect(page.body.toString()).toBe('accept: text/x-test');
		await expect(allowed.importer.fetchPage(url, 'text/x-test', 4)).rejects.toMatchObject({ status: 413 });
		const refusing = await contextModule();
		const refused = await refusing.appContext();
		await expect(refused.importer.fetchPage(url, 'text/x-test', 1000)).rejects.toThrow('private network');
	});

	it('does not start if the folder of the encrypted file is inside the working copy', async () => {
		const key = randomBytes(32).toString('base64');
		const root = temporaryDirectory();
		cleanups.push(root.cleanup);
		const recipes = nodePath.join(root.dir, 'recipes');
		const link = nodePath.join(root.dir, 'link');
		symlinkSync(root.dir, link);
		const inside = [recipes, nodePath.join(recipes, 'config', 'secrets'), nodePath.join(link, 'recipes', '..secrets')];
		for (const secrets of inside) {
			const { appContext } = await contextModule({ RECIPES_DIR: recipes, SECRETS_KEY: key, SECRETS_DIR: secrets });
			await expect(appContext()).rejects.toThrow(
				`SECRETS_DIR must be outside the working copy in RECIPES_DIR, but ${secrets} is inside ${recipes}`
			);
		}
		expect(existsSync(recipes)).toBe(false);
		for (const secrets of [root.dir, nodePath.join(root.dir, 'recipes-secrets')]) {
			const { appContext } = await contextModule({ RECIPES_DIR: recipes, SECRETS_KEY: key, SECRETS_DIR: secrets });
			const { picnic } = await appContext();
			expect(picnic.status()).toEqual({ state: 'disconnected', problem: null, blockedUntil: null });
		}
	});

	it('commits and pushes the pending changes when it shuts down', async () => {
		const { appContext, shutdown, remote } = await contextModule();
		const { store } = await appContext();
		await store.update(alice, (tx) => tx.write('.shopping-list', 'apples\n', 'Add apples'));
		expect(store.syncStatus().pendingChanges).toBe(1);
		await shutdown();
		expect(git(remote, 'log', '-1', '--format=%an|%s', 'main').trim()).toBe('Alice|Add apples');
	});

	it('does nothing when it shuts down before a start', async () => {
		const { shutdown } = await contextModule();
		await expect(shutdown()).resolves.toBeUndefined();
	});

	it('tries again after a failed start', async () => {
		const { appContext, shutdown } = await contextModule({ AUTH_MODE: 'other' });
		const failed = appContext();
		const stopped = shutdown();
		await expect(failed).rejects.toThrow('AUTH_MODE must be "forward-auth" or "none"');
		await expect(stopped).resolves.toBeUndefined();
		vi.stubEnv('AUTH_MODE', 'none');
		const context = await appContext();
		expect(context.store.list()).toHaveLength(1);
	});
});
