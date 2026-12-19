import { defined } from '../cooklang/defined';

type DiffKind = 'same' | 'added' | 'removed';

export interface DiffLine {
	kind: DiffKind;
	text: string;
	before: number | null;
	after: number | null;
}

export function splitLines(text: string): string[] {
	const lines = text.replaceAll(/\r\n?/gv, '\n').split('\n');
	if (lines.at(-1) === '') lines.pop();
	return lines;
}

// Classic LCS table; recipes are short enough that O(n·m) is fine.
export function lineDiff(before: string, after: string): DiffLine[] {
	const a = splitLines(before);
	const b = splitLines(after);
	const width = b.length + 1;
	const lengths = new Uint32Array((a.length + 1) * width);
	const length = (index: number, index_: number) => defined(lengths.at(index * width + index_));
	for (let index = a.length - 1; index >= 0; index--) {
		for (let index_ = b.length - 1; index_ >= 0; index_--) {
			lengths[index * width + index_] =
				a.at(index) === b.at(index_) ? length(index + 1, index_ + 1) + 1 : Math.max(length(index + 1, index_), length(index, index_ + 1));
		}
	}
	const result: DiffLine[] = [];
	let index = 0;
	let index_ = 0;
	for (;;) {
		const left = a.at(index);
		const right = b.at(index_);
		if (left === undefined || right === undefined) break;
		if (left === right) {
			result.push({ kind: 'same', text: left, before: index + 1, after: index_ + 1 });
			index++;
			index_++;
		} else if (length(index + 1, index_) >= length(index, index_ + 1)) {
			result.push({ kind: 'removed', text: left, before: index + 1, after: null });
			index++;
		} else {
			result.push({ kind: 'added', text: right, before: null, after: index_ + 1 });
			index_++;
		}
	}
	for (const [offset, text] of a.slice(index).entries()) result.push({ kind: 'removed', text, before: index + offset + 1, after: null });
	for (const [offset, text] of b.slice(index_).entries()) result.push({ kind: 'added', text, before: null, after: index_ + offset + 1 });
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
