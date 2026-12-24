import { render } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test } from 'vitest';
import Host from '../../test/fixtures/AgentTextHost.svelte';

const agent = createAgent();

function label() {
	const element = document.querySelector<HTMLElement>('.day-label');
	return { text: element?.querySelector('[aria-hidden]')?.textContent, day: element?.dataset['day'], gray: element?.dataset['gray'] };
}

test('an agent reads what the date means, and each form shows the short name of the day', async () => {
	const view = render(Host);
	expect(agent.snapshot()).toEqual([
		expect.objectContaining({ component: 'text', label: 'Needed on Thursday 24 December 2 recipes', actions: [] })
	]);
	expect(label()).toEqual({ text: 'Thu', day: 'Thu', gray: undefined });

	await view.rerender({ form: 'date' });
	expect(label().text).toBe('Thu 24');
	await view.rerender({ form: 'month', gray: true });
	expect(label()).toEqual({ text: 'Thu 24 Dec', day: undefined, gray: 'true' });
	expect(agent.snapshot().map((entry) => entry.label)).toEqual(['Needed on Thursday 24 December 2 recipes']);
});
