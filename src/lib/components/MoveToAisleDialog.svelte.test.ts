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
	it('asks for an aisle, refuses brackets, keeps the dialog open when the move fails and moves to a typed new aisle', async () => {
		const user = userEvent.setup();
		const { onMove } = setup({
			onMove: vi
				.fn<(aisle: string) => Promise<void>>()
				.mockRejectedValueOnce(new Error('The shopping list changed'))
				.mockResolvedValueOnce()
		});
		const move = () => screen.getByRole('button', { name: 'Move item' });
		await user.click(move());
		expect((await screen.findByRole('alert')).textContent).toBe('Pick an aisle or type a new one.');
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
	});

	it('starts from the current aisle, moves once to a listed aisle while the move runs, and starts again without the old error', async () => {
		const user = userEvent.setup();
		let finish = noop;
		const { onMove, rerender } = setup({ current: 'Produce', onMove: () => new Promise<void>((resolve) => (finish = resolve)) });
		expect(await screen.findByRole('dialog', { name: 'Move Basil to an aisle' })).toBeTruthy();
		expect(input().value).toBe('Produce');
		await user.clear(input());
		await user.click(input());
		await user.click(await screen.findByRole('option', { name: 'Dairy' }));
		const button = screen.getByRole('button', { name: 'Move item' });
		await user.click(button);
		await user.click(button);
		expect(onMove).toHaveBeenCalledTimes(1);
		expect(onMove).toHaveBeenCalledWith('Dairy');
		expect(button.getAttribute('aria-busy')).toBe('true');
		finish();
		await waitFor(() => {
			expect(screen.queryByRole('dialog')).toBeNull();
		});

		await rerender({ open: true, current: null });
		await user.click(await screen.findByRole('button', { name: 'Move item' }));
		const alert = await screen.findByRole('alert');
		expect(alert.textContent).toBe('Pick an aisle or type a new one.');
		await rerender({ open: false });
		await rerender({ open: true, current: 'Dairy' });
		const dialog = await screen.findByRole('dialog');
		expect(dialog.querySelector('[role="alert"]')).toBeNull();
		expect(input().value).toBe('Dairy');

		await user.click(screen.getByRole('button', { name: 'Cancel' }));
		await waitFor(() => {
			expect(screen.queryByRole('dialog')).toBeNull();
		});
		expect(onMove).toHaveBeenCalledTimes(1);
	});
});
