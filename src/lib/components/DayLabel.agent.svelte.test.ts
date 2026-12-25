import { render } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test } from 'vitest';
import DayLabel from './DayLabel.svelte';

const agent = createAgent();

function label() {
	const element = document.querySelector<HTMLElement>('.day-label');
	return {
		hidden: element?.querySelector('.visually-hidden')?.textContent,
		text: element?.querySelector('[aria-hidden]')?.textContent,
		day: element?.dataset['day'],
		gray: element?.dataset['gray']
	};
}

test('each form shows the short name of the day and says what the date means, with no control for an agent', async () => {
	const hidden = 'Needed on Thursday 24 December';
	const view = render(DayLabel, { date: '2026-12-24', meaning: 'Needed on' });
	expect(agent.snapshot()).toEqual([]);
	expect(label()).toEqual({ hidden, text: 'Thu', day: 'Thu', gray: undefined });

	await view.rerender({ form: 'date' });
	expect(label().text).toBe('Thu 24');
	await view.rerender({ form: 'month', gray: true });
	expect(label()).toEqual({ hidden, text: 'Thu 24 Dec', day: undefined, gray: 'true' });
});
