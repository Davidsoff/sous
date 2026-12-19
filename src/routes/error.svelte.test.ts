import { render, screen } from '@testing-library/svelte';
import { expect, it, vi } from 'vitest';
import ErrorPage from './+error.svelte';

vi.mock('$app/state', () => ({ page: { status: 404, error: { message: 'Not Found' } } }));

it('explains a missing page and leads back to the recipes', () => {
	render(ErrorPage);
	expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeTruthy();
	expect(screen.getByText('The link may be out of date, or the recipe was renamed or deleted.')).toBeTruthy();
	expect(screen.getByText('Error 404')).toBeTruthy();
	expect(screen.getByRole('link', { name: 'Back to recipes' }).getAttribute('href')).toBe('/');
});
