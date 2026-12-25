// Lists the findings of a browser review, grouped over the 4 modes (phone and desktop, light and dark).
// Usage: npm run browser:findings -- <report.json> [<baseline report.json>]. With a baseline, it lists only the findings that the baseline
// does not have, and exit code 1 means that there is one. The key of a finding is the page, the kind and the text of the element.
import { readFileSync } from 'node:fs';

/**
@typedef {{ kind: string, el: string, ratio: number, need: number, state?: string }} Contrast
*/
/**
@typedef {{ el: string, name: string, hidden: boolean, inViewport: boolean }} TabStop
*/
/**
@typedef {Record<string, unknown> & { trigger: string, error?: string, issues?: Contrast[] }} Popup
*/
/**
@typedef {Record<string, unknown> & { flow: string, error?: string, issues: Contrast[], stops: { name: string, indicator: boolean }[], focusEscaped?: string }} Flow
*/
/**
@typedef {{ overflow: { wide: string[], scrollWidth: number, width: number }, contrast: Contrast[], hover: Contrast[], tab: TabStop[], unnamed: TabStop[], noIndicator: TabStop[], popups: Popup[], flows?: Flow[], errors: string[] }} Entry
*/
/**
@typedef {{ kind: string, where: string, detail?: string }} Finding
*/

// describe() in review.mjs writes an element as: tag[slot].class "text".
const textOf = (/** @type {string} */ element) => element.slice(element.indexOf('"') + 1, -1) || element;
const nameOf = (/** @type {{ name: string, el: string }} */ stop) => stop.name || stop.el;

/**
@param {string} group
@param {Contrast[]} issues
@param {string} [where]
@returns {Finding[]}
*/
function contrastFindings(group, issues, where = '') {
	return issues.map(({ kind, el: element, ratio, need, state = '' }) => {
		const place = [group, state].filter(Boolean).join(' ');
		return {
			kind: `contrast ${kind} (${place})`,
			where: `${where}${textOf(element)}`,
			detail: `${String(ratio)} < ${String(need)}, ${element.split(' "', 1)[0]}`
		};
	});
}

// The checks of a popup or a dialog flow that gave false.
/**
@param {Record<string, unknown>} result
*/
function failedChecks(result) {
	const failed = Object.entries(result).filter(([, value]) => value === false);
	return failed.map(([check]) => check);
}

/**
@param {Entry} entry
@returns {Finding[]}
*/
function pageFindings({ overflow, contrast, hover, tab, unnamed, noIndicator, errors }) {
	const isPageWide = overflow.scrollWidth > overflow.width + 1 && overflow.wide.length === 0;
	return [
		...contrastFindings('page', contrast),
		...contrastFindings('', hover),
		...overflow.wide.map((detail) => ({ kind: 'overflow', where: detail.split(' right=', 1)[0], detail })),
		...(isPageWide ? [{ kind: 'overflow', where: 'page', detail: `${String(overflow.scrollWidth)}px` }] : []),
		...unnamed.map((stop) => ({ kind: 'focus: no name', where: stop.el })),
		...noIndicator.map((stop) => ({ kind: 'focus: no ring', where: nameOf(stop), detail: stop.el })),
		...tab
			.filter((stop) => stop.hidden || !stop.inViewport)
			.map((stop) => ({ kind: stop.hidden ? 'focus: zero size stop' : 'focus: outside the screen', where: nameOf(stop), detail: stop.el })),
		...errors.map((error) => ({ kind: 'console error', where: error.slice(0, 160) }))
	];
}

/**
@param {Popup} popup
@returns {Finding[]}
*/
function popupFindings(popup) {
	const where = `popup "${popup.trigger}"`;
	return [
		...(popup.error ? [{ kind: 'popup error', where, detail: popup.error }] : []),
		...failedChecks(popup).map((check) => ({ kind: `popup ${check}=false`, where })),
		...contrastFindings('popup', popup.issues ?? [], `${where} `)
	];
}

/**
@param {Flow} flow
@returns {Finding[]}
*/
function flowFindings(flow) {
	const where = `flow ${flow.flow}`;
	return [
		...(flow.error ? [{ kind: 'flow error', where, detail: flow.error }] : []),
		...(flow.focusEscaped ? [{ kind: 'flow focus escapes', where, detail: flow.focusEscaped }] : []),
		...failedChecks(flow).map((check) => ({ kind: `flow ${check}=false`, where })),
		...flow.stops.filter((stop) => !stop.name).map(() => ({ kind: 'flow focus: no name', where })),
		...flow.stops.filter((stop) => !stop.indicator).map((stop) => ({ kind: 'flow focus: no ring', where: `${where} ${stop.name}` })),
		...contrastFindings('flow', flow.issues, `${where} `)
	];
}

/**
@param {string} file
@returns {Map<string, { modes: Set<string>, details: Set<string> }>}
*/
function readFindings(file) {
	/**
	@type {Record<string, Entry>}
	*/
	const report = JSON.parse(readFileSync(file, 'utf8'));
	const found = new Map();
	for (const [state, entry] of Object.entries(report)) {
		// A page state is <page>-<phone|desktop>-<light|dark>, and the name of a page can have a hyphen.
		const parts = state.split('-');
		const mode = parts.splice(-2).join('-');
		const findings = [
			...pageFindings(entry),
			...entry.popups.flatMap((popup) => popupFindings(popup)),
			...(entry.flows ?? []).flatMap((flow) => flowFindings(flow))
		];
		for (const { kind, where, detail } of findings) {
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
