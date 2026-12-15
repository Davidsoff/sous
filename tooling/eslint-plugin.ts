import type { ESLint, Rule } from 'eslint';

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

export const plugin: ESLint.Plugin = { rules: { 'coverage-ignore-reason': coverageIgnoreReason } };
