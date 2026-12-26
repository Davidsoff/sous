import { AST_NODE_TYPES, ASTUtils, ESLintUtils, TSESLint, type TSESTree } from '@typescript-eslint/utils';
import type { Rule } from 'eslint';
import ts from 'typescript';

// The coverage provider reads these hints (tooling/coverage-ignore-hints.test.ts).
const HINT = /(?:istanbul|[cv]8|node:coverage)\s+ignore(?:\s+\w+)?/v;
const REASON = /\s--\s+\S/v;

const coverageIgnoreReason: Rule.RuleModule = {
	meta: {
		type: 'problem',
		docs: { description: 'Require a reason after a coverage ignore hint, as for an ESLint disable comment.' },
		messages: { missingReason: 'Give a reason for the coverage ignore hint: write "{{hint}} -- <reason>".' },
		schema: []
	},
	create(context) {
		const { sourceCode } = context;
		return {
			Program() {
				for (const comment of sourceCode.getAllComments()) {
					const hint = HINT.exec(comment.value);
					if (hint === null || REASON.test(comment.value.slice(hint.index + hint[0].length))) continue;
					/* v8 ignore next -- ESLint gives every comment a location; the fallback only satisfies the ESTree type. */
					context.report({ loc: comment.loc ?? sourceCode.ast.loc, messageId: 'missingReason', data: { hint: hint[0] } });
				}
			}
		};
	}
};

// A key of a literal type names a known property. A key of type string can also name a member of Object.prototype.
function isOpenString(type: ts.Type) {
	return (type.isUnion() ? type.types : [type]).some((part) => (part.flags & ts.TypeFlags.StringLike) !== 0 && !part.isStringLiteral());
}

// The test that must be true before the code runs the child of this parent.
function guardOf(parent: TSESTree.Node, child: TSESTree.Node) {
	if ((parent.type === AST_NODE_TYPES.ConditionalExpression || parent.type === AST_NODE_TYPES.IfStatement) && parent.consequent === child)
		return parent.test;
	if (parent.type === AST_NODE_TYPES.LogicalExpression && parent.operator === '&&' && parent.right === child) return parent.left;
	return null;
}

// `Object.name` or `Object['name']`.
function isObjectMember(node: TSESTree.Node, name: string) {
	return (
		node.type === AST_NODE_TYPES.MemberExpression &&
		node.object.type === AST_NODE_TYPES.Identifier &&
		node.object.name === 'Object' &&
		ASTUtils.getPropertyName(node) === name
	);
}

// `Object.create(null)`, also inside `as`.
function isNullPrototype(node: TSESTree.Expression) {
	const call = node.type === AST_NODE_TYPES.TSAsExpression ? node.expression : node;
	const prototype = (call.type === AST_NODE_TYPES.CallExpression && isObjectMember(call.callee, 'create') ? call.arguments : []).at(0);
	return prototype?.type === AST_NODE_TYPES.Literal && prototype.raw === 'null';
}

function isWrite(node: TSESTree.MemberExpression) {
	return node.parent.type === AST_NODE_TYPES.AssignmentExpression && node.parent.operator === '=' && node.parent.left === node;
}

