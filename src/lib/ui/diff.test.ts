import { describe, expect, it } from 'vitest';
import { diffStats, hasChanges, lineDiff, splitLines } from './diff';

describe('splitLines', () => {
	it('splits on any line ending and drops the final newline', () => {
		expect(splitLines('')).toEqual([]);
		expect(splitLines('a')).toEqual(['a']);
		expect(splitLines('a\n')).toEqual(['a']);
		expect(splitLines('a\r\nb\rc\n')).toEqual(['a', 'b', 'c']);
		expect(splitLines('a\n\n')).toEqual(['a', '']);
		expect(splitLines('\n')).toEqual(['']);
	});
});

const compact = (before: string, after: string) =>
	lineDiff(before, after).map((line) => ({ same: ' ', added: '+', removed: '-' })[line.kind] + line.text);

describe('lineDiff', () => {
	it('numbers each line in the version it belongs to', () => {
		expect(lineDiff('a\nb\nc', 'a\nB\nc\nd')).toEqual([
			{ kind: 'same', text: 'a', before: 1, after: 1 },
			{ kind: 'removed', text: 'b', before: 2, after: null },
			{ kind: 'added', text: 'B', before: null, after: 2 },
			{ kind: 'same', text: 'c', before: 3, after: 3 },
			{ kind: 'added', text: 'd', before: null, after: 4 }
		]);
		expect(lineDiff('x\ny', 'y')).toEqual([
			{ kind: 'removed', text: 'x', before: 1, after: null },
			{ kind: 'same', text: 'y', before: 2, after: 1 }
		]);
		expect(lineDiff('a\nb', '')).toEqual([
			{ kind: 'removed', text: 'a', before: 1, after: null },
			{ kind: 'removed', text: 'b', before: 2, after: null }
		]);
	});

	it('numbers the lines left over at the end of either side', () => {
		expect(lineDiff('a', 'a\nb\nc')).toEqual([
			{ kind: 'same', text: 'a', before: 1, after: 1 },
			{ kind: 'added', text: 'b', before: null, after: 2 },
			{ kind: 'added', text: 'c', before: null, after: 3 }
		]);
		expect(lineDiff('a\nb\nc', 'a')).toEqual([
			{ kind: 'same', text: 'a', before: 1, after: 1 },
			{ kind: 'removed', text: 'b', before: 2, after: null },
			{ kind: 'removed', text: 'c', before: 3, after: null }
		]);
	});

	it('marks every line the same when nothing changed', () => {
		expect(compact('a\nb\n', 'a\nb')).toEqual([' a', ' b']);
	});

	it('handles empty sides', () => {
		expect(compact('', '')).toEqual([]);
		expect(compact('', 'a\nb')).toEqual(['+a', '+b']);
		expect(compact('a\nb', '')).toEqual(['-a', '-b']);
	});

	it('shows a changed line as removed then added', () => {
		expect(compact('a\nb\nc', 'a\nB\nc')).toEqual([' a', '-b', '+B', ' c']);
	});

	it('keeps the longest common run of lines', () => {
		expect(compact('x\na\nb\nc', 'a\nb\ny\nc\nz')).toEqual(['-x', ' a', ' b', '+y', ' c', '+z']);
	});

	it('prefers the longer match over the nearer one', () => {
		expect(compact('a\nb\nc\nd', 'd\na\nb\nc')).toEqual(['+d', ' a', ' b', ' c', '-d']);
		expect(compact('a\nb\nc\nd', 'b\nc\nd\na')).toEqual(['-a', ' b', ' c', ' d', '+a']);
	});

	it('removes before it adds when both are equally good', () => {
		expect(compact('a', 'b')).toEqual(['-a', '+b']);
		expect(compact('a\nc', 'b\nc')).toEqual(['-a', '+b', ' c']);
	});

	it('keeps a shared line after several added lines', () => {
		expect(compact('c', 'a\na\nc')).toEqual(['+a', '+a', ' c']);
	});

	it('matches repeated lines in order', () => {
		expect(compact('a\na\nb', 'a\nb\nb')).toEqual([' a', '-a', ' b', '+b']);
	});
});

describe('hasChanges and diffStats', () => {
	it('count added and removed lines', () => {
		const same = lineDiff('a\nb', 'a\nb');
		expect(hasChanges(same)).toBe(false);
		expect(diffStats(same)).toEqual({ added: 0, removed: 0 });
		const changed = lineDiff('a\nb\nc', 'a\nX\nY');
		expect(hasChanges(changed)).toBe(true);
		expect(diffStats(changed)).toEqual({ added: 2, removed: 2 });
		expect(hasChanges(lineDiff('', 'a'))).toBe(true);
		expect(hasChanges(lineDiff('a', ''))).toBe(true);
		expect(diffStats(lineDiff('', 'a'))).toEqual({ added: 1, removed: 0 });
	});
});
