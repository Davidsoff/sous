import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '#lib/server/config.ts';
import { StoreError } from '#lib/server/store.ts';

const context = vi.hoisted(() => ({ appContext: vi.fn(), shutdown: vi.fn() }));
vi.mock('#lib/server/context.ts', () => ({ appContext: context.appContext, shutdown: context.shutdown }));

const { handle, handleError, init } = await import('./hooks.server');

function setApp(env: Record<string, string>) {
	const app = { config: loadConfig(env), proxies: undefined };
	context.appContext.mockResolvedValue(app);
	return app;
}

async function request(path: string, headers: Record<string, string> = {}) {
	type HandleInput = Parameters<typeof handle>[0];
	const event = {
		url: new URL(path, 'http://sous.test'),
		request: new Request(new URL(path, 'http://sous.test'), { headers }),
		getClientAddress: () => '10.0.0.1',
		locals: {} as Record<string, unknown>
	};
	const resolve = vi.fn(async () => new Response('page'));
	const response = await handle({ event, resolve } as unknown as HandleInput);
	return { response, resolve, locals: event.locals };
}

afterEach(() => vi.clearAllMocks());

describe('handle', () => {
	it('returns JSON { message } when an API request is not signed in or its group is not allowed', async () => {
		setApp({});
		const { response, resolve } = await request('/api/recipes');
		expect(response.status).toBe(401);
		expect(response.headers.get('content-type')).toMatch(/^application\/json/v);
		expect(await response.json()).toEqual({ message: 'You are not signed in. Open the app through the sign-in proxy (Authelia).' });
		expect(resolve).not.toHaveBeenCalled();

		setApp({ AUTH_ALLOWED_GROUPS: 'cooks' });
		const refused = await request('/api/shopping', { 'remote-user': 'ann', 'remote-groups': 'guests' });
		expect(refused.response.status).toBe(403);
		expect(await refused.response.json()).toEqual({ message: 'Your account is not in a group allowed to use this app.' });
	});

	it('returns plain text for a page request, also for a path that only starts with /api', async () => {
		setApp({});
		for (const path of ['/', '/recipes/Pasta', '/api', '/apiary']) {
			const { response } = await request(path);
			expect(response.status, path).toBe(401);
			expect(response.headers.get('content-type'), path).toBe('text/plain; charset=utf-8');
			expect(await response.text(), path).toBe('You are not signed in. Open the app through the sign-in proxy (Authelia).');
		}
	});

	it('lets /healthz through without the app or a sign-in', async () => {
		const { response, resolve } = await request('/healthz');
		expect(await response.text()).toBe('page');
		expect(resolve).toHaveBeenCalled();
		expect(context.appContext).not.toHaveBeenCalled();
	});

	it('puts the user and the app on locals when the sign-in is valid', async () => {
		const app = setApp({});
		const { response, locals } = await request('/api/recipes', {
			'remote-user': 'ann',
			'remote-name': 'Ann',
			'remote-email': 'ann@example.test'
		});
		expect(await response.text()).toBe('page');
		const { app: given, user } = locals;
		expect(given).toBe(app);
		expect(user).toMatchObject({ id: 'ann' });
	});
});

describe('handleError', () => {
	type ErrorInput = Parameters<typeof handleError>[0];

	it('maps app errors to their status and message', () => {
		expect(handleError({ kind: 'unknown', error: new StoreError('No such recipe', 404) } as unknown as ErrorInput)).toEqual({
			status: 404,
			message: 'No such recipe'
		});
	});

	it('logs bugs and leaves other kinds to SvelteKit', () => {
		const log = vi.spyOn(console, 'error').mockImplementation(() => {});
		const bug = new Error('boom');
		expect(handleError({ kind: 'unknown', error: bug } as unknown as ErrorInput)).toBeUndefined();
		expect(log).toHaveBeenCalledWith(bug);
		log.mockRestore();
		expect(handleError({ kind: 'not-found', error: new StoreError('x', 404) } as unknown as ErrorInput)).toBeUndefined();
	});
});

// The global Process type has only the `on` overload for 'sveltekit:shutdown'.
interface ShutdownEvents {
	listeners(event: 'sveltekit:shutdown'): ((reason: string) => void)[];
	emit(event: 'sveltekit:shutdown', reason: string): boolean;
	off(event: 'sveltekit:shutdown', listener: (reason: string) => void): unknown;
}

describe('init', () => {
	it('logs a shutdown that fails, so that the reason is in the server log', async () => {
		setApp({});
		const events = process as unknown as ShutdownEvents;
		const before = new Set(events.listeners('sveltekit:shutdown'));
		await init();
		const added = events.listeners('sveltekit:shutdown').filter((listener) => !before.has(listener));
		expect(added).toHaveLength(1);
		const failure = new Error('Sous could not commit Pasta.cook');
		context.shutdown.mockRejectedValue(failure);
		const log = vi.spyOn(console, 'error').mockImplementation(() => {});
		try {
			events.emit('sveltekit:shutdown', 'SIGTERM');
			await vi.waitFor(() => {
				expect(log).toHaveBeenCalledWith('Sous could not shut down cleanly:', failure);
			});
			expect(context.shutdown).toHaveBeenCalledTimes(1);
		} finally {
			log.mockRestore();
			for (const listener of added) events.off('sveltekit:shutdown', listener);
		}
	});
});
