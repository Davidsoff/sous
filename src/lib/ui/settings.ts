import { aisleHeader, aisleNames, normalizeName, stripComment } from '../cooklang/aisle';
import { pendingStep } from './shell';

interface AisleState {
	problems: string[];
	categories: Map<string, number>;
	owners: Map<string, string>;
	current: string | null;
}

function checkHeader(state: AisleState, header: string, lineNumber: number, at: string): void {
	const name = header.trim();
	if (!name) {
		state.problems.push(`${at}: the aisle has no name between [ and ].`);
		return;
	}
	const key = normalizeName(name);
	const first = state.categories.get(key);
	if (first === undefined) state.categories.set(key, lineNumber);
	else state.problems.push(`${at}: [${name}] is already on line ${String(first)}.`);
	state.current = name;
}

function checkItems(state: AisleState, line: string, at: string): void {
	const { current } = state;
	if (line.startsWith('[') || line.endsWith(']')) {
		state.problems.push(`${at}: "${line}" looks like an aisle but needs both [ and ].`);
		return;
	}
	if (current === null) {
		state.problems.push(`${at}: "${line}" is not under an aisle, so it is ignored.`);
		return;
	}
	for (const name of aisleNames(line)) {
		const key = normalizeName(name);
		const owner = state.owners.get(key);
		if (owner === undefined) state.owners.set(key, current);
		else state.problems.push(`${at}: ${name} is already in ${owner}; the first one wins.`);
	}
}

// Mirrors parseAisle and reports what it silently skips or resolves by order.
export function aisleProblems(text: string): string[] {
	const state: AisleState = { problems: [], categories: new Map(), owners: new Map(), current: null };
	for (const [index, rawLine] of text.split(/\r?\n/v).entries()) {
		const line = stripComment(rawLine);
		if (!line) continue;
		const lineNumber = index + 1;
		const at = `Line ${String(lineNumber)}`;
		const header = aisleHeader(line);
		if (header === null) checkItems(state, line, at);
		else checkHeader(state, header, lineNumber, at);
	}
	return state.problems;
}

// With a remote, the count includes the files of commits that are not pushed yet.
export function pendingText(count: number, hasRemote: boolean): string {
	const step = pendingStep(hasRemote);
	if (count === 0) return `None, everything is ${step}`;
	return count === 1 ? `1 file waiting to be ${step}` : `${String(count)} files waiting to be ${step}`;
}

export function aiModelText(model: string | null): string {
	return model ?? 'Off. Set LLM_MODEL on the server to import recipes with AI.';
}

export function aislesSavedText(count: number): string {
	return count === 1 ? 'Saved 1 aisle' : `Saved ${String(count)} aisles`;
}
