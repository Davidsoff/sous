import { aisleHeader, aisleNames, normalizeName, stripComment } from '../cooklang/aisle';

// Mirrors parseAisle and reports what it silently skips or resolves by order.
export function aisleProblems(text: string): string[] {
	const problems: string[] = [];
	const categories = new Map<string, number>();
	const owners = new Map<string, string>();
	let current: string | null = null;
	for (const [index, rawLine] of text.split(/\r?\n/).entries()) {
		const line = stripComment(rawLine);
		const at = `Line ${index + 1}`;
		if (!line) continue;
		const header = aisleHeader(line);
		if (header !== null) {
			const name = header.trim();
			if (!name) {
				problems.push(`${at}: the aisle has no name between [ and ].`);
				continue;
			}
			const key = normalizeName(name);
			const first = categories.get(key);
			if (first === undefined) {
				categories.set(key, index + 1);
			} else {
				problems.push(`${at}: [${name}] is already on line ${first}.`);
			}
			current = name;
			continue;
		}
		if (line.startsWith('[') || line.endsWith(']')) {
			problems.push(`${at}: "${line}" looks like an aisle but needs both [ and ].`);
			continue;
		}
		if (current === null) {
			problems.push(`${at}: "${line}" is not under an aisle, so it is ignored.`);
			continue;
		}
		for (const name of aisleNames(line)) {
			const key = normalizeName(name);
			const owner = owners.get(key);
			if (owner === undefined) owners.set(key, current);
			else problems.push(`${at}: ${name} is already in ${owner}; the first one wins.`);
		}
	}
	return problems;
}

export function pendingText(count: number): string {
	if (count === 0) return 'None, everything is committed';
	return count === 1 ? '1 file waiting to be committed' : `${count} files waiting to be committed`;
}

export function aiModelText(model: string | null): string {
	return model ?? 'Off. Set LLM_MODEL on the server to import recipes with AI.';
}

export function aislesSavedText(count: number): string {
	return count === 1 ? 'Saved 1 aisle' : `Saved ${count} aisles`;
}
