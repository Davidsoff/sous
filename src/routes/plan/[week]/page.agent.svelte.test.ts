import { render, screen, waitFor } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import Page from './+page.svelte';
import { pageProps } from './test-data';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);

let fetch: ReturnType<typeof vi.fn>;
beforeEach(() => {
	fetch = vi.fn(async () => Response.json({ ok: true }));
	vi.stubGlobal('fetch', fetch);
	kit.refresh.mockClear();
});
afterEach(() => {
	toast.dismiss();
	vi.unstubAllGlobals();
});

let isApprove = false;
const agent = createAgent({ allow: (step) => !step.confirm || isApprove });

function lastBody(): unknown {
	const [, init] = fetch.mock.calls.at(-1) as [string, RequestInit];
	return JSON.parse(typeof init.body === 'string' ? init.body : '');
}

// The first test renders the page cold and runs 5 agent steps: about 1.3 s alone, over 5 s on a loaded machine.
test('an agent can plan a recipe for a day', { timeout: 20_000 }, async () => {
	render(OverlayHost);
	render(Page, pageProps());

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	const labels = entries.map((entry) => entry.label);
	for (const label of [
		'Add meal on Monday',
		'Add meal on Tuesday',
		'Add meal on Sunday',
		'Actions for Pasta on Tuesday',
		'Add this week to shopping list',
		'Previous week',
		'This week',
		'Next week',
		'Dinner servings for this week',
		'Change dinner on Friday'
	]) {
		expect(labels, `${label} is missing from the snapshot`).toContain(label);
	}

	const result = await agent.act({
		steps: [
			{ ref: 'Add meal on Tuesday', action: 'press' },
			{ ref: 'Recipe', action: 'setValue', args: ['Tomato soup'] },
			{ ref: 'Meal', action: 'setValue', args: ['Lunch'] },
			{ ref: 'Servings to cook', action: 'setValue', args: [6] },
			{ ref: 'Add to plan', action: 'press' }
		]
	});
	expect(result.ok, result.error?.message).toBe(true);
	expect(fetch).toHaveBeenCalledWith('/api/plan', expect.objectContaining({ method: 'POST' }));
	expect(lastBody()).toEqual({ action: 'add', date: '2026-12-01', label: 'Lunch', path: 'Soup', quantity: '6%servings' });
	await waitFor(() => {
		expect(kit.refresh).toHaveBeenCalled();
	});
});

test('an agent can move a meal, and removing one needs the person', async () => {
	render(OverlayHost);
	render(Page, pageProps());

	const move = await agent.act({
		steps: [
			{ ref: 'Actions for Pasta on Tuesday', action: 'press', args: ['Move to another day'] },
			{ ref: 'New date', action: 'setValue', args: ['2026-12-04'] },
			{ ref: 'Move meal', action: 'press' }
		]
	});
	expect(move.ok, move.error?.message).toBe(true);
	expect(lastBody()).toEqual({ action: 'move', date: '2026-12-01', meal: 0, entry: 0, toDate: '2026-12-04', toLabel: 'Dinner' });
	await waitFor(() => {
		expect(screen.queryByRole('dialog', { name: 'Move Pasta' })).toBeNull();
	});

	fetch.mockClear();
	const remove = await agent.act({ steps: [{ ref: 'Actions for Bread on Tuesday', action: 'press', args: ['Remove'] }] });
	expect(remove.ok, remove.error?.message).toBe(true);
	const confirm = { steps: [{ ref: 'Remove from plan', action: 'press' }] };
	const refused = await agent.act(confirm);
	expect(refused.ok).toBe(false);
	expect(fetch).not.toHaveBeenCalled();
	isApprove = true;
	const confirmed = await agent.act(confirm);
	expect(confirmed.ok, confirmed.error?.message).toBe(true);
	await waitFor(() => {
		expect(fetch).toHaveBeenCalledTimes(1);
	});
	expect(lastBody()).toEqual({ action: 'remove', date: '2026-12-01', meal: 1, entry: 0 });
});

test('an agent can set the dinner servings for the week and for one day', async () => {
	render(OverlayHost);
	render(Page, pageProps());

	const week = await agent.act({ steps: [{ ref: 'Dinner servings for this week', action: 'setValue', args: [3] }] });
	expect(week.ok, week.error?.message).toBe(true);
	await waitFor(() => {
		expect(lastBody()).toEqual({ action: 'set-dinner-servings', week: '2026-W49', servings: 3 });
	});

	const day = await agent.act({
		steps: [
			{ ref: 'Change dinner on Thursday', action: 'press' },
			{ ref: 'Dinner servings for Thursday', action: 'setValue', args: [6] }
		]
	});
	expect(day.ok, day.error?.message).toBe(true);
	await waitFor(() => {
		expect(lastBody()).toEqual({ action: 'set-dinner-servings', week: '2026-W49', date: '2026-12-03', servings: 6 });
	});

	const reset = await agent.act({
		steps: [
			{ ref: 'Change dinner on Friday', action: 'press' },
			{ ref: "Use the week's servings on Friday", action: 'press' }
		]
	});
	expect(reset.ok, reset.error?.message).toBe(true);
	await waitFor(() => {
		expect(lastBody()).toEqual({ action: 'set-dinner-servings', week: '2026-W49', date: '2026-12-04', servings: null });
	});
});
