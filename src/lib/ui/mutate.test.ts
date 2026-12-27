import { beforeEach, describe, expect, test, vi } from 'vitest';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('@ui-sdk/svelte/toast', () => ({ toast }));
vi.mock('#lib/ui/kit.ts', () => kit);

const { mutate, refreshOnStatus } = await import('./mutate');
const { ApiError } = await import('./api');

beforeEach(() => {
	vi.clearAllMocks();
});

test('refreshOnStatus loads the page data again for a status in the list only, and gives the error', async () => {
	expect(await refreshOnStatus([503], async () => 'done')).toBe('done');
	for (const error of [new ApiError('Broken', 500), new Error('Bug')]) {
		await expect(refreshOnStatus([503], () => Promise.reject(error))).rejects.toBe(error);
	}
	expect(kit.refresh).not.toHaveBeenCalled();
	const blocked = new ApiError('Blocked', 503);
	await expect(refreshOnStatus([409, 503], () => Promise.reject(blocked))).rejects.toBe(blocked);
	expect(kit.refresh).toHaveBeenCalledTimes(1);
	const reload = vi.fn(async () => {});
	await expect(refreshOnStatus([503], () => Promise.reject(blocked), reload)).rejects.toBe(blocked);
	expect(reload).toHaveBeenCalledTimes(1);
	expect(kit.refresh).toHaveBeenCalledTimes(1);
});

describe('mutate', () => {
	test('shows the success toast, refreshes and returns true', async () => {
		const request = vi.fn(async () => 'done');
		expect(await mutate(request, { failure: 'Couldn’t save', success: 'Saved' })).toBe(true);
		expect(request).toHaveBeenCalledTimes(1);
		expect(toast.success).toHaveBeenCalledWith('Saved', undefined);
		expect(toast.error).not.toHaveBeenCalled();
		expect(kit.refresh).toHaveBeenCalledTimes(1);
	});

	test('skips the success toast when there is no message', async () => {
		expect(await mutate(async () => null, { failure: 'Couldn’t save' })).toBe(true);
		expect(await mutate(async () => null, { failure: 'Couldn’t save', success: () => '' })).toBe(true);
		expect(toast.success).not.toHaveBeenCalled();
		expect(kit.refresh).toHaveBeenCalledTimes(2);
	});

	test('shows the failure with the error as its description and returns false', async () => {
		const after = vi.fn();
		const isFailed = await mutate(
			async () => {
				throw new Error('Disk full');
			},
			{ failure: 'Couldn’t save', success: 'Saved', after }
		);
		expect(isFailed).toBe(false);
		expect(toast.error).toHaveBeenCalledWith('Couldn’t save', { description: 'Disk full' });
		expect(toast.success).not.toHaveBeenCalled();
		expect(after).not.toHaveBeenCalled();
		expect(kit.refresh).not.toHaveBeenCalled();
	});
});
