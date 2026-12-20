import { render, screen, waitFor } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, beforeEach, expect, test, vi, type Mock } from 'vitest';
import DayDinner from './DayDinner.svelte';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);

let fetch: Mock<(url: string, init: RequestInit) => Promise<Response>>;
beforeEach(() => {
	fetch = vi.fn(async () => Response.json({ ok: true }));
	vi.stubGlobal('fetch', fetch);
});
afterEach(() => {
	toast.dismiss();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

const agent = createAgent({ allow: () => true });

function entries() {
	return agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
}

function show(servings: number | null, isChanged: boolean, weekServings: number | null) {
	render(OverlayHost);
	render(DayDinner, {
		week: '2026-W50',
		day: { date: '2026-12-11', name: 'Friday', meals: [], dinner: { servings, changed: isChanged } },
		weekServings
	});
}

async function openPopover() {
	const opened = await agent.act({ steps: [{ ref: 'Change dinner on Friday', action: 'press' }] });
	expect(opened.ok, opened.error?.message).toBe(true);
	for (const entry of entries()) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	return entries().find((entry) => entry.component === 'popover');
}

async function setServings(servings: number | null) {
	const result = await agent.act({ steps: [{ ref: 'Dinner servings for Friday', action: 'setValue', args: [servings] }] });
	expect(result.ok, result.error?.message).toBe(true);
}

function body(): unknown {
	const [url, init] = fetch.mock.calls.at(-1) ?? [];
	expect(url).toBe('/api/plan');
	return JSON.parse(init?.body as string);
}

test('an agent can reset a changed day to the week default', async () => {
	show(6, true, 3);
	expect(screen.getByText('Dinner for 6 (changed)')).toBeTruthy();
	expect(entries().map((entry) => [entry.component, entry.label])).toEqual([['popover', 'Change dinner on Friday']]);

	const popover = await openPopover();
	expect(popover?.label).toBe('Dinner on Friday');
	expect(popover?.text).toEqual([
		'Dinner on Friday',
		"This day is changed. Without the change it uses the week's 3 servings.",
		'Dinner servings for Friday'
	]);
	expect(entries().map((entry) => [entry.component, entry.label, entry['value']])).toEqual([
		['popover', 'Dinner on Friday', undefined],
		['number-input', 'Dinner servings for Friday', 6],
		['button', "Use the week's servings on Friday", undefined]
	]);

	const reset = await agent.act({ steps: [{ ref: "Use the week's servings on Friday", action: 'press' }] });
	expect(reset.ok, reset.error?.message).toBe(true);
	await waitFor(() => {
		expect(kit.refresh).toHaveBeenCalled();
	});
	expect(body()).toEqual({ action: 'set-dinner-servings', week: '2026-W50', date: '2026-12-11', servings: null });
	expect(await screen.findByText("Dinner on Friday uses the week's 3 servings again")).toBeTruthy();
});

test('an agent can reset a changed day to the recipe servings when the week has no default', async () => {
	show(1, true, null);
	const popover = await openPopover();
	expect(popover?.text?.at(1)).toBe("This day is changed. Without the change it uses each recipe's own servings.");
	expect(entries().at(-1)?.label).toBe('Use recipe servings on Friday');

	await setServings(null);
	await waitFor(() => {
		expect(kit.refresh).toHaveBeenCalled();
	});
	expect(body()).toMatchObject({ servings: null });
	expect(await screen.findByText("Dinner on Friday uses each recipe's own servings again")).toBeTruthy();
});

test('an agent can change the dinner servings of a day, and reads why a change failed', async () => {
	show(3, false, 3);
	expect(screen.getByText('Dinner for 3')).toBeTruthy();
	const popover = await openPopover();
	expect(popover?.text?.at(1)).toBe("This day uses the week's 3 servings.");
	expect(entries().map((entry) => [entry.component, entry.label, entry['value']])).toEqual([
		['popover', 'Dinner on Friday', undefined],
		['number-input', 'Dinner servings for Friday', 3]
	]);

	const more = await agent.act({ steps: [{ ref: 'Dinner servings for Friday', action: 'increment' }] });
	expect(more.ok, more.error?.message).toBe(true);
	await waitFor(() => {
		expect(kit.refresh).toHaveBeenCalled();
	});
	expect(body()).toEqual({ action: 'set-dinner-servings', week: '2026-W50', date: '2026-12-11', servings: 4 });
	expect(await screen.findByText('Dinner on Friday is for 4 servings')).toBeTruthy();

	// A day that is not changed has nothing to reset, so an empty value sends nothing.
	await setServings(null);
	expect(fetch).toHaveBeenCalledTimes(1);

	kit.refresh.mockClear();
	fetch.mockImplementation(async () => Response.json({ message: '2026-12-11 is not in Week 50, 2026' }, { status: 400 }));
	await setServings(5);
	expect(await screen.findByText('Couldn’t change dinner on Friday')).toBeTruthy();
	expect(screen.getByText('2026-12-11 is not in Week 50, 2026')).toBeTruthy();
	expect(kit.refresh).not.toHaveBeenCalled();

	// After the failed change, the day still has 3 servings, so a change back to 3 sends nothing.
	const sent = fetch.mock.calls.length;
	await setServings(3);
	expect(fetch).toHaveBeenCalledTimes(sent);

	const done = await agent.act({ steps: [{ ref: 'Dinner on Friday', action: 'press', args: ['Done'] }] });
	expect(done.ok, done.error?.message).toBe(true);
	await waitFor(() => {
		expect(screen.queryByRole('dialog', { name: 'Dinner on Friday' })).toBeNull();
	});
	expect(entries().find((entry) => entry.component === 'popover')?.label).toBe('Change dinner on Friday');
});
