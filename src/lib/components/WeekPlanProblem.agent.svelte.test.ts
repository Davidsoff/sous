import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test } from 'vitest';
import WeekPlanProblem from './WeekPlanProblem.svelte';

const agent = createAgent();

test('an agent reads why the plan of this week does not show, with no control to use', () => {
	render(WeekPlanProblem, { message: 'The week menu cannot be read: EISDIR' });
	expect(agent.snapshot()).toEqual([]);
	const problem = screen.getByRole('note', { name: 'Couldn’t read this week’s plan' });
	expect(problem.textContent).toContain('The week menu cannot be read: EISDIR');
	expect(problem.dataset['tone']).toBe('error');
});
