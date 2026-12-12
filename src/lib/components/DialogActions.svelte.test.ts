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

test('runs the action and closes the dialog when it succeeds', async () => {
	const action = vi.fn(async () => {});
	const { user, dialog } = await open(action);
	expect(within(dialog).queryByRole('alert')).toBeNull();
	await user.click(within(dialog).getByRole('button', { name: 'Rename' }));
	expect(action).toHaveBeenCalledTimes(1);
	await waitFor(() => {
		expect(screen.queryByRole('dialog')).toBeNull();
	});
});

test('shows why the action failed and keeps the dialog open', async () => {
	const action = vi.fn(async () => {
		throw new Error('The meal name cannot contain @ or :.');
	});
	const { user, dialog } = await open(action);
	await user.click(within(dialog).getByRole('button', { name: 'Rename' }));
	const alert = await within(dialog).findByRole('alert');
	expect(alert.textContent).toBe('The meal name cannot contain @ or :.');
	expect(screen.getByRole('dialog', { name: 'Rename the meal' })).toBeTruthy();
});

test('clears an earlier message when the action runs again', async () => {
	let finish = noop;
	const action = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
	const { user, dialog } = await open(action, 'Choose a date.');
	expect(within(dialog).getByRole('alert').textContent).toBe('Choose a date.');
	await user.click(within(dialog).getByRole('button', { name: 'Rename' }));
	await waitFor(() => {
		expect(within(dialog).queryByRole('alert')).toBeNull();
	});
	finish();
	await waitFor(() => {
		expect(screen.queryByRole('dialog')).toBeNull();
	});
});

test('cancels without the action', async () => {
	const action = vi.fn(async () => {});
	const { user, dialog } = await open(action);
	await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
	await waitFor(() => {
		expect(screen.queryByRole('dialog')).toBeNull();
	});
	expect(action).not.toHaveBeenCalled();
});
