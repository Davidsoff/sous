import { render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { UNIT_STORAGE_KEY } from '../ui/recipe-page';
import UnitsField from './UnitsField.svelte';

beforeEach(() => {
	localStorage.clear();
});
afterEach(() => {
	toast.dismiss();
	vi.restoreAllMocks();
});

const radio = (name: string) => screen.getByRole('radio', { name });

test('starts on original units and saves a new choice', async () => {
	const user = userEvent.setup();
	render(UnitsField);
	expect(screen.getByRole('radiogroup', { name: 'Units' })).toBeTruthy();
	expect(radio('Original').getAttribute('aria-checked')).toBe('true');
	await user.click(radio('Imperial'));
	expect(localStorage.getItem(UNIT_STORAGE_KEY)).toBe('imperial');
	expect(radio('Imperial').getAttribute('aria-checked')).toBe('true');
});

test('loads the stored choice and shows the label and description', async () => {
	localStorage.setItem(UNIT_STORAGE_KEY, 'metric');
	render(UnitsField, { label: 'Default units', description: 'Recipes open in these units on this browser.' });
	expect(screen.getByRole('radiogroup', { name: 'Default units' })).toBeTruthy();
	expect(screen.getByText('Recipes open in these units on this browser.')).toBeTruthy();
	await waitFor(() => {
		expect(radio('Metric').getAttribute('aria-checked')).toBe('true');
	});
});

test('says when the browser will not keep the choice', async () => {
	vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
		throw new Error('blocked');
	});
	render(OverlayHost);
	render(UnitsField);
	await userEvent.setup().click(radio('Metric'));
	await screen.findByText('This browser won’t keep preferences, so the choice lasts until you reload.');
	expect(radio('Metric').getAttribute('aria-checked')).toBe('true');
});

test('says nothing when the choice is saved', async () => {
	const error = vi.spyOn(toast, 'error');
	render(UnitsField);
	await userEvent.setup().click(radio('Metric'));
	expect(error).not.toHaveBeenCalled();
});
