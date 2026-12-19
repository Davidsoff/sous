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
	it('polls the sync status and checks on focus, shows what it finds and the new page data, and stops once it is gone', async () => {
		const fetch = vi.fn(async () => Response.json(clean));
		vi.stubGlobal('fetch', fetch);
		const view = render(SyncIndicator, { sync: { ...clean, pendingChanges: 2 } });
		const pending = screen.getByRole('link', { name: '2 changes pending' });
		expect(pending.getAttribute('href')).toBe('/settings');
		expect(pending.getAttribute('title')).toBe('Your latest edits will be committed and pushed shortly.');
		expect(pending.dataset.tone).toBe('pending');

		await vi.advanceTimersByTimeAsync(5000);
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(fetch).toHaveBeenCalledWith('/api/sync', expect.objectContaining({ method: 'GET' }));
		expect((await screen.findByRole('link', { name: 'Synced' })).getAttribute('title')).toBeNull();
		expect(screen.queryByRole('link', { name: '2 changes pending' })).toBeNull();

		await vi.advanceTimersByTimeAsync(59_000);
		expect(fetch).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1000);
		expect(fetch).toHaveBeenCalledTimes(2);

		fetch.mockImplementation(async () => Response.json({ ...clean, lastError: 'Push rejected' }));
		dispatchEvent(new Event('focus'));
		const failed = await screen.findByRole('link', { name: 'Sync failed' });
		expect(failed.getAttribute('title')).toBe('Push rejected');
		expect(failed.dataset.tone).toBe('error');

		await view.rerender({ sync: { ...clean, pendingChanges: 1 } });
		expect(screen.getByRole('link', { name: '1 change pending' })).toBeTruthy();
		await view.rerender({ sync: { ...clean, remote: false } });
		expect(screen.queryByRole('link')).toBeNull();

		const calls = fetch.mock.calls.length;
		view.unmount();
		await vi.advanceTimersByTimeAsync(120_000);
		dispatchEvent(new Event('focus'));
		expect(fetch).toHaveBeenCalledTimes(calls);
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
			dispatchEvent(new Event('online'));
			await vi.advanceTimersByTimeAsync(0);
			expect(screen.queryByRole('link', { name: 'Offline' })).toBeNull();
		} finally {
			onLine.mockRestore();
		}
	});
});
