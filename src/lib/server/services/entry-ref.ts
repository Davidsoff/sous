import { createHash } from 'node:crypto';

// One ref for each entry, made from its content. Equal entries also get their number and the total,
// so a ref stops matching when somebody adds or removes one of them.
export function entryReferences(contents: string[]): string[] {
	const totals = new Map<string, number>();
	for (const content of contents) totals.set(content, (totals.get(content) ?? 0) + 1);
	const seen = new Map<string, number>();
	return contents.map((content) => {
		const number = (seen.get(content) ?? 0) + 1;
		seen.set(content, number);
		return createHash('sha256')
			.update(JSON.stringify([content, number, totals.get(content)]))
			.digest('base64url');
	});
}
