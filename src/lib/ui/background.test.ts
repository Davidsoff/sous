import { beforeEach, expect, test, vi } from 'vitest';

const toast = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock('@ui-sdk/svelte/toast', () => ({ toast }));

const { inBackground } = await import('./background');

beforeEach(() => {
	vi.clearAllMocks();
});

test('shows a failed task as an error toast with the failure title and the error message', async () => {
	const task = Promise.reject(new Error('The server did not answer'));
	inBackground(task, 'Couldn’t refresh the page');
	await vi.waitFor(() => {
		expect(toast.error).toHaveBeenCalledWith('Couldn’t refresh the page', { description: 'The server did not answer' });
	});
});

test('shows nothing when the task succeeds', async () => {
	const task = Promise.resolve('done');
	inBackground(task, 'Couldn’t refresh the page');
	await task;
	await Promise.resolve();
	expect(toast.error).not.toHaveBeenCalled();
});

test('accepts a handler that started no task', () => {
	expect(() => {
		inBackground(undefined, 'Couldn’t import the shared recipe');
	}).not.toThrow();
	expect(toast.error).not.toHaveBeenCalled();
});
