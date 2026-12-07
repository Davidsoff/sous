import { beforeEach, describe, expect, test, vi } from 'vitest';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('@ui-sdk/svelte/toast', () => ({ toast }));
vi.mock('#lib/ui/kit.ts', () => kit);

const { mutate } = await import('./mutate');

beforeEach(() => {
	vi.clearAllMocks();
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

	test('passes the toast options and builds the message from the result', async () => {
		const action = { label: 'Open', href: '/x' };
		await mutate(async () => 3, { failure: 'Couldn’t count', success: (n) => `Counted ${String(n)}`, successToast: { action } });
		expect(toast.success).toHaveBeenCalledWith('Counted 3', { action });
	});

	test('skips the success toast when there is no message', async () => {
		expect(await mutate(async () => null, { failure: 'Couldn’t save' })).toBe(true);
		expect(await mutate(async () => null, { failure: 'Couldn’t save', success: () => '' })).toBe(true);
		expect(toast.success).not.toHaveBeenCalled();
		expect(kit.refresh).toHaveBeenCalledTimes(2);
	});

	test('runs after with the result instead of refresh, and waits for it', async () => {
		let isDone = false;
		const after = vi.fn(async () => {
			await Promise.resolve();
			isDone = true;
		});
		await mutate(async () => 'value', { failure: 'Couldn’t save', after });
		expect(after).toHaveBeenCalledWith('value');
		expect(isDone).toBe(true);
		expect(kit.refresh).not.toHaveBeenCalled();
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

	test('describes a thrown value that is not an Error', async () => {
		await mutate(
			async () => {
				// eslint-disable-next-line @typescript-eslint/only-throw-error -- the test checks a thrown value that is not an Error
				throw 'offline';
			},
			{ failure: 'Couldn’t sync' }
		);
		expect(toast.error).toHaveBeenCalledWith('Couldn’t sync', { description: 'offline' });
	});
});
