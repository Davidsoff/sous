import type { CoverageOptions } from 'vitest/node';

type Node = Record<string, unknown>;

function isNode(value: unknown): value is Node {
	return typeof value === 'object' && value !== null;
}

// A member of `import * as $ from 'svelte/internal/client'`, which the module runner names __vite_ssr_import_<n>__.
function isInternal(node: unknown, names: ReadonlySet<string>) {
	return (
		isNode(node) &&
		isNode(node.object) &&
		isNode(node.property) &&
		String(node.object.name).startsWith('__vite_ssr_import_') &&
		names.has(String(node.property.name))
	);
}

function isEmptyFallback(node: Node) {
	return node.operator === '??' && (node.right as Node).value === '';
}

const TEXT_SINKS: ReadonlySet<string> = new Set(['set_text', 'set_attribute', 'set_class', 'set_style', 'set_value']);
const DOCUMENT: ReadonlySet<string> = new Set(['document']);
const META: ReadonlySet<string> = new Set(['add_svelte_meta']);
const NOOP: ReadonlySet<string> = new Set(['noop']);

function removeFallbacks(template: Node) {
	if (template.type !== 'TemplateLiteral') return;
	const expressions = template.expressions as Node[];
	for (const [index, expression] of expressions.entries()) if (isEmptyFallback(expression)) expressions[index] = expression.left as Node;
}

// $.document.title = `${title ?? ''} · Sous`, or $.document.title = title ?? '' when the title has no text.
function removePageTitleFallbacks(assignment: Node) {
	const title = assignment.right as Node;
	removeFallbacks(title);
	if (isEmptyFallback(title)) assignment.right = title.left;
}

// In dev mode, Svelte wraps each component call: $.add_svelte_meta(() => Child(anchor, { get label() { return `…` } }), 'component', …).
function removeGetterFallbacks(meta: Node) {
	const [render] = meta.arguments as Node[];
	const [, properties] = (render.body as Node).arguments as Node[];
	if (properties.type !== 'ObjectExpression') return;
	for (const property of properties.properties as Node[]) {
		if (property.kind !== 'get') continue;
		const [statement] = ((property.value as Node).body as Node).body as Node[];
		removeFallbacks(statement.argument as Node);
	}
}

// A snippet compiles to a function ($$anchor, item = $.noop): the default is for a missing argument.
function removeSnippetDefaults(node: Node) {
	const parameters = node.params as Node[] | undefined;
	if (parameters?.[0]?.name !== '$$anchor') return;
	for (const [index, parameter] of parameters.entries()) if (isInternal(parameter.right, NOOP)) parameters[index] = parameter.left as Node;
}

function rewrite(node: Node) {
	removeSnippetDefaults(node);
	if (isInternal(node.callee, META)) removeGetterFallbacks(node);
	if (isInternal(node.callee, TEXT_SINKS)) for (const argument of node.arguments as Node[]) removeFallbacks(argument);
	if (isNode(node.left) && isInternal(node.left.object, DOCUMENT)) removePageTitleFallbacks(node);
}

// The server compile of a component: function Page($$renderer, $$props), and each snippet that it moves out of the component.
// The walker gives a method as its MethodDefinition or Property node, which has no params.
function isServerRender(node: Node) {
	const parameters = node.params as Node[] | undefined;
	return parameters?.[0]?.name === '$$renderer';
}

const scanned = new WeakSet<Node>();

function scan(node: Node) {
	scanned.add(node);
	rewrite(node);
	for (const child of Object.values(node).flat()) if (isNode(child)) scan(child);
}

// Replaces each compiler fallback with its operand before the walker reaches it. To hide the fallback would also
// hide a branch that a person wrote in the operand, because the walker joins a chain of `??` into one branch.
// Coverage measures a component on its client compile only. The server compile has the same source, but on the server
// each state has its initial value, so a server-render test cannot reach the branches that test a later state.
export const ignoreSvelteCompilerBranches: NonNullable<CoverageOptions['ignoreNode']> = (node) => {
	const root = node as unknown as Node;
	if (!scanned.has(root)) scan(root);
	return isServerRender(root) ? 'ignore-this-and-nested-nodes' : false;
};
