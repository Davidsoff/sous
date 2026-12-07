// Same result as text.replace(/<character class>+$/, '') in linear time.
export function trimEndWhile(text: string, character: RegExp): string {
	let end = text.length;
	// charAt(-1) is '', which a one-character class does not match.
	while (character.test(text.charAt(end - 1))) end--;
	return text.slice(0, end);
}
