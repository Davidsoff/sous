import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test } from 'vitest';
import CreatableCombobox from './CreatableCombobox.svelte';

const agent = createAgent({ allow: () => true });

test('an agent can pick a listed folder or type a new one', async () => {
	const props = $state({
		label: 'Folder',
		placeholder: 'No folder',
		noun: 'folder',
		options: ['Desserts', 'Mains'],
		value: null as string | null,
		query: ''
	});
	render(CreatableCombobox, props);
	expect(screen.getByRole('combobox', { name: 'Folder' }).hasAttribute('maxlength')).toBe(false);

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	expect(entries.map((entry) => entry.label)).toContain('Folder');

	const picked = await agent.act({ steps: [{ ref: 'Folder', action: 'setValue', args: ['Mains'] }] });
	expect(picked.ok, picked.error?.message).toBe(true);
	expect(props.value).toBe('Mains');

	const typed = await agent.act({ steps: [{ ref: 'Folder', action: 'setValue', args: ['Drinks'] }] });
	expect(typed.ok, typed.error?.message).toBe(true);
	expect(props.value).toBe('Drinks');
});
