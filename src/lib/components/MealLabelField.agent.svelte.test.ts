import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test } from 'vitest';
import MealLabelField from './MealLabelField.svelte';

const agent = createAgent({ allow: () => true });

function entries() {
	return agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
}

test('an agent can pick a listed meal or name something else, and reads why a name does not fit', async () => {
	const props = $state({ labels: ['Breakfast', 'Dinner', 'Brunch'], choice: 'Dinner', custom: 'Tea' });
	render(MealLabelField, props);

	for (const entry of entries()) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	const meal = entries().at(0);
	expect([meal?.component, meal?.label, meal?.['value']]).toEqual(['select', 'Meal', 'Dinner']);
	expect(meal?.items?.map((item) => item.label)).toEqual(['Breakfast', 'Dinner', 'Brunch', 'Something else…']);
	expect(screen.getByRole('combobox', { name: 'Meal' }).textContent).toContain('Dinner');
	expect(entries()).toHaveLength(1);

	const listed = await agent.act({ steps: [{ ref: 'Meal', action: 'setValue', args: ['Brunch'] }] });
	expect(listed.ok, listed.error?.message).toBe(true);
	expect(props.choice).toBe('Brunch');

	const other = await agent.act({ steps: [{ ref: 'Meal', action: 'setValue', args: ['custom'] }] });
	expect(other.ok, other.error?.message).toBe(true);
	expect(props.choice).toBe('custom');
	expect(entries().map((entry) => [entry.component, entry.label, entry['value']])).toEqual([
		['select', 'Meal', 'custom'],
		['input', 'Meal name', 'Tea']
	]);
	const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Meal name' });
	expect(input.maxLength).toBe(100);
	expect(input.hasAttribute('aria-invalid')).toBe(false);

	const named = await agent.act({ steps: [{ ref: 'Meal name', action: 'setValue', args: ['Tea: late'] }] });
	expect(named.ok, named.error?.message).toBe(true);
	expect(props.custom).toBe('Tea: late');
	expect(entries().find((entry) => entry.component === 'field')?.['errors']).toEqual(['The meal name cannot contain @ or :.']);
	expect(input.getAttribute('aria-invalid')).toBe('true');
});
