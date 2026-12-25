// Checks the licence of every installed package (`npm query '*'`, offline) against an allowlist.
// Production packages use PROD_ALLOWED. Dev packages use DEV_ALLOWED. Exits 1 on any finding.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PROD_ALLOWED = new Set([
	'MIT',
	'ISC',
	'Apache-2.0',
	'BSD-2-Clause',
	'BSD-3-Clause',
	'0BSD',
	'BlueOak-1.0.0',
	'CC0-1.0',
	'CC-BY-4.0',
	'Python-2.0',
	'Unlicense',
	'MPL-2.0',
	// The Archivo typeface. The licence permits an app to include the font files, and it does not apply to the app.
	'OFL-1.1'
]);
// MIT-0 and PSF-2.0 are permissive: MIT without the notice clause, and the Python licence that Python-2.0 already allows.
// Sous is open source, so copyleft is fine for tools that do not ship in the build.
const DEV_ALLOWED = new Set([...PROD_ALLOWED, 'MIT-0', 'PSF-2.0', 'LGPL-3.0-only', 'CC-BY-SA-4.0', 'Artistic-2.0', 'WTFPL']);

const root = fileURLToPath(new URL('..', import.meta.url));
const nodes = JSON.parse(execFileSync('npm', ['query', '*'], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }));

/**
@type {Map<string, string>}
*/
const findings = new Map();
const counts = { prod: 0, dev: 0 };
for (const node of nodes) {
	if (node.location === '') continue;
	if (!node.name || !node.version) {
		console.warn(`warning: skipped ${String(node.location)}: it has no package.json name and version (not in package-lock.json?)`);
		continue;
	}
	const kind = node.dev ? 'dev' : 'prod';
	counts[kind] += 1;
	const expression = licenseOf(node);
	const allowed = kind === 'dev' ? DEV_ALLOWED : PROD_ALLOWED;
	const problem = problemOf(expression, allowed);
	if (problem) findings.set(`${kind} ${String(node.name)}@${String(node.version)} ${problem}`, node.location);
}

function problemOf(expression, allowed) {
	if (expression === undefined) return 'has no license field';
	let isAllowed;
	try {
		isAllowed = satisfies(parse(expression), allowed);
	} catch (error) {
		return `has the license "${String(expression)}", which is not a valid SPDX expression (${error instanceof Error ? error.message : String(error)})`;
	}
	return isAllowed ? undefined : `has the license "${String(expression)}", which is not allowed`;
}

function licenseOf(node) {
	const value = node.license ?? node.licenses;
	if (typeof value === 'string') return value.trim() || undefined;
	if (Array.isArray(value)) {
		const types = value.map((entry) => (typeof entry === 'string' ? entry : entry?.type)).filter(Boolean);
		return types.length > 0 ? types.join(' OR ') : undefined;
	}
	return typeof value?.type === 'string' ? value.type : undefined;
}

// SPDX license expression: id[+] [WITH exception], combined with AND, OR and parentheses (AND binds tighter).
function parse(expression) {
	const tokens = expression.match(/\(|\)|[^\s\(\)]+/gv) ?? [];
	let at = 0;
	const peek = () => tokens[at]?.toUpperCase();
	const or = () => {
		const terms = [and()];
		while (peek() === 'OR') {
			at++;
			terms.push(and());
		}
		return terms.length === 1 ? terms[0] : { op: 'OR', terms };
	};
	const and = () => {
		const terms = [primary()];
		while (peek() === 'AND') {
			at++;
			terms.push(primary());
		}
		return terms.length === 1 ? terms[0] : { op: 'AND', terms };
	};
	const expectClose = () => {
		if (tokens[at++] !== ')') throw new Error('missing ")"');
	};
	const expectEnd = () => {
		if (at !== tokens.length) throw new Error(`unexpected "${String(tokens[at])}"`);
	};
	const primary = () => {
		const token = tokens[at++];
		if (token === undefined) throw new Error('unexpected end');
		if (token === '(') {
			const inner = or();
			expectClose();
			return inner;
		}
		if (token === ')' || ['AND', 'OR', 'WITH'].includes(token.toUpperCase())) throw new Error(`unexpected "${String(token)}"`);
		if (peek() === 'WITH') {
			at++;
			if (tokens[at] === undefined) throw new Error('missing exception after WITH');
			at++;
		}
		return { id: token };
	};
	const tree = or();
	expectEnd();
	return tree;
}

function satisfies(tree, allowed) {
	if (tree.id !== undefined) return allowed.has(tree.id);
	return tree.op === 'OR' ? tree.terms.some((term) => satisfies(term, allowed)) : tree.terms.every((term) => satisfies(term, allowed));
}

console.log(`Checked ${String(counts.prod)} production and ${String(counts.dev)} dev packages.`);
if (findings.size > 0) {
	for (const [finding, location] of findings) console.error(`${finding} (${location})`);
	console.error(`\n${String(findings.size)} license problem(s).`);
	process.exit(1);
}
console.log('All licenses are allowed.');
