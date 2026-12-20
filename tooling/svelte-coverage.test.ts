import { compile } from 'svelte/compiler';
import { moduleRunnerTransform, parseAst } from 'vite';
import { describe, expect, it } from 'vitest';
import { ignoreSvelteCompilerBranches } from './svelte-coverage';

type Node = { type: string; start: number; end: number; init?: unknown; left?: unknown; right?: unknown; value?: unknown } & Record<
	string,
	unknown
>;

function isNode(value: unknown): value is Node {
	return typeof value === 'object' && value !== null && typeof (value as Node).type === 'string';
}

function children(node: Node): Node[] {
	return Object.values(node).flatMap((value) => {
		if (Array.isArray(value)) return value.filter((item) => isNode(item));
		return isNode(value) ? [value] : [];
	});
}

function joinChain(node: unknown, chain: WeakSet<Node>) {
	if (!isNode(node) || node.type !== 'LogicalExpression') return;
	chain.add(node);
	joinChain(node.left, chain);
	joinChain(node.right, chain);
}

const BRANCHES = new Set(['ConditionalExpression', 'IfStatement', 'SwitchStatement', 'AssignmentPattern']);

// The branches that coverage reports for the module, in the pre-order of the walker in ast-v8-to-istanbul:
// the hook sees each function and statement before the nodes inside it, and a chain of logical expressions is one branch.
async function reportedBranches(code: string, filename: string): Promise<string[]> {
	const transformed = await moduleRunnerTransform(code, null, filename, code);
	const output = transformed?.code ?? '';
	const branches: string[] = [];
	const chain = new WeakSet<Node>();
	const methods = new WeakSet<Node>();
	const report = (node: Node) => {
		if (ignoreSvelteCompilerBranches(node as never, 'branch') !== true) branches.push(output.slice(node.start, node.end));
	};
	// The walker gives a method to the hook as its MethodDefinition or Property node, not as the function inside it.
	const isFunction = (node: Node) => {
		if (node.type === 'MethodDefinition' || (node.type === 'Property' && isNode(node.value) && node.value.type === 'FunctionExpression')) {
			methods.add(node.value as Node);
			return true;
		}
		return node.type.includes('Function') && !methods.has(node);
	};
	const visit = (node: Node): void => {
		if (isFunction(node) && ignoreSvelteCompilerBranches(node as never, 'function') === 'ignore-this-and-nested-nodes') return;
		if (node.type === 'VariableDeclarator' && isNode(node.init)) ignoreSvelteCompilerBranches(node.init as never, 'statement');
		if (node.type === 'LogicalExpression' && !chain.has(node)) {
			joinChain(node, chain);
			report(node);
		}
		if (BRANCHES.has(node.type)) report(node);
		if (node.type.endsWith('Statement') && node.type !== 'BlockStatement') ignoreSvelteCompilerBranches(node as never, 'statement');
		for (const child of children(node)) visit(child);
	};
	// eslint-disable-next-line @typescript-eslint/no-deprecated -- the coverage provider parses with parseAstAsync, so the test parses the same way.
	visit(parseAst(output) as unknown as Node);
	return branches;
}

function component(source: string, generate: 'client' | 'server' = 'client') {
	return compile(source, { filename: 'Fixture.svelte', dev: true, runes: true, generate }).js.code;
}

describe('ignoreSvelteCompilerBranches', () => {
	it('hides the compiler fallbacks of text, attribute, page title, component prop and snippet parameter interpolations', async () => {
		for (const { place, source, kept } of [
			{
				place: 'a text interpolation, next to a branch of the script block',
				source: "<script>let { a } = $props(); const shown = a ?? '';</script><p>{a} text {shown}</p>",
				kept: ["$$props.a ?? ''"]
			},
			{
				place: 'a text interpolation around branches that a person wrote',
				source:
					"<script>let { a } = $props();</script><p>{a ?? 'none'} text</p><p>{a ?? null} text</p><p>{a || ''} text</p><p>{a ? 'x' : 'y'} text</p>",
				kept: ["$$props.a ?? 'none'", "$$props.a ?? ''", "$$props.a || ''", "$$props.a ? 'x' : 'y'"]
			},
			{
				place: 'attribute, class, style and value interpolations',
				source:
					'<script>let { a } = $props();</script><p class="x {a}" style="color: {a}" title="{a} {a.length > 1}"></p><input value="{a} q" />',
				kept: []
			},
			{
				place: 'a page title with text',
				source: "<script>let { a } = $props();</script><svelte:head><title>{a} · {a ? 'x' : 'y'}</title></svelte:head>",
				kept: ["$$props.a ? 'x' : 'y'"]
			},
			{
				place: 'a page title without text',
				source: '<script>let { a } = $props();</script><svelte:head><title>{a}</title></svelte:head>',
				kept: []
			},
			{
				place: 'a component prop with text, next to a static prop and a spread',
				source:
					'<script>import Child from \'./Child.svelte\'; let { a } = $props();</script><Child label="{a} z" static="s" />{#if a}<Child {...a} />{/if}',
				kept: ['if ($$props.a) $$render(consequent);']
			},
			{
				place: 'a snippet parameter',
				source: "{#snippet row(item)}<i>{item}</i>{/snippet}{@render row('x')}",
				kept: []
			}
		]) {
			expect(await reportedBranches(component(source), 'Fixture.svelte'), place).toEqual(kept);
		}
	});

	it.each([
		{
			place: 'the markup of a component',
			code: component(
				"<script>let { items, a, b } = $props();</script>{#each items as item (`${item.id ?? ''}`)}<i>{item.id ?? ''}</i>{/each}{#if a}<p>{a ? b : 'none'} text</p>{/if}<p>{`${a || ''} ${a ?? 'none'}`}</p>"
			),
			kept: [
				"item.id ?? ''",
				"__vite_ssr_import_2__.get(item).id ?? ''",
				"$$props.a ? $$props.b : 'none'",
				'if ($$props.a) $$render(consequent);',
				"$$props.a || ''",
				"$$props.a ?? 'none'"
			]
		},
		{
			place: 'a TypeScript module',
			code: [
				"import * as format from './format';",
				"import { noop } from './noop';",
				"export const label = (a, done = noop) => { const [, second] = a; document.title = `${a ?? ''} · Sous`; widget.set_text(`${a ?? ''} y`); return format.join(`${a ?? ''} x`); };",
				"export const props = { get title() { return `${props.a ?? ''}`; } };",
				'export class Box { open(a) { return a ? 1 : 2; } }'
			].join('\n'),
			kept: ['done = __vite_ssr_import_1__.noop', "a ?? ''", "a ?? ''", "a ?? ''", "props.a ?? ''", 'a ? 1 : 2']
		}
	])('keeps the branches that a person wrote in $place', async ({ code, kept }) => {
		expect(await reportedBranches(code, 'fixture.ts')).toEqual(kept);
	});

	it('hides the server compile of a component and of its snippets', async () => {
		const source =
			"<script>let { a } = $props(); let open = $state(false);</script>{#snippet row(item)}<i>{item ?? 'none'}</i>{/snippet}{#if open}<p>{a ? 'x' : 'y'}</p>{/if}{@render row(a)}";
		expect(await reportedBranches(component(source, 'server'), 'Fixture.svelte')).toEqual([]);
	});
});
