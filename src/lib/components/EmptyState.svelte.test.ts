import { render, screen } from '@testing-library/svelte';
import { expect, test } from 'vitest';
import EmptyState from './EmptyState.svelte';

test('shows only a title and the pot icon when it gets nothing else', () => {
	const { container } = render(EmptyState, { title: 'No recipes yet' });
	expect(screen.getByRole('heading', { level: 2, name: 'No recipes yet' })).toBeTruthy();
	expect(container.querySelector('svg')?.dataset['icon']).toBe('pot');
	expect(container.querySelector('p')).toBeNull();
	expect(container.querySelector('.actions')).toBeNull();
});
