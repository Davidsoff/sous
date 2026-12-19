import { render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import Host from '../../test/fixtures/DialogActionsHost.svelte';

function noop() {}

async function open(action: () => Promise<void>, error?: string) {
	const user = userEvent.setup();
	render(Host, { action, error });
	return { user, dialog: await screen.findByRole('dialog', { name: 'Rename the meal' }) };
}

test('cancels without the action, shows why the action failed and clears the message when it runs again', async () => {
	const cancelled = vi.fn(async () => {});
	const first = await open(cancelled);
	await first.user.click(within(first.dialog).getByRole('button', { name: 'Cancel' }));
	await waitFor(() => {
		expect(screen.queryByRole('dialog')).toBeNull();
	});
	expect(cancelled).not.toHaveBeenCalled();

	let finish = noop;
	const action = vi
		.fn<() => Promise<void>>()
		.mockRejectedValueOnce(new Error('The meal name cannot contain @ or :.'))
		.mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve)));
	const { user, dialog } = await open(action, 'Choose a date.');
	expect(within(dialog).getByRole('alert').textContent).toBe('Choose a date.');
	await user.click(within(dialog).getByRole('button', { name: 'Rename' }));
	await waitFor(() => {
		expect(within(dialog).getByRole('alert').textContent).toBe('The meal name cannot contain @ or :.');
	});
	expect(screen.getByRole('dialog', { name: 'Rename the meal' })).toBeTruthy();
	await user.click(within(dialog).getByRole('button', { name: 'Rename' }));
	await waitFor(() => {
		expect(within(dialog).queryByRole('alert')).toBeNull();
	});
	finish();
	await waitFor(() => {
		expect(screen.queryByRole('dialog')).toBeNull();
	});
	expect(action).toHaveBeenCalledTimes(2);
});
