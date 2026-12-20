import { decode, encode, type SourceMapLine } from '@jridgewell/sourcemap-codec';
import { parseSync, type Plugin } from 'vite';

type Node = Record<string, unknown> & {
	type: string;
	start: number;
	arguments?: unknown;
	body?: unknown;
	callee?: unknown;
	name?: unknown;
	property?: unknown;
	value?: unknown;
};

export interface Compiled {
	code: string;
	map: { mappings: string };
}

// A node of the AST, or another object in it, for example the regex of a literal. walk() visits both.
function isNode(value: unknown): value is Node {
	return typeof value === 'object' && value !== null;
}

function* walk(node: Node): Generator<Node> {
	yield node;
	for (const child of Object.values(node).flat()) if (isNode(child)) yield* walk(child);
}

function position(code: string, offset: number) {
	const before = code.slice(0, offset).split('\n');
	const line = before.length - 1;
	const [last] = before.slice(line) as [string];
	return { line, column: last.length };
}

// $.add_svelte_meta(() => $.if(anchor, ($$render) => { if (…) … }), 'if', Component, line, column)
function ifBlock(node: Node) {
	const [wrapper, kind, , line, column] = node.arguments as [Node, Node, Node, Node, Node];
	if (kind.value !== 'if') return;
	const [, render] = (wrapper.body as Node).arguments as [Node, Node];
	return { render, line: line.value as number, column: column.value as number };
}

function isMetaCall(node: Node) {
	return (
		node.type === 'CallExpression' &&
		(node.callee as Node).type === 'MemberExpression' &&
		((node.callee as Node).property as Node).name === 'add_svelte_meta'
	);
}

// The Svelte compiler maps nothing on the line of `if ($$props.x)` when the test of an {#if} block is a prop or a call,
// so coverage drops that branch. This maps each such `if` to the {#if} tag. The map of a Svelte file has one source.
export function mapIfBlocks(compiled: Compiled): Compiled {
	const lines = decode(compiled.map.mappings);
	const program = parseSync('component.js', compiled.code).program as unknown as Node;
	const blocks = walk(program)
		.filter((node) => isMetaCall(node))
		.map((node) => ifBlock(node))
		.filter((block) => block !== undefined);
	for (const block of blocks) {
		for (const node of walk(block.render)) {
			if (node.type !== 'IfStatement') continue;
			const { line, column } = position(compiled.code, node.start);
			const [segments] = lines.slice(line, line + 1) as [SourceMapLine];
			if (segments.length === 0) lines[line] = [[column, 0, block.line - 1, block.column]];
		}
	}
	return { ...compiled, map: { ...compiled.map, mappings: encode(lines) } };
}

// Adds mapIfBlocks to the output of the Svelte compile plugin.
export function svelteIfBlockMappings(): Plugin {
	return {
		name: 'sous:svelte-if-block-mappings',
		configResolved(config) {
			const transform = config.plugins.find((plugin) => plugin.name === 'vite-plugin-svelte:compile')?.transform;
			if (typeof transform !== 'object') throw new TypeError('The Svelte compile plugin has no transform handler.');
			transform.handler = new Proxy(transform.handler, {
				async apply(target, context, parameters) {
					const compiled = (await Reflect.apply(target, context, parameters)) as Compiled | undefined;
					return compiled && mapIfBlocks(compiled);
				}
			});
		}
	};
}
