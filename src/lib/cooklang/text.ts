// The lower-case text without accents, for a comparison.
export function fold(text: string): string {
	return text.normalize('NFD').replaceAll(/\p{M}/gv, '').toLowerCase();
}

// Same result as text.replace(/<character class>+$/, '') in linear time.
export function trimEndWhile(text: string, character: RegExp): string {
	let end = text.length;
	// charAt(-1) is '', which a one-character class does not match.
	while (character.test(text.charAt(end - 1))) end--;
	return text.slice(0, end);
}
