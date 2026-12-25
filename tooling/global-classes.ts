import { parse, type AST } from 'svelte/compiler';

// A class that one Svelte file styles with an unscoped :global(), and that another file uses or styles in the same way.
// The style stays in the document after a client navigation, so it then changes the elements of the other file.
export interface SharedGlobalClass {
	file: string;
	line: number;
	className: string;
	others: string[];
}

type Node = Record<string, unknown> & { type?: string };

// :not(.a) does not select an element with the class a, so the classes in it do not count.
const isNot = ({ type, name }: Node) => type === 'PseudoClassSelector' && name === 'not';

// Each object in the value, at any depth, without the content of :not(). A syntax node is an object with a type.
function* nodes(value: unknown): Generator<Node> {
	if (typeof value !== 'object' || value === null || isNot(value as Node)) return;
	yield value as Node;
	for (const child of Object.values(value)) yield* nodes(child);
}

// The strings that can hold a class name: the text, the string literals, the templates and the object keys of a class attribute.
function classText(node: Node): unknown {
	if (node.type === 'Text') return node['data'];
	if (node.type === 'Literal') return node['value'];
	if (node.type === 'TemplateElement') return (node['value'] as { cooked: string }).cooked;
	return node.type === 'Property' ? (node['key'] as { name?: string }).name : undefined;
}

function usedClasses(fragment: AST.Fragment) {
	const used = new Set<unknown>();
	for (const node of nodes(fragment)) {
		if (node.type === 'ClassDirective') used.add(node['name']);
		if (node.type !== 'Attribute' || !/class$/iv.test(String(node['name']))) continue;
		const names = nodes(node['value']).flatMap((part) => String(classText(part)).split(/\s+/v));
		for (const name of names) used.add(name);
	}
	return used;
}

const isGlobal = (selector: AST.CSS.SimpleSelector): selector is AST.CSS.PseudoClassSelector =>
	selector.type === 'PseudoClassSelector' && selector.name === 'global';
const isPseudo = (selector: AST.CSS.SimpleSelector) => selector.type.startsWith('Pseudo');

const firstClass = (value: unknown) => nodes(value).find((node) => node.type === 'ClassSelector')?.['name'] as string | undefined;

// The first class of a selector, one for each selector in a list :global(.a, .b). A selector is scoped if it has no :global, or if a part
// other than a pseudo-class is outside :global. A :global without arguments makes all that follows it global.
function leadingClasses({ children }: AST.CSS.ComplexSelector, isInGlobalBlock: boolean) {
	const selectors = children.flatMap((relative) => relative.selectors);
	const blockStart = selectors.findIndex((selector) => isGlobal(selector) && selector.args === null);
	const isBlock = isInGlobalBlock || blockStart !== -1;
	const outside = selectors.slice(0, isBlock ? Math.max(blockStart, 0) : selectors.length);
	const leading = selectors.find((selector) => firstClass(selector) !== undefined);
	const alternatives = leading && isGlobal(leading) && leading.args ? leading.args.children : [leading];
	return {
		isScoped: outside.some((selector) => !isPseudo(selector)) || !(isBlock || selectors.some((selector) => isGlobal(selector))),
		isBlock,
		classNames: alternatives.map((alternative) => firstClass(alternative)).filter((name) => name !== undefined)
	};
}

// The classes that lead an unscoped selector, with the position of the rule. A nested rule reaches another file only if its parent has no
// class and is not scoped.
function* globalClasses(children: unknown[], isInGlobalBlock = false): Generator<{ className: string; start: number }> {
	for (const child of children as (AST.CSS.Atrule | AST.CSS.Rule | AST.CSS.Declaration)[]) {
		if (child.type === 'Atrule') yield* globalClasses(child.block?.children ?? [], isInGlobalBlock);
		if (child.type !== 'Rule') continue;
		const selectors = child.prelude.children
			.map((selector) => leadingClasses(selector, isInGlobalBlock))
			.filter(({ isScoped }) => !isScoped);
		const classNames = selectors.flatMap((selector) => selector.classNames);
		for (const className of classNames) yield { className, start: child.start };
		const classless = selectors.find((selector) => selector.classNames.length === 0);
		if (classless) yield* globalClasses(child.block.children, classless.isBlock);
	}
}

export function sharedGlobalClasses(files: { name: string; source: string }[]): SharedGlobalClass[] {
	const parsed = files.map(({ name, source }) => {
		const { css, fragment } = parse(source, { modern: true });
		return { name, source, styled: globalClasses(css?.children ?? []).toArray(), used: usedClasses(fragment) };
	});
	const problems = parsed.flatMap(({ name, source, styled }) => {
		const elsewhere = parsed.filter((other) => other.name !== name);
		return styled.map(({ className, start }) => {
			const others = elsewhere.filter(
				({ used, styled: theirs }) => used.has(className) || theirs.some((style) => style.className === className)
			);
			return { file: name, line: source.slice(0, start).split('\n').length, className, others: others.map((other) => other.name) };
		});
	});
	return problems.filter(({ others }) => others.length > 0);
}
