import { render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { createDialogController } from '@ui-sdk/svelte/dialog';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import MoveMealDialog, { type MovePayload } from './MoveMealDialog.svelte';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);

let fetch: ReturnType<typeof vi.fn>;
beforeEach(() => {
	fetch = vi.fn(async () => Response.json({ message: 'That meal is no longer planned' }, { status: 404 }));
	vi.stubGlobal('fetch', fetch);
	kit.refresh.mockClear();
});
afterEach(() => {
	toast.dismiss();
	vi.unstubAllGlobals();
});

test('refuses a meal name the menu file cannot keep, before it calls the server', async () => {
	const user = userEvent.setup();
	const controller = createDialogController<MovePayload>();
	render(MoveMealDialog, { controller, labels: ['Lunch', 'Dinner'] });
	const closed = controller.open({ payload: { ref: { date: '2026-12-03', meal: 0, entry: 0 }, title: 'Leftovers', label: '-- late' } });

	const dialog = await screen.findByRole('dialog', { name: 'Move Leftovers' });
	await user.click(within(dialog).getByRole('button', { name: 'Move meal' }));
	await waitFor(() => {
		expect(within(dialog).getByRole('alert').textContent).toBe('The meal name cannot start with = or -.');
	});
	expect(fetch).not.toHaveBeenCalled();
	await user.keyboard('{Escape}');
	expect(await closed).toMatchObject({ reason: 'escape-key' });
});

test('keeps a custom meal label, waits for the whole date, shows why a move failed and moves the meal', async () => {
	const user = userEvent.setup();
	render(OverlayHost);
	const controller = createDialogController<MovePayload>();
	render(MoveMealDialog, { controller, labels: ['Lunch', 'Dinner'] });
	const closed = controller.open({ payload: { ref: { date: '2026-12-03', meal: 2, entry: 1 }, title: 'Leftovers', label: 'Picnic' } });

	const dialog = within(await screen.findByRole('dialog', { name: 'Move Leftovers' }));
	expect(dialog.getByText('Planned on Thursday 3 Dec.')).toBeTruthy();
	expect(dialog.getByRole<HTMLInputElement>('textbox', { name: 'Meal name' }).value).toBe('Picnic');
	const day = dialog.getByRole('spinbutton', { name: 'day' });
	await user.click(day);
	await user.keyboard('{Backspace}{Backspace}');
	await user.click(dialog.getByRole('button', { name: 'Move meal' }));
	expect(await dialog.findByText('Enter the whole date to move it to.')).toBeTruthy();
	expect(fetch).not.toHaveBeenCalled();

	await user.click(day);
	await user.keyboard('04');
	await user.click(dialog.getByRole('button', { name: 'Move meal' }));
	await waitFor(() => {
		expect(dialog.getByRole('alert').textContent).toBe('That meal is no longer planned');
	});
	expect(kit.refresh).not.toHaveBeenCalled();
	expect(screen.getByRole('dialog', { name: 'Move Leftovers' })).toBeTruthy();

	fetch.mockImplementation(async () => Response.json({ ok: true }));
	await user.click(dialog.getByRole('button', { name: 'Move meal' }));
	expect(await screen.findByText('Moved Leftovers to Friday 4 Dec')).toBeTruthy();
	expect(kit.refresh).toHaveBeenCalled();
	const [, init] = fetch.mock.calls.at(-1) as [string, RequestInit];
	expect(JSON.parse(init.body as string)).toEqual({
		action: 'move',
		date: '2026-12-03',
		meal: 2,
		entry: 1,
		toDate: '2026-12-04',
		toLabel: 'Picnic'
	});
	expect(await closed).toMatchObject({ reason: 'action' });
});

test('moves nothing when it opens without a meal', async () => {
	const user = userEvent.setup();
	const controller = createDialogController<MovePayload>();
	render(MoveMealDialog, { controller, labels: ['Dinner'] });
	const closed = controller.open();
	const dialog = await screen.findByRole('dialog', { name: 'Move meal' });
	expect(dialog.getAttribute('aria-describedby')).toBeNull();
	await user.click(within(dialog).getByRole('button', { name: 'Move meal' }));
	await waitFor(() => {
		expect(screen.queryByRole('dialog')).toBeNull();
	});
	expect(fetch).not.toHaveBeenCalled();
	await closed;
});
