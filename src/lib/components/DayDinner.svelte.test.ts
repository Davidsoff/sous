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

test('resets a changed day to the week default', async () => {
	const { user, popover } = await open(6, true, 3);
	expect(screen.getByText('Dinner for 6 (changed)')).toBeTruthy();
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

test('overrides the dinner servings of a day, keeps an unchanged day when cleared, says when a change fails, sends nothing for a change back and closes with Done', async () => {
	const { user, popover } = await open(3, false, 3);
	expect(screen.getByText('Dinner for 3')).toBeTruthy();
	expect(popover.textContent).toContain("This day uses the week's 3 servings.");
	expect(screen.queryByRole('button', { name: /Use the week's servings/v })).toBeNull();
	const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Dinner servings for Friday' });
	expect(input.value).toBe('3');
	await user.click(input);
	await user.tab();
	expect(fetch).not.toHaveBeenCalled();

	await user.click(screen.getByRole('button', { name: 'More servings' }));
	await user.tab();
	await waitFor(() => {
		expect(kit.refresh).toHaveBeenCalled();
	});
	expect(body()).toEqual({ action: 'set-dinner-servings', week: '2026-W50', date: '2026-12-11', servings: 4 });
	expect(await screen.findByText('Dinner on Friday is for 4 servings')).toBeTruthy();

	await user.clear(input);
	await user.tab();
	expect(fetch).toHaveBeenCalledTimes(1);

	kit.refresh.mockClear();
	fetch.mockImplementation(async () => Response.json({ message: '2026-12-11 is not in Week 50, 2026' }, { status: 400 }));
	await user.type(input, '5');
	await user.tab();
	expect(await screen.findByText('Couldn’t change dinner on Friday')).toBeTruthy();
	expect(screen.getByText('2026-12-11 is not in Week 50, 2026')).toBeTruthy();
	expect(kit.refresh).not.toHaveBeenCalled();

	// After the failed change, the day still has 3 servings, so a change back to 3 sends nothing.
	const sent = fetch.mock.calls.length;
	await user.clear(input);
	await user.type(input, '3');
	await user.tab();
	expect(fetch).toHaveBeenCalledTimes(sent);

	await user.click(screen.getByRole('button', { name: 'Done' }));
	await waitFor(() => {
		expect(screen.queryByRole('dialog', { name: 'Dinner on Friday' })).toBeNull();
	});
});
