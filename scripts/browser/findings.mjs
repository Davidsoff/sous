// Lists the findings of a browser:review report, grouped over the 4 modes: <report.json> [<baseline report.json>].
// With a baseline, it lists only the findings that the baseline does not have, and exit code 1 means that there is one.
import { readFileSync } from 'node:fs';
import { pageFindings } from './report.mjs';

/**
@param {string} file
@returns {Map<string, { modes: Set<string>, details: Set<string> }>}
*/
function readFindings(file) {
	/**
	@type {Record<string, import('./report.mjs').Entry>}
	*/
	const report = JSON.parse(readFileSync(file, 'utf8'));
	const found = new Map();
	for (const [state, entry] of Object.entries(report)) {
		// A page state is <page>-<phone|desktop>-<light|dark>, and the name of a page can have a hyphen.
		const parts = state.split('-');
		const mode = parts.splice(-2).join('-');
		for (const { kind, where, detail } of pageFindings(entry)) {
			// The key of a finding is the page, the kind and the text of the element.
			const key = `${parts.join('-')} | ${kind} | ${where}`;
			const item = found.get(key) ?? { modes: new Set(), details: new Set() };
			item.modes.add(mode);
			if (detail) item.details.add(detail);
			found.set(key, item);
		}
	}
	return found;
}

const [file, baselineFile] = process.argv.slice(2);
if (!file) throw new Error('Usage: npm run browser:findings -- <report.json> [<baseline report.json>]');
const found = readFindings(file);
const baseline = baselineFile ? readFindings(baselineFile) : new Map();

let count = 0;
for (const [key, { modes, details }] of found) {
	const added = [...modes].filter((mode) => !baseline.get(key)?.modes.has(mode));
	if (added.length === 0) continue;
	count++;
	const detail = [...details].slice(0, 3).join('; ');
	console.log([key, added.length === 4 ? 'all modes' : added.join(', '), detail].filter(Boolean).join(' | '));
}
if (baselineFile) {
	const gone = baseline
		.keys()
		.filter((key) => !found.has(key))
		.toArray();
	console.log(`${String(count)} new finding(s), ${String(gone.length)} finding(s) of the baseline are gone`);
	if (count > 0) process.exitCode = 1;
} else console.log(`${String(count)} finding(s)`);
