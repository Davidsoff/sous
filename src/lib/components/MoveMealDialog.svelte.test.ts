import { render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { createDialogController } from '@ui-sdk/svelte/dialog';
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

test('keeps a custom meal label and shows why a move failed', async () => {
	const user = userEvent.setup();
	const controller = createDialogController<MovePayload>();
	render(MoveMealDialog, { controller, labels: ['Lunch', 'Dinner'] });
	const closed = controller.open({ payload: { ref: { date: '2026-12-03', meal: 2, entry: 1 }, title: 'Leftovers', label: 'Picnic' } });

	const dialog = await screen.findByRole('dialog', { name: 'Move Leftovers' });
	expect(within(dialog).getByText('Planned on Thursday 3 Dec.')).toBeTruthy();
	expect(within(dialog).getByRole<HTMLInputElement>('textbox', { name: 'Meal name' }).value).toBe('Picnic');
	await user.click(within(dialog).getByRole('button', { name: 'Move meal' }));

	await waitFor(() => {
		expect(within(dialog).getByRole('alert').textContent).toBe('That meal is no longer planned');
	});
	const [, init] = fetch.mock.calls[0] as [string, RequestInit];
	expect(JSON.parse(init.body as string)).toEqual({
		action: 'move',
		date: '2026-12-03',
		meal: 2,
		entry: 1,
		toDate: '2026-12-03',
		toLabel: 'Picnic'
	});
	expect(kit.refresh).not.toHaveBeenCalled();
	expect(screen.getByRole('dialog', { name: 'Move Leftovers' })).toBeTruthy();
	await user.keyboard('{Escape}');
	expect(await closed).toMatchObject({ reason: 'escape-key' });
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
