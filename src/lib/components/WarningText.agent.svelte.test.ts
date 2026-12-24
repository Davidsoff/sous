import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test } from 'vitest';
import WarningText from './WarningText.svelte';

const agent = createAgent();

test('an agent reads a warning that also has an icon, with no control to use', () => {
	render(WarningText, { text: 'Recipe not found' });

	expect(agent.snapshot().filter((entry) => !entry.offPage)).toEqual([]);
	const warning = screen.getByText('Recipe not found');
	expect(warning.querySelector('svg')?.dataset['icon']).toBe('alert');
});
