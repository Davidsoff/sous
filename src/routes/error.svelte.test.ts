import { render, screen } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ErrorPage from './+error.svelte';

const page = vi.hoisted(() => ({ status: 404, error: { message: 'Not Found' } as { message: string } | null }));
vi.mock('$app/state', () => ({ page }));

describe('error page', () => {
	beforeEach(() => {
		page.status = 404;
		page.error = { message: 'Not Found' };
	});

	it('explains a missing page and leads back to the recipes', () => {
		render(ErrorPage);
		expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeTruthy();
		expect(screen.getByText('The link may be out of date, or the recipe was renamed or deleted.')).toBeTruthy();
		expect(screen.getByText('Error 404')).toBeTruthy();
		expect(screen.getByRole('link', { name: 'Back to recipes' }).getAttribute('href')).toBe('/');
	});

	it('shows a server error in friendly words', () => {
		page.status = 500;
		page.error = { message: 'Internal Error' };
		render(ErrorPage);
		expect(screen.getByRole('heading', { level: 1, name: 'Something went wrong' })).toBeTruthy();
		expect(screen.getByText('Sous ran into a problem. Try again in a moment.')).toBeTruthy();
	});

	it("shows the app's own message", () => {
		page.status = 409;
		page.error = { message: 'Someone else changed this recipe' };
		render(ErrorPage);
		expect(screen.getByText('Someone else changed this recipe')).toBeTruthy();
		expect(screen.getByText('Error 409')).toBeTruthy();
	});
});
