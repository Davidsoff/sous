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
	it('names the dialog after the item and starts from its current aisle', async () => {
		setup({ current: 'Produce' });
		expect(await screen.findByRole('dialog', { name: 'Move Basil to an aisle' })).toBeTruthy();
		expect(input().value).toBe('Produce');
		expect(screen.getByRole('button', { name: 'Move item' })).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
	});

	it('moves the item to a listed aisle', async () => {
		const user = userEvent.setup();
		const { onMove } = setup();
		await user.click(input());
		await user.click(await screen.findByRole('option', { name: 'Dairy' }));
		await user.click(screen.getByRole('button', { name: 'Move item' }));
		expect(onMove).toHaveBeenCalledWith('Dairy');
		await waitFor(() => {
			expect(screen.queryByRole('dialog')).toBeNull();
		});
	});

	it('creates a new aisle from typed text', async () => {
		const user = userEvent.setup();
		const { onMove } = setup({ current: 'Produce' });
		await user.clear(input());
		await user.type(input(), '  Herbs ');
		await user.click(screen.getByRole('button', { name: 'Move item' }));
		expect(onMove).toHaveBeenCalledWith('Herbs');
	});

	it('asks for an aisle and refuses brackets', async () => {
		const user = userEvent.setup();
		const { onMove } = setup();
		await user.click(screen.getByRole('button', { name: 'Move item' }));
		const alert = await screen.findByRole('alert');
		expect(alert.textContent).toBe('Pick an aisle or type a new one.');
		await user.type(input(), '[[x]');
		await user.click(screen.getByRole('button', { name: 'Move item' }));
		expect(screen.getByRole('alert').textContent).toBe('An aisle name can’t contain [ or ].');
		expect(onMove).not.toHaveBeenCalled();
	});

	it('keeps the dialog open with the error when the move fails', async () => {
		const user = userEvent.setup();
		setup({
			current: 'Produce',
			onMove: async () => {
				throw new Error('Pick an aisle');
			}
		});
		await user.click(screen.getByRole('button', { name: 'Move item' }));
		const alert = await screen.findByRole('alert');
		expect(alert.textContent).toBe('Pick an aisle');
		expect(screen.getByRole('dialog', { name: 'Move Basil to an aisle' })).toBeTruthy();
	});

	it('moves once while the move runs and starts again without the old error', async () => {
		const user = userEvent.setup();
		let finish = noop;
		const { onMove, rerender } = setup({ current: 'Produce', onMove: () => new Promise<void>((resolve) => (finish = resolve)) });
		const button = screen.getByRole('button', { name: 'Move item' });
		await user.click(button);
		await user.click(button);
		expect(onMove).toHaveBeenCalledTimes(1);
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
	});

	it('closes on Cancel without moving', async () => {
		const user = userEvent.setup();
		const { onMove } = setup();
		await user.click(await screen.findByRole('button', { name: 'Cancel' }));
		await waitFor(() => {
			expect(screen.queryByRole('dialog')).toBeNull();
		});
		expect(onMove).not.toHaveBeenCalled();
	});
});
