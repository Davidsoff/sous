import { groupsOf } from '../../cooklang/defined';
import { escapeRegex } from './text';

const NAMED = new Map(
	Object.entries({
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
	})
);

export function decodeEntities(text: string): string {
	return text.replaceAll(/&(?<code>#x[0-9a-f]+|#\d+|[a-z][0-9a-z]*);/giv, (match, code: string) => {
		if (code.startsWith('#')) {
			const point = code[1] === 'x' || code[1] === 'X' ? Number.parseInt(code.slice(2), 16) : Number(code.slice(1));
			return point > 0 && point <= 0x10_ff_ff ? String.fromCodePoint(point) : match;
		}
		return NAMED.get(code.toLowerCase()) ?? match;
	});
}

const SKIP = -1;
const STOP = -2;

// The regexes below find only the start of a match, and plain searches find its end, so each scan is linear.
// `close` gives the end of the match, SKIP when this start has no match, or STOP when no later start has one.
function* matches(text: string, opening: RegExp, close: (open: RegExpExecArray) => number): Generator<[number, number]> {
	const pattern = new RegExp(opening.source, opening.flags);
	for (let open = pattern.exec(text); open; open = pattern.exec(text)) {
		const end = close(open);
		if (end === STOP) return;
		if (end === SKIP) continue;
		yield [open.index, end];
		pattern.lastIndex = end;
	}
}

function replaceMatches(text: string, opening: RegExp, close: (open: RegExpExecArray) => number, replacement: string): string {
	let result = '';
	let last = 0;
	for (const [start, end] of matches(text, opening, close)) {
		result += text.slice(last, start) + replacement;
		last = end;
	}
	return result + text.slice(last);
}

function endAfter(text: string, needle: string, from: number): number {
	const index = text.indexOf(needle, from);
	return index === -1 ? STOP : index + needle.length;
}

// The same as `text.replaceAll(/<[^>]*>/g, replacement)`, in linear time.
export function replaceTags(text: string, replacement: string): string {
	return replaceMatches(text, /</gv, (open) => endAfter(text, '>', open.index), replacement);
}

export function plainText(html: string): string {
	return decodeEntities(replaceTags(html, ' ')).replaceAll(/\s+/gv, ' ').trim();
}

const HIDDEN_BLOCK = /<(?:footer|form|head|iframe|nav|noscript|script|style|svg|template)\b/giv;
const LINE_BREAK_TAG = /<(?:\/article|\/div|\/h[1-6]|\/li|\/p|\/section|\/tr|br|h[1-6]|li)\b/giv;

function withoutHiddenBlocks(html: string): string {
	const unclosed = new Set<string>();
	return replaceMatches(
		html,
		HIDDEN_BLOCK,
		(open) => {
			const name = open[0].slice(1).toLowerCase();
			if (unclosed.has(name)) return SKIP;
			const closing = new RegExp(String.raw`<\/${name}\s*>`, 'giv');
			closing.lastIndex = open.index;
			if (closing.test(html)) return closing.lastIndex;
			unclosed.add(name);
			return SKIP;
		},
		' '
	);
}

export function pageText(html: string): string {
	const withoutComments = replaceMatches(html, /<!--/gv, (open) => endAfter(html, '-->', open.index + open[0].length), '');
	const visible = withoutHiddenBlocks(withoutComments);
	const lines = replaceMatches(visible, LINE_BREAK_TAG, (open) => endAfter(visible, '>', open.index), '\n');
	return decodeEntities(replaceTags(lines, ' '))
		.split('\n')
		.map((line) => line.replaceAll(/\s+/gv, ' ').trim())
		.filter(Boolean)
		.join('\n');
}

function* tags(html: string, opening: RegExp): Generator<string> {
	const found = matches(html, opening, (open) => endAfter(html, '>', open.index));
	for (const [start, end] of found) {
		yield html.slice(start, end);
	}
}

export function metaContent(html: string, name: string): string | null {
	const property = new RegExp(String.raw`\b(?:property|name)\s*=\s*["']${escapeRegex(name)}["']`, 'iv');
	for (const tag of tags(html, /<meta\b/giv)) {
		if (!property.test(tag)) continue;
		const content = /\bcontent\s*=\s*(?:"[^"]*"|'[^']*')/iv.exec(tag)?.[0];
		if (content) return decodeEntities(content.slice(content.search(/["']/v) + 1, -1)).trim() || null;
	}
	return null;
}

const JSON_LD_TYPE = /type\s*=\s*["']?application\/ld\+json/iv;

function jsonLdScripts(html: string): Generator<[number, number]> {
	return matches(html, /<script\b/giv, (open) => {
		const tagEnd = endAfter(html, '>', open.index);
		if (tagEnd === STOP) return STOP;
		if (!JSON_LD_TYPE.test(html.slice(open.index, tagEnd))) return SKIP;
		const closing = /<\/script\s*>/giv;
		closing.lastIndex = tagEnd;
		return closing.test(html) ? closing.lastIndex : STOP;
	});
}

export function jsonLdBlocks(html: string): unknown[] {
	const blocks: unknown[] = [];
	for (const [start, end] of jsonLdScripts(html)) {
		const script = html.slice(start, end);
		const raw = script
			.slice(script.indexOf('>') + 1, script.lastIndexOf('<'))
			.trim()
			.replaceAll(/^<!\[CDATA\[|\]\]>$/gv, '');
		try {
			blocks.push(JSON.parse(raw));
		} catch {
			try {
				// Some sites leave raw newlines inside strings.
				blocks.push(JSON.parse(raw.replaceAll(/[\t\n\r]+/gv, ' ')));
			} catch {
				// Not JSON at all: skip the block.
			}
		}
	}
	return blocks;
}

export function decodeHtml(body: Uint8Array, contentType: string): string {
	const { label: header } = groupsOf(/charset\s*=\s*["']?(?<label>[\w\-]+)/iv.exec(contentType));
	const latin1 = new TextDecoder('latin1');
	const head = latin1.decode(body.subarray(0, 2048));
	const { label: meta } = groupsOf(/<meta[^>]+charset\s*=\s*["']?(?<label>[\w\-]+)/iv.exec(head));
	for (const label of [header, meta]) {
		if (!label) continue;
		try {
			const decoder = new TextDecoder(label);
			return decoder.decode(body);
		} catch {
			// Unknown charset: try the next one, then UTF-8.
		}
	}
	const utf8 = new TextDecoder();
	return utf8.decode(body);
}
