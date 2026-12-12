import { render, screen, within } from '@testing-library/svelte';
import { expect, test } from 'vitest';
import { lineDiff } from '../ui/diff';
import RecipeDiff from './RecipeDiff.svelte';

test('lists every line and says which were added or removed', () => {
	render(RecipeDiff, { lines: lineDiff('Boil @water{}.\nAdd @salt{}.\n\n', 'Boil @water{}.\nAdd @pepper{}.\n\n'), label: 'Changes' });
	expect(screen.getByText(/1 line added/v).textContent).toBe('1 line added');
	expect(screen.getByText(/1 line removed/v).textContent).toBe('1 line removed');
	const lines = within(screen.getByRole('list', { name: 'Changes' })).getAllByRole('listitem');
	expect(lines.map((line) => [line.dataset['kind'], line.textContent.replaceAll(/\s+/gv, ' ').trim()])).toEqual([
		['same', 'Boil @water{}.'],
		['removed', '− Removed: Add @salt{}.'],
		['added', '+ Added: Add @pepper{}.'],
		['same', '']
	]);
});

test('counts several lines in the plural', () => {
	render(RecipeDiff, { lines: lineDiff('a\nb', 'c\nd\ne'), label: 'Changes' });
	expect(screen.getByText(/lines added/v).textContent).toBe('3 lines added');
	expect(screen.getByText(/lines removed/v).textContent).toBe('2 lines removed');
});

test('says when nothing changed', () => {
	render(RecipeDiff, { lines: lineDiff('a', 'a'), label: 'Changes' });
	expect(screen.queryByRole('list')).toBeNull();
	expect(screen.getByText(/No changes/v)).toBeTruthy();
});
