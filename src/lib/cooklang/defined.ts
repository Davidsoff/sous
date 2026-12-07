// For values that the code already proved to exist, like the first item of a list that is never empty.
export function defined<T>(value: T | undefined): T {
	if (value === undefined) throw new Error('A value that must exist is missing.');
	return value;
}

// The groups of a failed match: `const { year } = RE.exec(text)?.groups ?? NO_GROUPS`.
export const NO_GROUPS: Readonly<Partial<Record<string, string>>> = Object.freeze({});
