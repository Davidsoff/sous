import { render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import OfflineBanner from './OfflineBanner.svelte';

afterEach(() => vi.restoreAllMocks());

describe('OfflineBanner', () => {
	it('stays empty while online', () => {
		render(OfflineBanner);
		expect(screen.getByRole('status').textContent?.trim()).toBe('');
	});

	it('tells the user they are offline, and clears when they reconnect', async () => {
		const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
		render(OfflineBanner);
		const status = screen.getByRole('status');
		expect(status.textContent).toContain(
			'You’re offline. Recipes you opened recently still work; changes can’t be saved until you reconnect.'
		);
		expect(status.hasAttribute('data-print-hide')).toBe(true);

		onLine.mockReturnValue(true);
		window.dispatchEvent(new Event('online'));
		await vi.waitFor(() => expect(status.textContent?.trim()).toBe(''));

		onLine.mockReturnValue(false);
		window.dispatchEvent(new Event('offline'));
		expect(await screen.findByText(/You’re offline/)).toBeTruthy();
	});
});