const noPlainObjectLookup: TSESLint.RuleModule<'prototypeLookup'> = {
	meta: {
		type: 'problem',
		docs: { description: 'Disallow a lookup by a string key on an object that has Object.prototype as its prototype.' },
		messages: {
			prototypeLookup:
				'A lookup by a string key on a plain object also finds the members of Object.prototype, for example "toString". Use a Map, or check the key with Object.hasOwn.'
		},
		schema: []
	},
	create(context) {
		const { sourceCode } = context;
		const services = ESLintUtils.getParserServices(context);
		const checker = services.program.getTypeChecker();
		// The type of Object.create(null) is any, so a declaration gives it the type of a plain object.
		const hasNullPrototype = ({ object }: TSESTree.MemberExpression) => {
			const variable = object.type === AST_NODE_TYPES.Identifier ? ASTUtils.findVariable(sourceCode.getScope(object), object) : null;
			const definition = variable?.defs[0]?.node;
			return definition?.type === AST_NODE_TYPES.VariableDeclarator && definition.init !== null && isNullPrototype(definition.init);
		};
		// Two expressions are the same when their tokens are the same, whatever the spaces, comments and line breaks.
		const tokens = (node: TSESTree.Node) => sourceCode.getTokens(node).map((token) => token.value);
		const isSame = (a: TSESTree.Node, b: TSESTree.Node) => tokens(a).join(' ') === tokens(b).join(' ');
		// `Object.hasOwn(object, key)` for the object and the key of the lookup.
		const isHasOwn = (test: TSESTree.Expression, { object, property }: TSESTree.MemberExpression) => {
			const guardArguments = test.type === AST_NODE_TYPES.CallExpression && isObjectMember(test.callee, 'hasOwn') ? test.arguments : [];
			const [target, key] = [guardArguments.at(0), guardArguments.at(1)];
			return target !== undefined && key !== undefined && isSame(target, object) && isSame(key, property);
		};
		const isGuarded = (node: TSESTree.MemberExpression) => {
			let child: TSESTree.Node = node;
			for (const parent of sourceCode.getAncestors(node).toReversed()) {
				const test = guardOf(parent, child);
				if (test !== null && isHasOwn(test, node)) return true;
				child = parent;
			}
			return false;
		};
		return {
			'MemberExpression[computed=true]'(node: TSESTree.MemberExpression) {
				const objectType = checker.getApparentType(services.getTypeAtLocation(node.object));
				const isPlainLookup = objectType.getStringIndexType() !== undefined && isOpenString(services.getTypeAtLocation(node.property));
				if (isPlainLookup && !isWrite(node) && !hasNullPrototype(node) && !isGuarded(node))
					context.report({ node, messageId: 'prototypeLookup' });
			}
		};
	}
};

const MODULE_SCRIPT = 'SvelteScriptElement:has(SvelteAttribute[key.name="module"])';
const CLASS_TYPES = new Set([AST_NODE_TYPES.ClassDeclaration, AST_NODE_TYPES.ClassExpression]);
const STATE_CALL = 'CallExpression:matches([callee.name="$state"], [callee.object.name="$state"][callee.property.name="raw"])';

const noModuleState: TSESLint.RuleModule<'moduleState'> = {
	meta: {
		type: 'problem',
		docs: { description: 'Disallow $state, and an instance of a class with a $state field, at module level.' },
		messages: {
			moduleState:
				'Module-level state is one instance for all requests and components. Put the state in a class, and provide an instance through context, as src/lib/ui/current-weeks.svelte.ts does.'
		},
		schema: []
	},
	create(context) {
		const { sourceCode } = context;
		// The instance script and the markup of a component have the module scope too, but run once for each component.
		const root = context.filename.endsWith('.svelte') ? MODULE_SCRIPT : 'Program';
		const stateClasses = new Set<TSESTree.Node | null | undefined>();
		const isModuleLevel = (node: TSESTree.Node) => sourceCode.getScope(node).variableScope.type === TSESLint.Scope.ScopeType.module;
		return {
			[`${root} ${STATE_CALL}`](node: TSESTree.CallExpression) {
				if (isModuleLevel(node)) {
					context.report({ node, messageId: 'moduleState' });
					return;
				}
				const ancestors = sourceCode.getAncestors(node);
				// Svelte allows $state only in a variable, in a class field and in an assignment to a field in the constructor.
				const holder = ancestors.findLast(({ type }) => !type.startsWith('TS'));
				if (holder?.type !== AST_NODE_TYPES.VariableDeclarator)
					stateClasses.add(ancestors.findLast((ancestor) => CLASS_TYPES.has(ancestor.type)));
			},
			// A class comes before its module-level instances, so the set is complete here.
			[`${root} NewExpression[callee.type="Identifier"]`](node: TSESTree.NewExpression & { callee: TSESTree.Identifier }) {
				const definition = ASTUtils.findVariable(sourceCode.getScope(node), node.callee)?.defs[0]?.node;
				const instanceClass = definition?.type === AST_NODE_TYPES.VariableDeclarator ? definition.init : definition;
				if (isModuleLevel(node) && stateClasses.has(instanceClass)) context.report({ node, messageId: 'moduleState' });
			}
		};
	}
};

// The typescript-eslint plugin type accepts the rules of ESLint and of typescript-eslint.
export const plugin: TSESLint.FlatConfig.Plugin = {
	rules: {
		'coverage-ignore-reason': coverageIgnoreReason,
		'no-module-state': noModuleState,
		'no-plain-object-lookup': noPlainObjectLookup
	}
};
