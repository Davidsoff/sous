import { render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import OfflineBanner from './OfflineBanner.svelte';

afterEach(() => vi.restoreAllMocks());

describe('OfflineBanner', () => {
	it('stays empty while online, tells the user they are offline, and clears when they reconnect', async () => {
		const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
		render(OfflineBanner);
		const status = screen.getByRole('status');
		expect(status.textContent.trim()).toBe('');
		expect(Object.hasOwn(status.dataset, 'printHide')).toBe(true);

		onLine.mockReturnValue(false);
		dispatchEvent(new Event('offline'));
		await vi.waitFor(() => {
			expect(status.textContent).toContain(
				'You’re offline. Recipes you opened recently still work; changes can’t be saved until you reconnect.'
			);
		});

		onLine.mockReturnValue(true);
		dispatchEvent(new Event('online'));
		await vi.waitFor(() => {
			expect(status.textContent.trim()).toBe('');
		});
	});
});
