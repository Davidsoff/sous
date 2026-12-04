export type SnippetKind = 'ingredient' | 'cookware' | 'timer' | 'section' | 'note';

export interface Edit {
	text: string;
	selectionStart: number;
	selectionEnd: number;
}

function onOwnLine(text: string, start: number, end: number, line: string): Edit {
	const before = text.slice(0, start);
	const after = text.slice(end);
	const lead = before === '' || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
	const trail = after === '' || after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
	const at = before.length + lead.length;
	return { text: `${before}${lead}${line}${trail}${after}`, selectionStart: at, selectionEnd: at + line.length };
}

/** Wraps the selection in Cooklang markup, or inserts a placeholder and selects it. */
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
		case 'cookware':
			return place('#', selected || 'pan', '{}');
		case 'timer':
			return place('~{', /^\d/.test(selected) ? selected : '10', '%minutes}');
		case 'section':
			return onOwnLine(text, start, end, `== ${selected || 'Section'} ==`);
		case 'note':
			return onOwnLine(text, start, end, `> ${selected || 'Note'}`);
	}
}

export const NEW_RECIPE = `---
title: 
servings: 2
tags: []
---

Describe the first step. Mark ingredients like @flour{250%g} and cookware like #bowl{}.

Set timers like ~{10%minutes}.
`;
