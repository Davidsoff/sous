import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test } from 'vitest';
import Host from '../../test/fixtures/EmptyStateHost.svelte';
import { recordFollowedLinks } from '../../test/follow';

const agent = createAgent();

const followed = recordFollowedLinks();

test('an agent reads an empty state and follows its action', async () => {
	const { container } = render(Host);

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	expect(entries.map((entry) => entry.label)).toEqual(['Import a recipe']);
	expect(screen.getByRole('heading', { level: 2, name: 'Nothing planned' })).toBeTruthy();
	expect(screen.getByText('Add a recipe to a day to start.')).toBeTruthy();
	const icon = container.querySelector('svg');
	expect(icon?.getAttribute('aria-hidden')).toBe('true');
	expect(icon?.dataset['icon']).toBe('plan');

	const result = await agent.act({ steps: [{ ref: 'Import a recipe', action: 'press' }] });
	expect(result.ok, result.error?.message).toBe(true);
	expect(followed).toEqual(['/import']);
});
