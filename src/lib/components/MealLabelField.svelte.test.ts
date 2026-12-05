import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import MealLabelField from './MealLabelField.svelte';
import { CUSTOM_LABEL } from '../ui/plan';

test('offers the labels and asks for a name for something else', async () => {
	const user = userEvent.setup();
	render(MealLabelField, { labels: ['Breakfast', 'Dinner', 'Brunch'], choice: 'Dinner', custom: '' });
	const meal = screen.getByRole('combobox', { name: 'Meal' });
	expect(meal.textContent).toContain('Dinner');
	expect(screen.queryByRole('textbox', { name: 'Meal name' })).toBeNull();

	await user.click(meal);
	for (const name of ['Breakfast', 'Dinner', 'Brunch', 'Something else…']) expect(screen.getByRole('option', { name })).toBeTruthy();
	await user.click(screen.getByRole('option', { name: 'Something else…' }));
	expect(await screen.findByRole('textbox', { name: 'Meal name' })).toBeTruthy();
});

test('shows a custom label that is already chosen', () => {
	render(MealLabelField, { labels: ['Dinner'], choice: CUSTOM_LABEL, custom: 'Picnic' });
	expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Meal name' }).value).toBe('Picnic');
});

test('says why the menu file cannot keep a meal name', async () => {
	const user = userEvent.setup();
	render(MealLabelField, { labels: ['Dinner'], choice: CUSTOM_LABEL, custom: 'Tea' });
	const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Meal name' });
	expect(input.maxLength).toBe(100);
	expect(screen.queryByText('The meal name cannot contain @ or :.')).toBeNull();
	await user.type(input, ': late');
	expect(await screen.findByText('The meal name cannot contain @ or :.')).toBeTruthy();
	expect(input.getAttribute('aria-invalid')).toBe('true');
});
