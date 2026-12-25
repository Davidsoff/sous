import { render, screen, within } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test } from 'vitest';
import Notice from './Notice.svelte';

const agent = createAgent();

test('an agent reads a notice with an icon, a title and its messages, with no control to use', async () => {
	const { rerender } = render(Notice, { role: 'status', title: 'Problems in the list', messages: ['No name', 'No name'] });

	expect(agent.snapshot().filter((entry) => !entry.offPage)).toEqual([]);
	const notice = screen.getByRole('status', { name: 'Problems in the list' });
	expect(notice.querySelector('svg')?.dataset['icon']).toBe('alert');
	expect(within(notice).getByText('Problems in the list')).toBeTruthy();
	expect(notice.dataset['tone']).toBe('warning');
	const items = within(notice).getAllByRole('listitem');
	expect(items.map((item) => item.textContent)).toEqual(['No name', 'No name']);

	await rerender({ role: 'alert', tone: 'error', title: 'Couldn’t read the page', messages: ['The site did not answer.'] });
	const failure = screen.getByRole('alert', { name: 'Couldn’t read the page' });
	expect(failure.dataset['tone']).toBe('error');
	expect(within(failure).queryByRole('list')).toBeNull();
	expect(within(failure).getByText('The site did not answer.')).toBeTruthy();
});
