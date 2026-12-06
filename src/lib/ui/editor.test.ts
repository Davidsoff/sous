import { describe, expect, it } from 'vitest';
import { insertSnippet, NEW_RECIPE } from './editor';

function apply(text: string, selection: string | null, kind: Parameters<typeof insertSnippet>[3]) {
	const start = selection === null ? text.indexOf('|') : text.indexOf(selection);
	const clean = selection === null ? text.replace('|', '') : text;
	const end = selection === null ? start : start + selection.length;
	const edit = insertSnippet(clean, start, end, kind);
	return { text: edit.text, selected: edit.text.slice(edit.selectionStart, edit.selectionEnd), edit };
}

describe('insertSnippet', () => {
	it('marks ingredients', () => {
		expect(apply('Add | now', null, 'ingredient')).toMatchObject({ text: 'Add @ingredient{} now', selected: 'ingredient' });
		const marked = apply('Add the flour now', 'flour', 'ingredient');
		expect(marked.text).toBe('Add the @flour{} now');
		expect(marked.edit.selectionStart).toBe('Add the @flour{'.length);
		expect(marked.edit.selectionEnd).toBe(marked.edit.selectionStart);
	});

	it('marks cookware and timers', () => {
		expect(apply('Use a |.', null, 'cookware')).toMatchObject({ text: 'Use a #pan{}.', selected: 'pan' });
		expect(apply('Use a wok.', 'wok', 'cookware')).toMatchObject({ text: 'Use a #wok{}.', selected: 'wok' });
		expect(apply('Cook for |.', null, 'timer')).toMatchObject({ text: 'Cook for ~{10%minutes}.', selected: '10' });
		expect(apply('Cook for 25.', '25', 'timer')).toMatchObject({ text: 'Cook for ~{25%minutes}.', selected: '25' });
		expect(apply('Cook gently.', 'gently', 'timer')).toMatchObject({ text: 'Cook ~{10%minutes}.', selected: '10' });
		expect(apply('Cook for 5 min.', ' 5 ', 'timer')).toMatchObject({ text: 'Cook for~{5%minutes}min.', selected: '5' });
		expect(apply('Cook about 5.', 'about 5', 'timer')).toMatchObject({ text: 'Cook ~{10%minutes}.', selected: '10' });
	});

	it('puts sections and notes on their own line', () => {
		expect(apply('|', null, 'section')).toMatchObject({ text: '== Section ==', selected: '== Section ==' });
		expect(apply('Step one.|Step two.', null, 'section').text).toBe('Step one.\n\n== Section ==\n\nStep two.');
		expect(apply('Step one.\n|\nStep two.', null, 'note').text).toBe('Step one.\n\n> Note\n\nStep two.');
		expect(apply('Step one.\n\n|\n\nStep two.', null, 'note').text).toBe('Step one.\n\n> Note\n\nStep two.');
		const titled = apply('Intro\nDough', 'Dough', 'section');
		expect(titled).toMatchObject({ text: 'Intro\n\n== Dough ==', selected: '== Dough ==' });
	});

	it('has a starter recipe', () => {
		expect(NEW_RECIPE).toContain('@flour{250%g}');
	});
});
