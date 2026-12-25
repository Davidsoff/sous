import { expect, test } from 'vitest';
import { sharedGlobalClasses } from './global-classes';

const file = (name: string, markup: string, css = '') => ({ name, source: `${markup}\n<style>${css}</style>` });

test('a class in an unscoped :global() is a problem if another file uses it', () => {
	const files = [
		file('Plan.svelte', '<Menu class="actions" />', '\n:global(.actions) { height: 28px; }\n'),
		file('Shopping.svelte', '<Menu class="row actions" />'),
		file('Pantry.svelte', '<Menu class="actions-row" title="actions" />', ':global(.other) {}')
	];
	expect(sharedGlobalClasses(files)).toEqual([{ file: 'Plan.svelte', line: 3, className: 'actions', others: ['Shopping.svelte'] }]);
});

test.each([
	['an expression', '<div class={isOpen ? "a" : "actions"}></div>'],
	['a list', '<div class={["a", isOpen && "actions"]}></div>'],
	['an object', '<div class={{ actions: isOpen }}></div>'],
	['a quoted object key', '<div class={{ "actions": isOpen }}></div>'],
	['a template', '<div class={`a actions ${tone}`}></div>'],
	['mixed text', '<div class="actions {tone}"></div>'],
	['a class directive', '<div class:actions={isOpen}></div>'],
	['a class prop of another name', '<Menu triggerClass="actions" />'],
	['a nested element', '{#if isOpen}<p><b class="actions">x</b></p>{/if}']
])('another file uses a class through %s', (_name, markup) => {
	const files = [file('Plan.svelte', '', ':global(.actions) {}'), file('Other.svelte', markup)];
	expect(sharedGlobalClasses(files).map(({ others }) => others)).toEqual([['Other.svelte']]);
});

test('a class that two files style in an unscoped :global() is a problem in both', () => {
	const files = [file('A.svelte', '', ':global(.actions) {}'), file('B.svelte', '', '@media print { :global(.actions svg) {} }')];
	expect(sharedGlobalClasses(files).map(({ file: name, others }) => [name, others])).toEqual([
		['A.svelte', ['B.svelte']],
		['B.svelte', ['A.svelte']]
	]);
});

test.each([
	['a list', ':global(.x, .actions) {}'],
	['a pseudo-class after it', ':global(.actions):hover {}'],
	['a class pair', ':global(.actions.open) {}'],
	['an element before it', ':global(body .actions) {}'],
	['a :global block', ':global { .actions {} }'],
	['a :global prefix', ':global .actions {}'],
	['a nested rule', ':global(body) { :global(.actions) {} }']
])('an unscoped rule can have %s', (_name, css) => {
	const files = [file('Plan.svelte', '', css), file('Other.svelte', '<p class="actions open">x</p>')];
	expect(sharedGlobalClasses(files).map(({ className }) => className)).toEqual(['actions']);
});

test.each([
	['a scoped ancestor', '.plan :global(.actions) {}'],
	['a scoped descendant', ':global(.actions) .own {}'],
	['a scoped part', '.plan:global(.actions) {}'],
	['a nested rule of a scoped rule', '.plan { :global(.actions) {} }'],
	['another global ancestor', ':global(.plan .actions) {}'],
	['a nested rule of a global class', ':global(.plan) { :global(.actions) {} }'],
	['no class', ':global(:root) {}'],
	['the class in :not()', ':global(button:not(.actions)) {}'],
	['no :global', ':not(.actions) {}'],
	['no block', '@layer actions;']
])('a rule with %s does not reach the class in another file', (_name, css) => {
	const files = [file('Plan.svelte', '', css), file('Other.svelte', '<p class="actions">x</p>')];
	expect(sharedGlobalClasses(files)).toEqual([]);
});

test('a file without a style block has no problem', () => {
	expect(sharedGlobalClasses([{ name: 'A.svelte', source: '<p class="a">x</p>' }])).toEqual([]);
});
