import { beforeEach, expect, test, vi } from 'vitest';

const toast = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock('@ui-sdk/svelte/toast', () => ({ toast }));

const { inBackground } = await import('./background');

beforeEach(() => {
	vi.clearAllMocks();
});

test('shows a failed task as an error toast with the error message', async () => {
	const task = Promise.reject(new Error('The page could not reload'));
	inBackground(task);
	await vi.waitFor(() => {
		expect(toast.error).toHaveBeenCalledWith('Unexpected error', { description: 'The page could not reload' });
	});
});

test('shows nothing when the task succeeds', async () => {
	const task = Promise.resolve('done');
	inBackground(task);
	await task;
	await Promise.resolve();
	expect(toast.error).not.toHaveBeenCalled();
});
