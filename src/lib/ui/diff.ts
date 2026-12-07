export type DiffKind = 'same' | 'added' | 'removed';

export interface DiffLine {
	kind: DiffKind;
	text: string;
	before: number | null;
	after: number | null;
}

export function splitLines(text: string): string[] {
	const lines = text.replaceAll(/\r\n?/g, '\n').split('\n');
	if (lines.at(-1) === '') lines.pop();
	return lines;
}

// Classic LCS table; recipes are short enough that O(n·m) is fine.
export function lineDiff(before: string, after: string): DiffLine[] {
	const a = splitLines(before);
	const b = splitLines(after);
	const lengths = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
	for (let index = a.length - 1; index >= 0; index--) {
		for (let index_ = b.length - 1; index_ >= 0; index_--) {
			lengths[index][index_] =
				a[index] === b[index_] ? lengths[index + 1][index_ + 1] + 1 : Math.max(lengths[index + 1][index_], lengths[index][index_ + 1]);
		}
	}
	const result: DiffLine[] = [];
	let index = 0;
	let index_ = 0;
	while (index < a.length && index_ < b.length) {
		if (a[index] === b[index_]) {
			result.push({ kind: 'same', text: a[index], before: index + 1, after: index_ + 1 });
			index++;
			index_++;
		} else if (lengths[index + 1][index_] >= lengths[index][index_ + 1]) {
			result.push({ kind: 'removed', text: a[index], before: index + 1, after: null });
			index++;
		} else {
			result.push({ kind: 'added', text: b[index_], before: null, after: index_ + 1 });
			index_++;
		}
	}
	for (; index < a.length; index++) result.push({ kind: 'removed', text: a[index], before: index + 1, after: null });
	for (; index_ < b.length; index_++) result.push({ kind: 'added', text: b[index_], before: null, after: index_ + 1 });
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
