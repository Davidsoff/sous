import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test, vi } from 'vitest';
import ServingsInput from './ServingsInput.svelte';

const agent = createAgent({ allow: () => true });

// Every line of ServingsInput runs in this test, so a separate component test would add no covered code.
test('an agent can set the servings, and a person can step them between 1 and 100', async () => {
	const user = userEvent.setup();
	const onCommit = vi.fn();
	const { container } = render(ServingsInput, { value: 2, label: 'Servings for Soup', placeholder: '–', class: 'servings', onCommit });
	const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Servings for Soup' });
	expect(input.placeholder).toBe('–');
	expect(container.querySelector(':scope .servings [data-slot="number-input-control"]')).toBe(input);
	for (const name of ['Fewer servings', 'More servings'])
		expect(Object.hasOwn(screen.getByRole('button', { name }).dataset, 'printHide')).toBe(true);

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	expect(entries.map((entry) => entry.label)).toContain('Servings for Soup');

	const result = await agent.act({ steps: [{ ref: 'Servings for Soup', action: 'setValue', args: [6] }] });
	expect(result.ok, result.error?.message).toBe(true);
	expect(agent.snapshot().find((entry) => entry.label === 'Servings for Soup')?.['value']).toBe(6);

	await user.clear(input);
	await user.type(input, '1');
	await user.tab();
	expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Fewer servings' }).disabled).toBe(true);
	await user.click(screen.getByRole('button', { name: 'More servings' }));
	expect(onCommit).toHaveBeenLastCalledWith(2);
	await user.clear(input);
	await user.type(input, '250');
	await user.tab();
	expect(input.value).toBe('100');
	expect(onCommit).toHaveBeenLastCalledWith(100);
});

test('an agent cannot change disabled, empty servings, and steps work without a commit handler', async () => {
	const user = userEvent.setup();
	const disabled = render(ServingsInput, { value: null, label: 'Servings', disabled: true });
	const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Servings' });
	expect(input.value).toBe('');
	expect(input.disabled).toBe(true);
	expect(screen.getByRole<HTMLButtonElement>('button', { name: 'More servings' }).disabled).toBe(true);
	const refused = await agent.act({ steps: [{ ref: 'Servings', action: 'setValue', args: [3] }] });
	expect(refused.ok).toBe(false);
	disabled.unmount();

	render(ServingsInput, { value: 3, label: 'Servings' });
	await user.click(screen.getByRole('button', { name: 'More servings' }));
	expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Servings' }).value).toBe('4');
});
