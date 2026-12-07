import { escapeRegex } from './text';

const NAMED: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: ' ',
	ndash: '–',
	mdash: '—',
	hellip: '…',
	deg: '°',
	frac12: '½',
	frac14: '¼',
	frac34: '¾',
	rsquo: '’',
	lsquo: '‘',
	rdquo: '”',
	ldquo: '“',
	eacute: 'é',
	egrave: 'è',
	euml: 'ë',
	iuml: 'ï',
	ouml: 'ö',
	uuml: 'ü',
	auml: 'ä',
	szlig: 'ß',
	times: '×'
};

export function decodeEntities(text: string): string {
	return text.replaceAll(/&(#x[0-9a-f]+|#\d+|[a-z][0-9a-z]*);/gi, (match, code: string) => {
		if (code.startsWith('#')) {
			const point = code[1] === 'x' || code[1] === 'X' ? Number.parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
			return point > 0 && point <= 0x10_ff_ff ? String.fromCodePoint(point) : match;
		}
		return NAMED[code.toLowerCase()] ?? match;
	});
}

export function plainText(html: string): string {
	return decodeEntities(html.replaceAll(/<[^>]*>/g, ' '))
		.replaceAll(/\s+/g, ' ')
		.trim();
}

export function pageText(html: string): string {
	const body = html
		.replaceAll(/<!--[\s\S]*?-->/g, '')
		.replaceAll(/<(footer|form|head|iframe|nav|noscript|script|style|svg|template)\b[\s\S]*?<\/\1\s*>/gi, ' ')
		.replaceAll(/<(\/article|\/div|\/h[1-6]|\/li|\/p|\/section|\/tr|br|h[1-6]|li)\b[^>]*>/gi, '\n')
		.replaceAll(/<[^>]*>/g, ' ');
	return decodeEntities(body)
		.split('\n')
		.map((line) => line.replaceAll(/\s+/g, ' ').trim())
		.filter(Boolean)
		.join('\n');
}

export function metaContent(html: string, name: string): string | null {
	for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
		if (!new RegExp(String.raw`\b(?:property|name)\s*=\s*["']${escapeRegex(name)}["']`, 'i').test(tag)) continue;
		const content = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
		if (content) return decodeEntities(content[1] ?? content[2]).trim() || null;
	}
	return null;
}

export function jsonLdBlocks(html: string): unknown[] {
	const blocks: unknown[] = [];
	for (const match of html.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json[^>]*>([\s\S]*?)<\/script\s*>/gi)) {
		const raw = match[1].trim().replaceAll(/^<!\[CDATA\[|\]\]>$/g, '');
		try {
			blocks.push(JSON.parse(raw));
		} catch {
			try {
				// Some sites leave raw newlines inside strings.
				blocks.push(JSON.parse(raw.replaceAll(/[\t\n\r]+/g, ' ')));
			} catch {
				// Not JSON at all: skip the block.
			}
		}
	}
	return blocks;
}

export function decodeHtml(body: Uint8Array, contentType: string): string {
	const header = /charset\s*=\s*["']?([\w-]+)/i.exec(contentType)?.[1];
	const head = new TextDecoder('latin1').decode(body.subarray(0, 2048));
	const meta = /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(head)?.[1];
	for (const label of [header, meta]) {
		if (!label) continue;
		try {
			return new TextDecoder(label).decode(body);
		} catch {
			// Unknown charset: try the next one, then UTF-8.
		}
	}
	return new TextDecoder().decode(body);
}
