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
	'MPL-2.0'
]);
// MIT-0 and PSF-2.0 are permissive: MIT without the notice clause, and the Python licence that Python-2.0 already allows.
// Sous is open source, so copyleft is fine for tools that do not ship in the build.
const DEV_ALLOWED = new Set([...PROD_ALLOWED, 'MIT-0', 'PSF-2.0', 'LGPL-3.0-only', 'CC-BY-SA-4.0', 'Artistic-2.0', 'WTFPL']);

const root = fileURLToPath(new URL('..', import.meta.url));
const nodes = JSON.parse(execFileSync('npm', ['query', '*'], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }));

const findings = new Map();
const counts = { prod: 0, dev: 0 };
for (const node of nodes) {
	if (node.location === '') continue;
	if (!node.name || !node.version) {
		console.warn(`warning: skipped ${node.location}: it has no package.json name and version (not in package-lock.json?)`);
		continue;
	}
	const kind = node.dev ? 'dev' : 'prod';
	counts[kind] += 1;
	const expression = licenseOf(node);
	const allowed = kind === 'dev' ? DEV_ALLOWED : PROD_ALLOWED;
	let problem;
	if (expression === undefined) problem = 'has no license field';
	else {
		try {
			if (!satisfies(parse(expression), allowed)) problem = `has the license "${expression}", which is not allowed`;
		} catch (error) {
			problem = `has the license "${expression}", which is not a valid SPDX expression (${error.message})`;
		}
	}
	if (problem) findings.set(`${kind} ${node.name}@${node.version} ${problem}`, node.location);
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
	const tokens = expression.match(/\(|\)|[^\s()]+/g) ?? [];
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
	const primary = () => {
		const token = tokens[at++];
		if (token === undefined) throw new Error('unexpected end');
		if (token === '(') {
			const inner = or();
			if (tokens[at++] !== ')') throw new Error('missing ")"');
			return inner;
		}
		if (token === ')' || ['AND', 'OR', 'WITH'].includes(token.toUpperCase())) throw new Error(`unexpected "${token}"`);
		if (peek() === 'WITH') {
			at++;
			if (tokens[at] === undefined) throw new Error('missing exception after WITH');
			at++;
		}
		return { id: token };
	};
	const tree = or();
	if (at !== tokens.length) throw new Error(`unexpected "${tokens[at]}"`);
	return tree;
}

function satisfies(tree, allowed) {
	if (tree.id !== undefined) return allowed.has(tree.id);
	return tree.op === 'OR' ? tree.terms.some((term) => satisfies(term, allowed)) : tree.terms.every((term) => satisfies(term, allowed));
}

console.log(`Checked ${counts.prod} production and ${counts.dev} dev packages.`);
if (findings.size > 0) {
	for (const [finding, location] of findings) console.error(`${finding} (${location})`);
	console.error(`\n${findings.size} license problem(s).`);
	process.exit(1);
}
console.log('All licenses are allowed.');
