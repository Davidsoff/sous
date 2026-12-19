import { render, screen } from '@testing-library/svelte';
import { expect, it } from 'vitest';
import Page from './+page.svelte';

it('says that the plan of this week opens', () => {
	render(Page);
	expect(screen.getByRole('heading', { level: 1, name: 'Meal plan' })).toBeTruthy();
	expect(screen.getByText("Opening this week's plan…")).toBeTruthy();
});
