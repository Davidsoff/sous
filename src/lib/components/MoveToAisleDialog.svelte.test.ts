import { render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import MoveToAisleDialog from './MoveToAisleDialog.svelte';

function noop() {}

function setup(options: { current?: string | null; onMove?: (aisle: string) => Promise<void> } = {}) {
	const onMove = vi.fn(options.onMove ?? (async () => {}));
	const view = render(MoveToAisleDialog, {
		open: true,
		item: 'Basil',
		current: options.current ?? null,
		aisles: ['Produce', 'Dairy'],
		onMove
	});
	return { ...view, onMove };
}

const input = () => screen.getByRole<HTMLInputElement>('combobox', { name: 'Aisle' });

describe('MoveToAisleDialog', () => {
	it('asks for an aisle, refuses brackets, shows a failed move, moves to a typed or a listed aisle once at a time, and starts again clean', async () => {
		const user = userEvent.setup();
		const { onMove, rerender } = setup({
			onMove: vi
				.fn<(aisle: string) => Promise<void>>()
				.mockRejectedValueOnce(new Error('The shopping list changed'))
				.mockResolvedValueOnce()
		});
		const move = () => screen.getByRole('button', { name: 'Move item' });
		await user.click(move());
		const alert = await screen.findByRole('alert');
		expect(alert.textContent).toBe('Pick an aisle or type a new one.');
		await user.type(input(), '[[x]');
		await user.click(move());
		expect(screen.getByRole('alert').textContent).toBe('An aisle name can’t contain [ or ].');
		expect(onMove).not.toHaveBeenCalled();

		await user.clear(input());
		await user.type(input(), '  Herbs ');
		await user.click(move());
		await waitFor(() => {
			expect(screen.getByRole('alert').textContent).toBe('The shopping list changed');
		});
		expect(screen.getByRole('dialog', { name: 'Move Basil to an aisle' })).toBeTruthy();
		await user.click(move());
		await waitFor(() => {
			expect(screen.queryByRole('dialog')).toBeNull();
		});
		expect(onMove.mock.calls).toEqual([['Herbs'], ['Herbs']]);

		let finish = noop;
		const pending = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
		await rerender({ open: true, current: 'Produce', onMove: pending });
		expect(await screen.findByRole('dialog', { name: 'Move Basil to an aisle' })).toBeTruthy();
		expect(input().value).toBe('Produce');
		await user.clear(input());
		await user.click(input());
		await user.click(await screen.findByRole('option', { name: 'Dairy' }));
		const button = move();
		await user.click(button);
		await user.click(button);
		expect(pending).toHaveBeenCalledTimes(1);
		expect(pending).toHaveBeenCalledWith('Dairy');
		expect(button.getAttribute('aria-busy')).toBe('true');
		finish();
		await waitFor(() => {
			expect(screen.queryByRole('dialog')).toBeNull();
		});

		await rerender({ open: true, current: null });
		await user.click(await screen.findByRole('button', { name: 'Move item' }));
		const empty = await screen.findByRole('alert');
		expect(empty.textContent).toBe('Pick an aisle or type a new one.');
		await rerender({ open: false });
		await rerender({ open: true, current: 'Dairy' });
		const dialog = await screen.findByRole('dialog');
		expect(dialog.querySelector('[role="alert"]')).toBeNull();
		expect(input().value).toBe('Dairy');

		await user.click(screen.getByRole('button', { name: 'Cancel' }));
		await waitFor(() => {
			expect(screen.queryByRole('dialog')).toBeNull();
		});
		expect(pending).toHaveBeenCalledTimes(1);
	});
});
