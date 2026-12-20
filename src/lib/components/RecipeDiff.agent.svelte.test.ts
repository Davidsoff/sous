import { render, screen, within } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test } from 'vitest';
import { lineDiff } from '../ui/diff';
import RecipeDiff from './RecipeDiff.svelte';

const agent = createAgent();

test('an agent reads which lines were added or removed, with no control to use', async () => {
	const { rerender } = render(RecipeDiff, {
		lines: lineDiff('Boil @water{}.\nAdd @salt{}.\n\n', 'Boil @water{}.\nAdd @pepper{}.\n\n'),
		label: 'Changes'
	});

	expect(agent.snapshot().filter((entry) => !entry.offPage)).toEqual([]);
	expect(screen.getByText(/1 line added/v).textContent).toBe('1 line added');
	expect(screen.getByText(/1 line removed/v).textContent).toBe('1 line removed');
	const lines = within(screen.getByRole('list', { name: 'Changes' })).getAllByRole('listitem');
	expect(lines.map((line) => [line.dataset['kind'], line.textContent.replaceAll(/\s+/gv, ' ').trim()])).toEqual([
		['same', 'Boil @water{}.'],
		['removed', '− Removed: Add @salt{}.'],
		['added', '+ Added: Add @pepper{}.'],
		['same', '']
	]);

	await rerender({ lines: lineDiff('a\nb', 'c\nd\ne') });
	expect(screen.getByText(/lines added/v).textContent).toBe('3 lines added');
	expect(screen.getByText(/lines removed/v).textContent).toBe('2 lines removed');

	await rerender({ lines: lineDiff('a', 'a') });
	expect(screen.queryByRole('list')).toBeNull();
	expect(screen.getByText(/No changes/v)).toBeTruthy();
});
