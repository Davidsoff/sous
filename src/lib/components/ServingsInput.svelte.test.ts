import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import ServingsInput from './ServingsInput.svelte';

test('names the control and its buttons, and hides the buttons in print', () => {
	const { container } = render(ServingsInput, { value: 4, label: 'Servings for Soup', placeholder: '–', class: 'servings' });
	const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Servings for Soup' });
	expect(input.value).toBe('4');
	expect(input.placeholder).toBe('–');
	expect(container.querySelector(':scope .servings [data-slot="number-input-control"]')).toBe(input);
	for (const name of ['Fewer servings', 'More servings'])
		expect(Object.hasOwn(screen.getByRole('button', { name }).dataset, 'printHide')).toBe(true);
});

test('commits a step and stays between 1 and 100', async () => {
	const user = userEvent.setup();
	const onCommit = vi.fn();
	render(ServingsInput, { value: 1, label: 'Servings', onCommit });
	expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Fewer servings' }).disabled).toBe(true);
	await user.click(screen.getByRole('button', { name: 'More servings' }));
	expect(onCommit).toHaveBeenLastCalledWith(2);
	const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Servings' });
	await user.clear(input);
	await user.type(input, '250');
	await user.tab();
	expect(input.value).toBe('100');
	expect(onCommit).toHaveBeenLastCalledWith(100);
});

test('can be disabled and empty', () => {
	render(ServingsInput, { value: null, label: 'Servings', disabled: true });
	const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Servings' });
	expect(input.value).toBe('');
	expect(input.disabled).toBe(true);
	expect(screen.getByRole<HTMLButtonElement>('button', { name: 'More servings' }).disabled).toBe(true);
});

test('works without a commit handler', async () => {
	const user = userEvent.setup();
	render(ServingsInput, { value: 3, label: 'Servings' });
	await user.click(screen.getByRole('button', { name: 'More servings' }));
	expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Servings' }).value).toBe('4');
});
