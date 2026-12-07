import { beforeEach, describe, expect, it, vi } from 'vitest';

const navigation = vi.hoisted(() => {
	return {
		goto: vi.fn(async () => {}),
		invalidate: vi.fn(async () => {}),
		invalidateAll: vi.fn(async () => {})
	};
});
vi.mock('$app/navigation', () => navigation);

const { navigate, refresh, refreshSync } = await import('./kit');

describe('kit', () => {
	beforeEach(() => vi.clearAllMocks());

	it('navigates with goto and passes the options through', async () => {
		await navigate('/plan', { replaceState: true });
		expect(navigation.goto).toHaveBeenCalledExactlyOnceWith('/plan', { replaceState: true });
		await navigate('/shopping');
		expect(navigation.goto).toHaveBeenLastCalledWith('/shopping', undefined);
	});

	it('returns what goto returns', async () => {
		const done = Promise.resolve();
		navigation.goto.mockReturnValueOnce(done);
		expect(navigate('/')).toBe(done);
	});

	it('refreshes every load function', async () => {
		const done = Promise.resolve();
		navigation.invalidateAll.mockReturnValueOnce(done);
		expect(refresh()).toBe(done);
		expect(navigation.invalidateAll).toHaveBeenCalledOnce();
		expect(navigation.invalidate).not.toHaveBeenCalled();
	});

	it('refreshes only the loads that depend on the sync status', async () => {
		const done = Promise.resolve();
		navigation.invalidate.mockReturnValueOnce(done);
		expect(refreshSync()).toBe(done);
		expect(navigation.invalidate).toHaveBeenCalledExactlyOnceWith('sous:sync');
		expect(navigation.invalidateAll).not.toHaveBeenCalled();
	});
});
