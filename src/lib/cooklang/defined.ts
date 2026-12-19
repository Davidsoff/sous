// For values that the code already proved to exist, like the first item of a list that is never empty.
export function defined<T>(value: T | undefined): T {
	if (value === undefined) throw new Error('A value that must exist is missing.');
	return value;
}

const NO_GROUPS: Readonly<Partial<Record<string, string>>> = Object.freeze({});

// The named groups of a match, or no groups for a failed match: `const { year } = groupsOf(RE.exec(text))`.
export function groupsOf(match: RegExpMatchArray | null): Readonly<Partial<Record<string, string>>> {
	return match?.groups ?? NO_GROUPS;
}
