export type SnippetKind = 'ingredient' | 'cookware' | 'timer' | 'section' | 'note';

export interface Edit {
	text: string;
	selectionStart: number;
	selectionEnd: number;
}

// The line breaks that put a blank line between the new line and the text next to it.
function gap(isSeparated: boolean, hasLineBreak: boolean): string {
	if (isSeparated) return '';
	return hasLineBreak ? '\n' : '\n\n';
}

function onOwnLine(text: string, start: number, end: number, line: string): Edit {
	const before = text.slice(0, start);
	const after = text.slice(end);
	const lead = gap(before === '' || before.endsWith('\n\n'), before.endsWith('\n'));
	const trail = gap(after === '' || after.startsWith('\n\n'), after.startsWith('\n'));
	const at = before.length + lead.length;
	return { text: `${before}${lead}${line}${trail}${after}`, selectionStart: at, selectionEnd: at + line.length };
}

export function insertSnippet(text: string, start: number, end: number, kind: SnippetKind): Edit {
	const selected = text.slice(start, end).trim();
	const before = text.slice(0, start);
	const after = text.slice(end);
	const place = (prefix: string, value: string, suffix: string): Edit => {
		const at = before.length + prefix.length;
		return { text: `${before}${prefix}${value}${suffix}${after}`, selectionStart: at, selectionEnd: at + value.length };
	};
	switch (kind) {
		case 'ingredient': {
			if (!selected) return place('@', 'ingredient', '{}');
			const token = `@${selected}{`;
			const at = before.length + token.length;
			return { text: `${before}${token}}${after}`, selectionStart: at, selectionEnd: at };
		}
		case 'cookware': {
			return place('#', selected || 'pan', '{}');
		}
		case 'timer': {
			return place('~{', /^\d/v.test(selected) ? selected : '10', '%minutes}');
		}
		case 'section': {
			return onOwnLine(text, start, end, `== ${selected || 'Section'} ==`);
		}
		case 'note': {
			return onOwnLine(text, start, end, `> ${selected || 'Note'}`);
		}
	}
}

// The title line ends in a space, so the cursor lands after it.
const TITLE_LINE = 'title: ';

export const NEW_RECIPE = `---
${TITLE_LINE}
servings: 2
tags: []
---

Describe the first step. Mark ingredients like @flour{250%g} and cookware like #bowl{}.

Set timers like ~{10%minutes}.
`;
