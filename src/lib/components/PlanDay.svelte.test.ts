import { render, screen, within } from '@testing-library/svelte';
import { createDialogController } from '@ui-sdk/svelte/dialog';
import { expect, test } from 'vitest';
import PlanDay from './PlanDay.svelte';
import { createConfirmDialog } from './confirm-dialog.svelte';
import type { MovePayload } from './MoveMealDialog.svelte';

const factor = { value: { kind: 'number' as const, value: 2 }, unit: null, scalable: true };

test('shows a day with scaled recipes, items and their actions', () => {
	render(PlanDay, {
		week: '2026-W49',
		weekServings: null,
		day: {
			date: '2026-12-05',
			name: 'Saturday',
			dinner: { servings: null, changed: false },
			meals: [
				{
					label: 'Lunch',
					entries: [
						{ kind: 'recipe', path: 'Soup', name: 'Soup', title: 'Tomato soup', image: null, quantity: factor, found: true },
						{ kind: 'recipe', path: 'Bread', name: 'Bread', title: 'Bread', image: null, quantity: factor, found: true },
						{
							kind: 'ingredient',
							path: null,
							name: 'Cheese',
							title: 'Cheese',
							image: null,
							quantity: { value: { kind: 'number', value: 200 }, unit: 'g', scalable: true },
							found: true
						}
					]
				}
			]
		},
		today: true,
		recipes: [
			{ path: 'Soup', title: 'Tomato soup', folder: '', image: null, servings: 4, tags: [], ingredients: [] },
			{ path: 'Bread', title: 'Bread', folder: '', image: null, servings: null, tags: [], ingredients: [] }
		],
		servingsOf: new Map([
			['Soup', 4],
			['Bread', null]
		]),
		labels: ['Lunch'],
		mover: createDialogController<MovePayload>(),
		confirmRemove: createConfirmDialog()
	});
	const day = within(screen.getByRole('region', { name: 'Saturday 5 Dec Today' }));
	expect(day.getByText('8 servings')).toBeTruthy();
	expect(day.getByText('× 2')).toBeTruthy();
	expect(day.getByText('200 g')).toBeTruthy();
	expect(day.queryByText('Nothing planned')).toBeNull();
	expect(day.getByRole('button', { name: 'Actions for Cheese on Saturday' })).toBeTruthy();
	expect(day.getByRole('button', { name: 'Add meal on Saturday' })).toBeTruthy();
	expect(day.getByText('Dinner as each recipe serves')).toBeTruthy();
	expect(day.getByRole('button', { name: 'Change dinner on Saturday' })).toBeTruthy();
});
