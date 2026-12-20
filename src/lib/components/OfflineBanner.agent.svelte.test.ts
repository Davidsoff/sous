import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { afterEach, expect, test, vi } from 'vitest';
import OfflineBanner from './OfflineBanner.svelte';

const agent = createAgent();
afterEach(() => vi.restoreAllMocks());

test('an agent reads that the browser is offline, with no control to use, until it reconnects', async () => {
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
	expect(agent.snapshot().filter((entry) => !entry.offPage)).toEqual([]);

	onLine.mockReturnValue(true);
	dispatchEvent(new Event('online'));
	await vi.waitFor(() => {
		expect(status.textContent.trim()).toBe('');
	});
});
