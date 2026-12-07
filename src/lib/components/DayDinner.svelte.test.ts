import { render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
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
	kit.refresh.mockClear();
});
afterEach(() => {
	toast.dismiss();
	vi.unstubAllGlobals();
});

function day(servings: number | null, isChanged: boolean) {
	return { date: '2026-12-11', name: 'Friday', meals: [], dinner: { servings, changed: isChanged } };
}

async function open(servings: number | null, isChanged: boolean, weekServings: number | null) {
	const user = userEvent.setup();
	render(OverlayHost);
	render(DayDinner, { week: '2026-W50', day: day(servings, isChanged), weekServings });
	await user.click(screen.getByRole('button', { name: 'Change dinner on Friday' }));
	return { user, popover: await screen.findByRole('dialog', { name: 'Dinner on Friday' }) };
}

function body(): unknown {
	const [url, init] = fetch.mock.calls.at(-1) as [string, RequestInit];
	expect(url).toBe('/api/plan');
	return JSON.parse(init.body as string);
}

test('shows the dinner servings of the day and marks a changed day', () => {
	const { unmount } = render(DayDinner, { week: '2026-W50', day: day(6, true), weekServings: 3 });
	expect(screen.getByText('Dinner for 6 (changed)')).toBeTruthy();
	unmount();
	render(DayDinner, { week: '2026-W50', day: day(3, false), weekServings: 3 });
	expect(screen.getByText('Dinner for 3')).toBeTruthy();
	expect(screen.queryByText(/changed/v)).toBeNull();
});

test('overrides the dinner servings of a day', async () => {
	const { user, popover } = await open(3, false, 3);
	expect(popover.textContent).toContain("This day uses the week's 3 servings.");
	expect(screen.queryByRole('button', { name: /Use the week's servings/v })).toBeNull();
	const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Dinner servings for Friday' });
	expect(input.value).toBe('3');
	await user.click(screen.getByRole('button', { name: 'More servings' }));
	await user.tab();
	await waitFor(() => {
		expect(kit.refresh).toHaveBeenCalled();
	});
	expect(body()).toEqual({ action: 'set-dinner-servings', week: '2026-W50', date: '2026-12-11', servings: 4 });
	expect(await screen.findByText('Dinner on Friday is for 4 servings')).toBeTruthy();
});

test('resets a changed day to the week default', async () => {
	const { user, popover } = await open(6, true, 3);
	expect(popover.textContent).toContain("This day is changed. Without the change it uses the week's 3 servings.");
	await user.click(screen.getByRole('button', { name: "Use the week's servings on Friday" }));
	await waitFor(() => {
		expect(kit.refresh).toHaveBeenCalled();
	});
	expect(body()).toEqual({ action: 'set-dinner-servings', week: '2026-W50', date: '2026-12-11', servings: null });
	expect(await screen.findByText("Dinner on Friday uses the week's 3 servings again")).toBeTruthy();
});

test('resets a changed day to the recipe servings when the week has no default', async () => {
	const { user, popover } = await open(1, true, null);
	expect(popover.textContent).toContain("Without the change it uses each recipe's own servings.");
	const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Dinner servings for Friday' });
	await user.clear(input);
	await user.tab();
	await waitFor(() => {
		expect(kit.refresh).toHaveBeenCalled();
	});
	expect(body()).toMatchObject({ servings: null });
	expect(screen.getByRole('button', { name: 'Use recipe servings on Friday' })).toBeTruthy();
});

test('does nothing when the value stays or an unchanged day is cleared', async () => {
	const { user } = await open(null, false, null);
	expect(screen.getByText('Dinner as each recipe serves')).toBeTruthy();
	const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Dinner servings for Friday' });
	await user.click(input);
	await user.tab();
	await user.type(input, '2');
	await user.clear(input);
	await user.tab();
	expect(fetch).not.toHaveBeenCalled();
	await user.type(input, '2');
	await user.tab();
	await waitFor(() => {
		expect(fetch).toHaveBeenCalledTimes(1);
	});
	expect(body()).toMatchObject({ servings: 2 });
	expect(await screen.findByText('Dinner on Friday is for 2 servings')).toBeTruthy();
});

test('says when the change fails', async () => {
	fetch.mockImplementation(async () => Response.json({ message: '2026-12-11 is not in Week 50, 2026' }, { status: 400 }));
	const { user } = await open(6, true, 3);
	await user.click(screen.getByRole('button', { name: "Use the week's servings on Friday" }));
	expect(await screen.findByText('Couldn’t change dinner on Friday')).toBeTruthy();
	expect(screen.getByText('2026-12-11 is not in Week 50, 2026')).toBeTruthy();
	expect(kit.refresh).not.toHaveBeenCalled();
});

test('closes with Done', async () => {
	const { user } = await open(3, false, 3);
	await user.click(screen.getByRole('button', { name: 'Done' }));
	await waitFor(() => {
		expect(screen.queryByRole('dialog', { name: 'Dinner on Friday' })).toBeNull();
	});
	expect(screen.getByText('Dinner for 3')).toBeTruthy();
});
