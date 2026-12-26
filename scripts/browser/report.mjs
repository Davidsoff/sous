// Turns the report entry of one page state, which review.mjs writes, into its findings.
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
			detail: `${String(ratio)} < ${String(need)}, ${String(element.split(' "', 1)[0])}`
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
function ownFindings({ overflow, contrast, hover, tab, unnamed, noIndicator, errors }) {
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
		...(flow.focusEscaped === undefined ? [] : [{ kind: 'flow focus escapes', where, detail: flow.focusEscaped }]),
		...failedChecks(flow).map((check) => ({ kind: `flow ${check}=false`, where })),
		...flow.stops.filter((stop) => !stop.name).map(() => ({ kind: 'flow focus: no name', where })),
		...flow.stops.filter((stop) => !stop.indicator).map((stop) => ({ kind: 'flow focus: no ring', where: `${where} ${stop.name}` })),
		...contrastFindings('flow', flow.issues, `${where} `)
	];
}

/**
@param {Entry} entry
@returns {Finding[]}
*/
export function pageFindings(entry) {
	return [
		...ownFindings(entry),
		...entry.popups.flatMap((popup) => popupFindings(popup)),
		...(entry.flows ?? []).flatMap((flow) => flowFindings(flow))
	];
}
