import { render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SyncState } from '#lib/ui/shell.ts';
import SyncIndicator from './SyncIndicator.svelte';

const clean: SyncState = { remote: true, lastError: null, pendingChanges: 0, syncing: false };

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('SyncIndicator', () => {
	it('polls the sync status and shows what it finds', async () => {
		const fetch = vi.fn(async () => Response.json(clean));
		vi.stubGlobal('fetch', fetch);
		render(SyncIndicator, { sync: { ...clean, pendingChanges: 2 } });
		expect(screen.getByRole('link', { name: '2 changes pending' })).toBeTruthy();

		await vi.advanceTimersByTimeAsync(5000);
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(fetch).toHaveBeenCalledWith('/api/sync', expect.objectContaining({ method: 'GET' }));
		expect(await screen.findByRole('link', { name: 'Synced' })).toBeTruthy();
		expect(screen.queryByRole('link', { name: '2 changes pending' })).toBeNull();

		await vi.advanceTimersByTimeAsync(59_000);
		expect(fetch).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1000);
		expect(fetch).toHaveBeenCalledTimes(2);
	});

	it('checks when the window gets focus, and shows new page data', async () => {
		const fetch = vi.fn(async () => Response.json({ ...clean, lastError: 'Push rejected' }));
		vi.stubGlobal('fetch', fetch);
		const view = render(SyncIndicator, { sync: clean });
		globalThis.dispatchEvent(new Event('focus'));
		expect(await screen.findByRole('link', { name: 'Sync failed' })).toBeTruthy();

		await view.rerender({ sync: { ...clean, pendingChanges: 1 } });
		expect(screen.getByRole('link', { name: '1 change pending' })).toBeTruthy();
	});

	it('says when the browser is offline, and goes back once it reconnects', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => Response.json(clean))
		);
		const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
		try {
			render(SyncIndicator, { sync: { ...clean, remote: false } });
			const link = screen.getByRole('link', { name: 'Offline' });
			expect(link.dataset.tone).toBe('offline');
			expect(link.title).toBe('Changes can’t be saved until you’re back online.');
			onLine.mockReturnValue(true);
			globalThis.dispatchEvent(new Event('online'));
			await vi.advanceTimersByTimeAsync(0);
			expect(screen.queryByRole('link', { name: 'Offline' })).toBeNull();
		} finally {
			onLine.mockRestore();
		}
	});

	it('stops polling once it is gone', async () => {
		const fetch = vi.fn(async () => Response.json(clean));
		vi.stubGlobal('fetch', fetch);
		const view = render(SyncIndicator, { sync: clean });
		view.unmount();
		await vi.advanceTimersByTimeAsync(120_000);
		globalThis.dispatchEvent(new Event('focus'));
		expect(fetch).not.toHaveBeenCalled();
	});
});
