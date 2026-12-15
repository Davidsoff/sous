import { isHttpError } from '@sveltejs/kit';
import { onTestFinished } from 'vitest';
import { seededStore } from '#lib/server/services/test-store.ts';
import type { RecipeStore } from '#lib/server/store.ts';
import { alice, git } from '#lib/server/test-helpers.ts';

export const user = { ...alice, groups: [] };

// The tests give each handler only the parts of the request event that it reads.
export function call<Result>(handler: (event: never) => Result, event: object): Result {
	return handler(event as never);
}

// The JSON body of the response of the handler.
export async function jsonOf(handler: (event: never) => Response | Promise<Response>, event: object): Promise<unknown> {
	const response = await call(handler, event);
	return response.json() as Promise<unknown>;
}

// The status and the message of the error that the handler throws.
export async function refusal(result: Promise<unknown>): Promise<[number, string]> {
	try {
		await result;
	} catch (error) {
		if (isHttpError(error)) return [error.status, error.body.message];
		const { status, message } = error as { status: number; message: string };
		return [status, message];
	}
	throw new Error('The handler did not refuse');
}

export function jsonRequest(body: object, method = 'POST'): Request {
	return new Request('http://sous.test/api', { method, body: JSON.stringify(body) });
}

// The store is removed after the test.
export async function storeWith(files: Record<string, string>): Promise<RecipeStore> {
	const seeded = await seededStore(files);
	onTestFinished(seeded.cleanup);
	return seeded.store;
}

export async function lastCommit(store: RecipeStore): Promise<string> {
	await store.flush();
	return git(store.root, 'log', '-1', '--format=%an|%s').trim();
}
