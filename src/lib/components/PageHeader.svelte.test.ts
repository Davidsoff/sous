import { render, screen } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import PageHeader from './PageHeader.svelte';

describe('PageHeader', () => {
	it('titles the page and the browser tab, with a description and actions when given', () => {
		const { unmount } = render(PageHeader, { title: 'Shopping list' });
		expect(screen.getByRole('heading', { level: 1, name: 'Shopping list' })).toBeTruthy();
		expect(document.title).toBe('Shopping list · Sous');
		expect(document.querySelector('.description')).toBeNull();
		expect(document.querySelector('.actions')).toBeNull();
		unmount();

		const actions = createRawSnippet(() => ({ render: () => '<a href="/new">Add</a>' }));
		render(PageHeader, { title: 'Pantry', description: 'What you have at home', actions });
		expect(screen.getByText('What you have at home')).toBeTruthy();
		const add = screen.getByRole('link', { name: 'Add' });
		expect(add.parentElement?.hasAttribute('data-print-hide')).toBe(true);
	});
});
