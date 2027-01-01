import { render, screen, waitFor } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { createDialogController } from '@ui-sdk/svelte/dialog';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, expect, test, vi } from 'vitest';
import MoveMealDialog, { type MovePayload } from './MoveMealDialog.svelte';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);
afterEach(() => {
	toast.dismiss();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

const agent = createAgent({ allow: () => true });

function entries() {
	return agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
}

function dialogText() {
	return entries()
		.find((entry) => entry.component === 'dialog')
		?.text?.at(-1);
}

function pressMove(dialog: string) {
	return agent.act({ steps: [{ ref: dialog, action: 'press', args: ['Move dish'] }] });
}

function setValue(ref: string, value: string) {
	return agent.act({ steps: [{ ref, action: 'setValue', args: [value] }] });
}

test('an agent can move a meal to another day, and reads why a move failed', async () => {
	const fetch = vi.fn(async () => Response.json({ message: 'That dish is no longer planned' }, { status: 404 }));
	vi.stubGlobal('fetch', fetch);
	render(OverlayHost);
	const controller = createDialogController<MovePayload>();
	render(MoveMealDialog, { controller, labels: ['Lunch', 'Dinner'] });
	const closed = controller.open({
		payload: { ref: '2026-12-03.leftovers', date: '2026-12-03', title: 'Leftovers', label: 'Picnic', servings: null, recipeServings: null }
	});
	await screen.findByRole('dialog', { name: 'Move Leftovers' });

	for (const entry of entries()) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	expect(entries().map((entry) => [entry.component, entry.label, entry['value']])).toEqual([
		['dialog', 'Move Leftovers', undefined],
		['date-input', 'New date', '2026-12-03'],
		['select', 'Meal', 'custom'],
		['input', 'Meal name', 'Picnic']
	]);
	expect(entries().at(0)?.text?.slice(0, 2)).toEqual(['Move Leftovers', 'Planned on Thursday 3 Dec.']);

	const noDate = await agent.act({
		steps: [
			{ ref: 'New date', action: 'clear' },
			{ ref: 'Move Leftovers', action: 'press', args: ['Move dish'] }
		]
	});
	expect(noDate.ok, noDate.error?.message).toBe(true);
	expect(dialogText()).toBe('New date Meal Meal name Enter the whole date to move it to.');
	const badName = await agent.act({
		steps: [
			{ ref: 'New date', action: 'setValue', args: ['2026-12-04'] },
			{ ref: 'Meal name', action: 'setValue', args: ['-- late'] },
			{ ref: 'Move Leftovers', action: 'press', args: ['Move dish'] }
		]
	});
	expect(badName.ok, badName.error?.message).toBe(true);
	// The meal name field and the dialog footer both show the problem.
	expect(dialogText()).toBe('New date Meal Meal name The meal name cannot start with = or -. The meal name cannot start with = or -.');
	expect(fetch).not.toHaveBeenCalled();

	const gone = await agent.act({
		steps: [
			{ ref: 'Meal name', action: 'setValue', args: ['Picnic'] },
			{ ref: 'Move Leftovers', action: 'press', args: ['Move dish'] }
		]
	});
	expect(gone.ok, gone.error?.message).toBe(true);
	await waitFor(() => {
		expect(dialogText()).toBe('New date Meal Meal name That dish is no longer planned');
	});
	// The page behind the dialog loads the current plan.
	expect(kit.refresh).toHaveBeenCalledTimes(1);

	fetch.mockResolvedValue(Response.json({ ok: true }));
	const moved = await pressMove('Move Leftovers');
	expect(moved.ok, moved.error?.message).toBe(true);
	expect(await screen.findByText('Moved Leftovers to Friday 4 Dec')).toBeTruthy();
	expect(kit.refresh).toHaveBeenCalledTimes(2);
	const [, init] = fetch.mock.calls.at(-1) as unknown as [string, RequestInit];
	expect(JSON.parse(init.body as string)).toEqual({
		action: 'move',
		ref: '2026-12-03.leftovers',
		toDate: '2026-12-04',
		toLabel: 'Picnic'
	});
	expect(await closed).toMatchObject({ reason: 'action' });
});

test('an agent moves nothing when the dialog opens without a meal', async () => {
	const fetch = vi.fn();
	vi.stubGlobal('fetch', fetch);
	const controller = createDialogController<MovePayload>();
	render(MoveMealDialog, { controller, labels: ['Dinner'] });
	const closed = controller.open();
	const dialog = await screen.findByRole('dialog', { name: 'Move dish' });
	expect(dialog.getAttribute('aria-describedby')).toBeNull();
	expect(entries().map((entry) => [entry.label, entry['value']])).toEqual([
		['Move dish', undefined],
		['New date', null],
		['Meal', 'Dinner']
	]);

	const result = await pressMove('Move dish');
	expect(result.ok, result.error?.message).toBe(true);
	expect(await closed).toMatchObject({ reason: 'action' });
	expect(fetch).not.toHaveBeenCalled();
});

test('an agent reads when a move to a dinner sets the servings of that dinner', async () => {
	const answers = new Map([
		['2026-12-04', null],
		['2026-12-08', 4]
	]);
	const fetch = vi.fn(async (url: string) => {
		const days = Array.from(answers, ([date, servings]) => ({ date, dinner: { servings } }));
		return Response.json(url === '/api/plan' ? { ok: true } : { days, problem: null });
	});
	vi.stubGlobal('fetch', fetch);
	const controller = createDialogController<MovePayload>();
	render(MoveMealDialog, { controller, labels: ['Lunch', 'Dinner'] });
	const soup = { ref: 'soup', date: '2026-12-04', title: 'Soup', label: 'Lunch', servings: 6, recipeServings: 4 };
	const closed = controller.open({ payload: soup });
	await screen.findByRole('dialog', { name: 'Move Soup' });
	expect(fetch).not.toHaveBeenCalled();

	await setValue('Meal', 'Dinner');
	expect(await screen.findByText('This sets dinner on Friday to 6 servings, for each dish.')).toBeTruthy();
	await setValue('New date', '2026-12-08');
	expect(await screen.findByText('Dinner on Tuesday is for 4 servings. Change it on the day in the plan.')).toBeTruthy();
	expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/api/plan/2026-W49', '/api/plan/2026-W50']);
	await pressMove('Move Soup');
	await closed;

	// The dinner servings can change while the dialog is closed.
	answers.set('2026-12-08', 2);
	const closedAgain = controller.open({ payload: { ...soup, date: '2026-12-08', label: 'Dinner' } });
	expect(await screen.findByText('Dinner on Tuesday is for 2 servings. Change it on the day in the plan.')).toBeTruthy();
	fetch.mockResolvedValueOnce(Response.json({ message: 'The disk is full' }, { status: 500 }));
	await setValue('New date', '2026-12-04');
	const alert = await screen.findByRole('alert', { name: 'Couldn’t read the dinner servings on Friday' });
	expect(alert.textContent).toContain('The disk is full');
	controller.close();
	await closedAgain;
});

test('an agent reads nothing about dinner servings when it moves a dish that does not have them', async () => {
	const fetch = vi.fn();
	vi.stubGlobal('fetch', fetch);
	const controller = createDialogController<MovePayload>();
	render(MoveMealDialog, { controller, labels: ['Dinner'] });
	const bread = { ref: 'bread', date: '2026-12-04', title: 'Bread', label: 'Dinner', servings: null, recipeServings: null };
	const closed = controller.open({ payload: bread });
	await screen.findByRole('dialog', { name: 'Move Bread' });
	expect(dialogText()).toBe('New date Meal');
	expect(fetch).not.toHaveBeenCalled();
	controller.close();
	await closed;
});
