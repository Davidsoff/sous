import { render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import CreatableCombobox from './CreatableCombobox.svelte';

function setup(options: { value?: string | null; maxlength?: number }) {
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
	it('names the input, picks a listed option and offers typed text that matches no option as a new one', async () => {
		const user = userEvent.setup();
		const props = setup({ value: 'Dairy', maxlength: 100 });
		expect(input().value).toBe('Dairy');
		expect(input().getAttribute('placeholder')).toBe('Pick or type a new aisle');
		expect(input().getAttribute('maxlength')).toBe('100');

		await user.clear(input());
		await user.click(input());
		await user.click(await screen.findByRole('option', { name: 'Produce' }));
		expect(props.value).toBe('Produce');
		expect(props.query).toBe('Produce');

		await user.clear(input());
		await user.type(input(), 'Dai');
		await waitFor(() => {
			expect(screen.getByRole('option', { name: 'Dairy' })).toBeTruthy();
		});
		expect(screen.queryByText(/New aisle/v)).toBeNull();

		await user.clear(input());
		await user.type(input(), 'Herbs');
		expect(props.query).toBe('Herbs');
		expect(await screen.findByText('New aisle “Herbs”')).toBeTruthy();
		expect(screen.queryByRole('option')).toBeNull();
	});
});
