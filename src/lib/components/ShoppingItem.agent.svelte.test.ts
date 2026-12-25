import { render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test, vi } from 'vitest';
import type * as View from '../cooklang/shopping-view';
import ShoppingItem from './ShoppingItem.svelte';

const agent = createAgent({ allow: () => true });

const kilos = (value: number) => ({ value: { kind: 'number' as const, value }, unit: 'kg', scalable: true });

function use(date: string | null, extra: Partial<View.ShoppingUse>): View.ShoppingUse {
	const none = { quantities: [], optionalQuantities: [], atHome: [], optionalAtHome: [], covered: false };
	return { date, ...none, sources: ['Stew'], loose: false, optionalOnly: false, ...extra };
}

const potatoes: View.ShoppingItem = {
	key: 'potatoes',
	name: 'Potatoes',
	quantities: [kilos(2)],
	optionalQuantities: [],
	sources: ['Stew'],
	loose: false,
	optionalOnly: false,
	checked: false,
	pantry: '500 g',
	uses: [
		use('2026-12-21', { quantities: [kilos(1)] }),
		use('2026-12-23', { quantities: [kilos(0.5)], atHome: [kilos(0.5)] }),
		use(null, { sources: ['Pie'], loose: true })
	]
};

const visible = () => agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');

test('an agent reads the last day on which the item is needed, opens the list of days, and can check off the item and move it to another aisle', async () => {
	const user = userEvent.setup();
	const onCheckedChange = vi.fn();
	const onMove = vi.fn();
	const { container, rerender } = render(ShoppingItem, { item: potatoes, today: '2026-12-22', onCheckedChange, onMove, onRemove: vi.fn() });

	// jsdom counts the text in the closed list as shown. A browser does not.
	const entries = visible().filter((entry) => entry.component !== 'text');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	expect(entries.map((entry) => [entry.component, entry.label, entry.row])).toEqual([
		['checkbox', 'Potatoes', 'Needed on Wednesday 23 December Wed 23 Dec +1 day 2 kg · For Stew · In pantry: 500 g'],
		['collapsible', 'Needed on Wednesday 23 December +1 day Potatoes', undefined],
		['menu', 'Actions for Potatoes', 'Potatoes Needed on Wednesday 23 December Wed 23 Dec +1 day 2 kg · For Stew · In pantry: 500 g']
	]);
	const box = () => screen.getByRole('checkbox', { name: 'Potatoes' });
	expect(box().getAttribute('aria-checked')).toBe('false');
	await waitFor(() => {
		const ids = box().getAttribute('aria-describedby')?.split(' ') ?? [];
		expect(ids.map((id) => document.querySelector(`#${CSS.escape(id)}`)?.textContent)).toEqual([
			expect.stringMatching(/^Needed on Wednesday 23 December/v),
			'2 kg · For Stew · In pantry: 500 g'
		]);
	});
	expect(screen.getAllByText('Wed 23 Dec').at(0)!.closest<HTMLElement>('[data-day]')?.dataset['day']).toBe('Wed');
	expect(screen.getByRole('button', { name: 'Actions for Potatoes' }).querySelector('[data-icon="more"]')).toBeTruthy();
	expect(container.querySelector('li')?.hasAttribute('data-done')).toBe(false);

	const days = () => screen.getByRole('button', { name: 'Needed on Wednesday 23 December +1 day Potatoes' });
	expect(days().getAttribute('aria-expanded')).toBe('false');
	const opened = await agent.act({ steps: [{ ref: 'Needed on Wednesday 23 December +1 day Potatoes', action: 'press' }] });
	expect(opened.ok, opened.error?.message).toBe(true);
	expect(days().getAttribute('aria-expanded')).toBe('true');
	expect(onCheckedChange).not.toHaveBeenCalled();
	expect(screen.getByRole('list', { name: 'Days for Potatoes' })).toBeTruthy();
	const lines = visible().filter((entry) => entry.component === 'text');
	expect(lines.map((line) => line.label)).toEqual([
		'Monday 21 December 1 kg',
		'Stew',
		'Wednesday 23 December 0.5 kg to buy · 0.5 kg at home',
		'Stew',
		'No date',
		'Pie',
		'Added by hand'
	]);
	const grays = (text: string) => screen.getAllByText(text).map((label) => label.closest('[data-gray]') !== null);
	expect(grays('Mon 21 Dec')).toEqual([true]);
	expect(grays('Wed 23 Dec')).toEqual([false, false]);

	const result = await agent.act({
		steps: [
			{ ref: 'Potatoes', action: 'setChecked', args: [true] },
			{ ref: 'Actions for Potatoes', action: 'press', args: ['Move to aisle…'] }
		]
	});
	expect(result.ok, result.error?.message).toBe(true);
	expect(onCheckedChange).toHaveBeenCalledExactlyOnceWith(potatoes, true);
	expect(onMove).toHaveBeenCalledExactlyOnceWith(potatoes);

	await rerender({ item: { ...potatoes, checked: true } });
	expect(container.querySelector('li')?.hasAttribute('data-done')).toBe(true);
	expect(days().getAttribute('aria-expanded')).toBe('true');
	expect(grays('Wed 23 Dec')).toEqual([true, true]);
	await user.click(days());
	expect(days().getAttribute('aria-expanded')).toBe('false');
	expect(onCheckedChange).toHaveBeenCalledTimes(1);
	expect(box().getAttribute('aria-checked')).toBe('true');
	await user.click(screen.getByText('Potatoes'));
	expect(onCheckedChange).toHaveBeenLastCalledWith(expect.objectContaining({ key: 'potatoes' }), false);
	box().focus();
	await user.keyboard(' ');
	expect(onCheckedChange).toHaveBeenCalledTimes(3);
});
