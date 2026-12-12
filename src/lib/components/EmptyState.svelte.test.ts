import { render, screen } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import EmptyState from './EmptyState.svelte';

describe('EmptyState', () => {
	it('shows a title with a decorative icon', () => {
		const { container } = render(EmptyState, { title: 'No recipes yet' });
		expect(screen.getByRole('heading', { level: 2, name: 'No recipes yet' })).toBeTruthy();
		const icon = container.querySelector('svg');
		expect(icon?.getAttribute('aria-hidden')).toBe('true');
		expect(icon?.dataset['icon']).toBe('pot');
		expect(container.querySelector('p')).toBeNull();
		expect(container.querySelector('.actions')).toBeNull();
	});

	it('shows a description, a chosen icon and actions', () => {
		const children = createRawSnippet(() => ({ render: () => '<a href="/import">Import a recipe</a>' }));
		const { container } = render(EmptyState, {
			title: 'Nothing planned',
			description: 'Add a recipe to a day to start.',
			icon: 'plan',
			children
		});
		expect(screen.getByText('Add a recipe to a day to start.')).toBeTruthy();
		expect(container.querySelector('svg')?.dataset['icon']).toBe('plan');
		expect(screen.getByRole('link', { name: 'Import a recipe' })).toBeTruthy();
	});
});
