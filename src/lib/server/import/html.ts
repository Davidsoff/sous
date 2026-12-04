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
	return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (match, code: string) => {
		if (code[0] === '#') {
			const point = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
			return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : match;
		}
		return NAMED[code.toLowerCase()] ?? match;
	});
}

/** Plain text from a fragment of HTML, on one line. */
export function plainText(html: string): string {
	return decodeEntities(html.replace(/<[^>]*>/g, ' '))
		.replace(/\s+/g, ' ')
		.trim();
}

/** The readable text of a whole page, roughly one block per line, for an AI model to read. */
export function pageText(html: string): string {
	const body = html
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<(script|style|noscript|svg|template|iframe|head|nav|footer|form)\b[\s\S]*?<\/\1\s*>/gi, ' ')
		.replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article|li|h[1-6])\b[^>]*>/gi, '\n')
		.replace(/<[^>]*>/g, ' ');
	return decodeEntities(body)
		.split('\n')
		.map((line) => line.replace(/\s+/g, ' ').trim())
		.filter(Boolean)
		.join('\n');
}

export function metaContent(html: string, name: string): string | null {
	const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
		if (!new RegExp(`\\b(?:property|name)\\s*=\\s*["']${escaped}["']`, 'i').test(tag)) continue;
		const content = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
		if (content) return decodeEntities(content[1] ?? content[2]).trim() || null;
	}
	return null;
}

export function jsonLdBlocks(html: string): unknown[] {
	const blocks: unknown[] = [];
	for (const match of html.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json[^>]*>([\s\S]*?)<\/script\s*>/gi)) {
		const raw = match[1].trim().replace(/^<!\[CDATA\[|\]\]>$/g, '');
		try {
			blocks.push(JSON.parse(raw));
		} catch {
			try {
				// Some sites leave raw newlines inside strings.
				blocks.push(JSON.parse(raw.replace(/[\n\r\t]+/g, ' ')));
			} catch {
				continue;
			}
		}
	}
	return blocks;
}

/** Reads the page as text in the charset the server or the page says it uses. */
export function decodeHtml(body: Uint8Array, contentType: string): string {
	const header = /charset\s*=\s*["']?([\w-]+)/i.exec(contentType)?.[1];
	const head = new TextDecoder('latin1').decode(body.subarray(0, 2048));
	const meta = /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(head)?.[1];
	for (const label of [header, meta, 'utf-8']) {
		if (!label) continue;
		try {
			return new TextDecoder(label).decode(body);
		} catch {
			continue;
		}
	}
	return new TextDecoder().decode(body);
}
