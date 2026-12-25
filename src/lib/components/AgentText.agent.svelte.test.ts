import { render } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { createRawSnippet } from 'svelte';
import { expect, test } from 'vitest';
import AgentText from './AgentText.svelte';

const agent = createAgent();

test('an agent reads plain text as one entry without actions, and does not read hidden text', () => {
	const children = createRawSnippet(() => ({ render: () => '<p>Needed on Thursday <span aria-hidden="true">Thu</span> 2 recipes</p>' }));
	render(AgentText, { children });
	expect(agent.snapshot()).toEqual([expect.objectContaining({ component: 'text', label: 'Needed on Thursday 2 recipes', actions: [] })]);
});
