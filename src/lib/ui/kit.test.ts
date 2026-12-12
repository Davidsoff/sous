import { beforeEach, describe, expect, it, vi } from 'vitest';

const navigation = vi.hoisted(() => {
	return {
		goto: vi.fn(async () => {}),
		invalidate: vi.fn(async () => {}),
		refreshAll: vi.fn(async () => {})
	};
});
vi.mock('$app/navigation', () => navigation);

const { navigate, refresh, refreshSync } = await import('./kit');

describe('kit', () => {
	beforeEach(() => vi.clearAllMocks());

	it('navigates with goto and passes the options through', async () => {
		await navigate('/plan', { replace: true });
		expect(navigation.goto).toHaveBeenCalledExactlyOnceWith('/plan', { replace: true });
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
		navigation.refreshAll.mockReturnValueOnce(done);
		expect(refresh()).toBe(done);
		expect(navigation.refreshAll).toHaveBeenCalledOnce();
		expect(navigation.invalidate).not.toHaveBeenCalled();
	});

	it('refreshes only the loads that depend on the sync status', async () => {
		const done = Promise.resolve();
		navigation.invalidate.mockReturnValueOnce(done);
		expect(refreshSync()).toBe(done);
		expect(navigation.invalidate).toHaveBeenCalledExactlyOnceWith('sous:sync');
		expect(navigation.refreshAll).not.toHaveBeenCalled();
	});
});
