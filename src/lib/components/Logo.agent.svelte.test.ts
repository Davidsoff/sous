import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test } from 'vitest';
import Logo from './Logo.svelte';

const agent = createAgent();

test('an agent reads the name Sous as text, with no control to use', () => {
	const { container } = render(Logo);

	expect(agent.snapshot().filter((entry) => !entry.offPage)).toEqual([]);
	expect(screen.getByText('Sous').tagName).toBe('SPAN');
	const mark = container.querySelector('svg');
	expect(mark?.getAttribute('aria-hidden')).toBe('true');
	expect(mark?.getAttribute('focusable')).toBe('false');
	expect(container.querySelector('.logo')?.getAttribute('style')).toBeNull();
});
