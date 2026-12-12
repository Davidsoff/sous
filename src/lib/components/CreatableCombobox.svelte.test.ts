import { render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import CreatableCombobox from './CreatableCombobox.svelte';

function setup(options: { value?: string | null; maxlength?: number } = {}) {
	const props = $state({
		label: 'Aisle',
		placeholder: 'Pick or type a new aisle',
		noun: 'aisle',
		options: ['Produce', 'Dairy'],
		value: options.value ?? null,
		query: options.value ?? '',
		maxlength: options.maxlength
	});
	render(CreatableCombobox, props);
	return props;
}

const input = () => screen.getByRole<HTMLInputElement>('combobox', { name: 'Aisle' });

describe('CreatableCombobox', () => {
	it('names the input and shows the placeholder and the current value', () => {
		setup({ value: 'Dairy', maxlength: 100 });
		expect(input().value).toBe('Dairy');
		expect(input().getAttribute('placeholder')).toBe('Pick or type a new aisle');
		expect(input().getAttribute('maxlength')).toBe('100');
	});

	it('has no length limit unless it is given one', () => {
		setup();
		expect(input().hasAttribute('maxlength')).toBe(false);
	});

	it('picks a listed option', async () => {
		const user = userEvent.setup();
		const props = setup();
		await user.click(input());
		expect(screen.getByRole('option', { name: 'Produce' })).toBeTruthy();
		await user.click(await screen.findByRole('option', { name: 'Dairy' }));
		expect(props.value).toBe('Dairy');
		expect(props.query).toBe('Dairy');
	});

	it('offers typed text that matches no option as a new one', async () => {
		const user = userEvent.setup();
		const props = setup();
		await user.type(input(), 'Herbs');
		expect(props.query).toBe('Herbs');
		expect(await screen.findByText('New aisle “Herbs”')).toBeTruthy();
		expect(screen.queryByRole('option')).toBeNull();
	});

	it('shows no new-option text while an option matches', async () => {
		const user = userEvent.setup();
		setup();
		await user.type(input(), 'Dai');
		await waitFor(() => {
			expect(screen.getByRole('option', { name: 'Dairy' })).toBeTruthy();
		});
		expect(screen.queryByText(/New aisle/v)).toBeNull();
	});
});
