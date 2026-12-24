import { render, screen, waitFor } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, expect, test, vi } from 'vitest';
import ToastHost from './ToastHost.svelte';

const agent = createAgent({ allow: () => true });
afterEach(() => {
	toast.dismiss();
});

test('an agent reads each toast and uses its action, and the icon tells the type without a color', async () => {
	const onAction = vi.fn();
	render(ToastHost);

	toast.error('Couldn’t save the aisles', { description: 'The repository is read-only.', action: { label: 'Try again', onAction } });
	const failure = await screen.findByText('Couldn’t save the aisles');
	expect(screen.getByText('The repository is read-only.')).toBeTruthy();
	expect(failure.closest('li')?.querySelector('svg')?.dataset['icon']).toBe('alert');
	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	const result = await agent.act({ steps: [{ ref: 'Try again', action: 'press' }] });
	expect(result.ok, result.error?.message).toBe(true);
	expect(onAction).toHaveBeenCalledOnce();

	const icons = [
		['success', 'check'],
		['warning', 'alert'],
		['info', 'info'],
		['default', undefined]
	] as const;
	for (const [type, icon] of icons) {
		toast(`A ${type} toast`, { type });
		const title = await screen.findByText(`A ${type} toast`);
		expect(title.closest('li')?.querySelector('svg')?.dataset['icon']).toBe(icon);
		toast.dismiss();
		await waitFor(() => {
			expect(screen.queryByText(`A ${type} toast`)).toBeNull();
		});
	}
});
