import { render, screen } from '@testing-library/svelte';
import { expect, test } from 'vitest';
import PageHeader from './PageHeader.svelte';

test('shows only the title when it gets no description and no actions', () => {
	render(PageHeader, { title: 'Shopping list' });
	expect(screen.getByRole('heading', { level: 1, name: 'Shopping list' })).toBeTruthy();
	expect(document.querySelector('.description')).toBeNull();
	expect(document.querySelector('.actions')).toBeNull();
});
