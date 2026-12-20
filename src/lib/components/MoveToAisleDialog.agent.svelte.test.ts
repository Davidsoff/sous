import { render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test, vi } from 'vitest';
import MoveToAisleDialog from './MoveToAisleDialog.svelte';

const agent = createAgent({ allow: () => true });

function noop() {}

function dialogText() {
	return agent
		.snapshot()
		.find((entry) => entry.component === 'dialog')
		?.text?.at(-1);
}

const move = (aisle: string) => {
	return agent.act({
		steps: [
			{ ref: 'Aisle', action: 'setValue', args: [aisle] },
			{ ref: 'Move Basil to an aisle', action: 'press', args: ['Move item'] }
		]
	});
};

test('an agent can move an item to a listed or a new aisle, and reads why a move failed', async () => {
	const user = userEvent.setup();
	const onMove = vi
		.fn<(aisle: string) => Promise<void>>()
		.mockRejectedValueOnce(new Error('The shopping list changed'))
		.mockResolvedValue();
	const props = $state({
		open: true,
		item: 'Basil',
		current: null as string | null,
		aisles: ['Produce', 'Dairy'],
		onMove,
		finalFocus: () => null
	});
	render(MoveToAisleDialog, props);
	await screen.findByRole('dialog', { name: 'Move Basil to an aisle' });

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	expect(entries.map((entry) => [entry.component, entry.label])).toEqual([
		['dialog', 'Move Basil to an aisle'],
		['combobox', 'Aisle']
	]);
	expect(entries.at(0)?.text).toEqual([
		'Move Basil to an aisle',
		'Sous remembers the aisle in aisle.conf for every list after this one.',
		'Aisle'
	]);
	expect(entries.at(0)?.buttons).toEqual(['Cancel', 'Move item']);

	const empty = await agent.act({ steps: [{ ref: 'Move Basil to an aisle', action: 'press', args: ['Move item'] }] });
	expect(empty.ok, empty.error?.message).toBe(true);
	expect(dialogText()).toBe('Aisle Pick an aisle or type a new one.');
	const brackets = await move('[[x]');
	expect(brackets.ok, brackets.error?.message).toBe(true);
	expect(dialogText()).toBe('Aisle An aisle name can’t contain [ or ].');
	expect(onMove).not.toHaveBeenCalled();

	const failed = await move('Dairy');
	expect(failed.ok, failed.error?.message).toBe(true);
	expect(dialogText()).toBe('Aisle The shopping list changed');
	expect(props.open).toBe(true);
	const moved = await move('  Herbs ');
	expect(moved.ok, moved.error?.message).toBe(true);
	expect(props.open).toBe(false);
	expect(onMove.mock.calls).toEqual([['Dairy'], ['Herbs']]);

	let finish = noop;
	const pending = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
	props.current = 'Produce';
	props.onMove = pending;
	props.open = true;
	const input = await screen.findByRole<HTMLInputElement>('combobox', { name: 'Aisle' });
	expect(input.value).toBe('Produce');
	expect(screen.getByRole('dialog').querySelector('[role="alert"]')).toBeNull();
	const button = screen.getByRole('button', { name: 'Move item' });
	await user.click(button);
	await user.click(button);
	expect(pending).toHaveBeenCalledExactlyOnceWith('Produce');
	expect(button.getAttribute('aria-busy')).toBe('true');
	finish();
	await waitFor(() => {
		expect(props.open).toBe(false);
	});

	props.current = null;
	props.open = true;
	await screen.findByRole('dialog');
	const closed = await agent.act({
		steps: [
			{ ref: 'Move Basil to an aisle', action: 'press', args: ['Move item'] },
			{ ref: 'Move Basil to an aisle', action: 'press', args: ['Cancel'] }
		]
	});
	expect(closed.ok, closed.error?.message).toBe(true);
	expect(props.open).toBe(false);
	props.current = 'Dairy';
	props.open = true;
	await screen.findByRole('dialog');
	expect(dialogText()).toBe('Aisle');
	expect(agent.snapshot().find((entry) => entry.component === 'combobox')?.['query']).toBe('Dairy');
	expect(pending).toHaveBeenCalledTimes(1);
});
