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

// On a phone each state shows only its icon, except a failed sync, so each state needs an icon of its own.
const icon = (link: HTMLElement) => link.querySelector('svg')?.dataset['icon'];

describe('SyncIndicator', () => {
	it('polls the sync status and checks on focus, shows what it finds, the new page data and the offline state, and stops once it is gone', async () => {
		const fetch = vi.fn(async () => Response.json(clean));
		vi.stubGlobal('fetch', fetch);
		const view = render(SyncIndicator, { sync: { ...clean, pendingChanges: 2 } });
		const pending = screen.getByRole('link', { name: '2 changes pending' });
		expect(pending.getAttribute('href')).toBe('/settings');
		expect(pending.getAttribute('title')).toBe('Your latest edits will be pushed shortly.');
		expect(pending.dataset['tone']).toBe('pending');
		expect(icon(pending)).toBe('timer');

		await vi.advanceTimersByTimeAsync(5000);
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(fetch).toHaveBeenCalledWith('/api/sync', expect.objectContaining({ method: 'GET' }));
		const synced = await screen.findByRole('link', { name: 'Synced' });
		expect(synced.getAttribute('title')).toBeNull();
		expect(icon(synced)).toBe('check');
		expect(screen.queryByRole('link', { name: '2 changes pending' })).toBeNull();

		await vi.advanceTimersByTimeAsync(59_000);
		expect(fetch).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1000);
		expect(fetch).toHaveBeenCalledTimes(2);

		fetch.mockImplementation(async () => Response.json({ ...clean, lastError: 'Push rejected' }));
		dispatchEvent(new Event('focus'));
		const failed = await screen.findByRole('link', { name: 'Sync failed' });
		expect(failed.getAttribute('title')).toBe('Push rejected');
		expect(failed.dataset['tone']).toBe('error');
		expect(icon(failed)).toBe('alert');

		await view.rerender({ sync: { ...clean, syncing: true } });
		expect(icon(screen.getByRole('link', { name: 'Syncing…' }))).toBe('sync');
		await view.rerender({ sync: { ...clean, pendingChanges: 1 } });
		expect(screen.getByRole('link', { name: '1 change pending' })).toBeTruthy();
		await view.rerender({ sync: { ...clean, remote: false } });
		expect(screen.queryByRole('link')).toBeNull();

		const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
		dispatchEvent(new Event('offline'));
		const offline = await screen.findByRole('link', { name: 'Offline' });
		expect(offline.dataset['tone']).toBe('offline');
		expect(icon(offline)).toBe('offline');
		expect(offline.title).toBe('Changes can’t be saved until you’re back online.');
		onLine.mockReturnValue(true);
		dispatchEvent(new Event('online'));
		await vi.advanceTimersByTimeAsync(0);
		expect(screen.queryByRole('link', { name: 'Offline' })).toBeNull();
		onLine.mockRestore();

		const calls = fetch.mock.calls.length;
		view.unmount();
		await vi.advanceTimersByTimeAsync(120_000);
		dispatchEvent(new Event('focus'));
		expect(fetch).toHaveBeenCalledTimes(calls);
	});
});
