export type DiffKind = 'same' | 'added' | 'removed';

export interface DiffLine {
	kind: DiffKind;
	text: string;
	before: number | null;
	after: number | null;
}

export function splitLines(text: string): string[] {
	if (text === '') return [];
	const lines = text.replace(/\r\n?/g, '\n').split('\n');
	if (lines.at(-1) === '') lines.pop();
	return lines;
}

// Classic LCS table; recipes are short enough that O(n·m) is fine.
export function lineDiff(before: string, after: string): DiffLine[] {
	const a = splitLines(before);
	const b = splitLines(after);
	const lengths = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
	for (let i = a.length - 1; i >= 0; i--) {
		for (let j = b.length - 1; j >= 0; j--) {
			lengths[i][j] = a[i] === b[j] ? lengths[i + 1][j + 1] + 1 : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
		}
	}
	const result: DiffLine[] = [];
	let i = 0;
	let j = 0;
	while (i < a.length && j < b.length) {
		if (a[i] === b[j]) {
			result.push({ kind: 'same', text: a[i], before: i + 1, after: j + 1 });
			i++;
			j++;
		} else if (lengths[i + 1][j] >= lengths[i][j + 1]) {
			result.push({ kind: 'removed', text: a[i], before: i + 1, after: null });
			i++;
		} else {
			result.push({ kind: 'added', text: b[j], before: null, after: j + 1 });
			j++;
		}
	}
	for (; i < a.length; i++) result.push({ kind: 'removed', text: a[i], before: i + 1, after: null });
	for (; j < b.length; j++) result.push({ kind: 'added', text: b[j], before: null, after: j + 1 });
	return result;
}

export function hasChanges(lines: DiffLine[]): boolean {
	return lines.some((line) => line.kind !== 'same');
}

export function diffStats(lines: DiffLine[]): { added: number; removed: number } {
	return {
		added: lines.filter((line) => line.kind === 'added').length,
		removed: lines.filter((line) => line.kind === 'removed').length
	};
}
