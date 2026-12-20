import { describe, expect, it } from 'vitest';
import { expectLinear } from '../../../test/linear';
import { decodeEntities, decodeHtml, jsonLdBlocks, metaContent, pageText, plainText, replaceTags } from './html';
import { escapeRegex } from './text';

describe('html helpers', () => {
	it('decodes entities', () => {
		expect(decodeEntities('Mac &amp; cheese &#8211; 1&frac12; cups &#x2F; 180&deg;C&nbsp;&bogus; &#0; &#xFFFFFFF;')).toBe(
			'Mac & cheese – 1½ cups / 180°C &bogus; &#0; &#xFFFFFFF;'
		);
		expect(decodeEntities('&AMP; &#X41;')).toBe('& A');
		expect(decodeEntities('&constructor; &toString;')).toBe('&constructor; &toString;');
		expect(decodeEntities('&#x10FFFF; &#x110000;')).toBe('\u{10FFFF} &#x110000;');
	});

	it('strips tags', () => {
		expect(plainText('<p>Mix <b>well</b>\n now</p>')).toBe('Mix well now');
		expect(
			pageText(
				'<html><head><title>x</title></head><body><nav>menu</nav><h1>Soup</h1><p>Boil&nbsp;water.<br>Add salt.</p><script>var x</script><!-- c --><ul><li>a</li><li>b</li></ul><footer>f</footer></body></html>'
			)
		).toBe('Soup\nBoil water.\nAdd salt.\na\nb');
		expect(plainText('<p>One</p><p>Two</p>')).toBe('One Two');
		expect(
			pageText(
				'<p>Keep<!-- if x > 1 -->going<script>x</script>on<span>and</span>on<hr>to  the end<li class="last">Done</li></p><h2>Notes</h2>'
			)
		).toBe('Keepgoing on and on to the end\nDone\nNotes');
	});

	it('reads meta tags', () => {
		const html = `<meta property="og:title" content="Best &amp; soup"><meta name='og:image' content='https://x/y.jpg'><meta property="og:empty" content=" "><meta property="og:x">`;
		expect(metaContent(html, 'og:title')).toBe('Best & soup');
		expect(metaContent(html, 'og:image')).toBe('https://x/y.jpg');
		expect(metaContent(html, 'og:empty')).toBeNull();
		expect(metaContent(html, 'og:x')).toBeNull();
		expect(metaContent(html, 'og:missing')).toBeNull();
		expect(metaContent('<meta property="ogXtitle" content="no">', 'og.title')).toBeNull();
		expect(metaContent('<meta property="ogtitle" content="no">', 'og.title')).toBeNull();
		expect(metaContent('<meta PROPERTY="og:title" content = "Loud">', 'og:title')).toBe('Loud');
		expect(metaContent('<p>no meta</p>', 'og:title')).toBeNull();
	});

	it('finds JSON-LD blocks, even sloppy ones', () => {
		const html = `
			<script type="application/ld+json">{"@type":"Recipe","name":"A"}</script>
			<script type='application/ld+json; charset=utf-8'>[1,2]</script>
			<script type=application/ld+json><![CDATA[{"a":1}]]></script>
			<script type="application/ld+json">{"name":"line
break"}</script>
			<script type="application/ld+json">{broken</script>
			<script type="text/javascript">{"no":1}</script>`;
		expect(jsonLdBlocks(html)).toEqual([{ '@type': 'Recipe', name: 'A' }, [1, 2], { a: 1 }, { name: 'line break' }]);
		const spaced = `<script id="schema" type = "application/ld+json">
			<![CDATA[{"name":"tabs\t\tand\r\nbreaks","note":"<![CDATA[x]]>"}]]>
		</script >`;
		expect(jsonLdBlocks(spaced)).toEqual([{ name: 'tabs and breaks', note: '<![CDATA[x]]>' }]);
	});

	it('decodes pages in their charset', () => {
		const encoder = new TextEncoder();
		const latin1 = new Uint8Array([0x63, 0x72, 0xe8, 0x6d, 0x65]);
		expect(decodeHtml(latin1, 'text/html; charset=ISO-8859-1')).toBe('crème');
		const withMeta = new Uint8Array([...encoder.encode('<meta charset="windows-1252">'), 0xe9]);
		expect(decodeHtml(withMeta, 'text/html')).toBe('<meta charset="windows-1252">é');
		expect(decodeHtml(encoder.encode('crème'), 'text/html; charset=nonsense')).toBe('crème');
		expect(decodeHtml(encoder.encode('crème'), '')).toBe('crème');
		expect(decodeHtml(latin1, 'text/html; charset = ISO-8859-1')).toBe('crème');
		const httpEquiv = new Uint8Array([
			...encoder.encode('<meta http-equiv="Content-Type" content="text/html; charset = windows-1252">'),
			0xe9
		]);
		expect(decodeHtml(httpEquiv, 'text/html')).toContain('>é');
		const unquoted = new Uint8Array([...encoder.encode('<meta charset=windows-1252>'), 0xe9]);
		expect(decodeHtml(unquoted, 'text/html')).toBe('<meta charset=windows-1252>é');
	});
});

// The regexes that the linear scans replace, as [source, flags]. The scans must give the same results.
const OLD = {
	tag: ['<[^>]*>', 'g'],
	comment: [String.raw`<!--[\s\S]*?-->`, 'g'],
	block: [String.raw`<(footer|form|head|iframe|nav|noscript|script|style|svg|template)\b[\s\S]*?<\/\1\s*>`, 'gi'],
	lineBreak: [String.raw`<(\/article|\/div|\/h[1-6]|\/li|\/p|\/section|\/tr|br|h[1-6]|li)\b[^>]*>`, 'gi'],
	meta: [String.raw`<meta\b[^>]*>`, 'gi'],
	content: [String.raw`\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')`, 'i'],
	jsonLd: [String.raw`<script\b[^>]*type\s*=\s*["']?application\/ld\+json[^>]*>([\s\S]*?)<\/script\s*>`, 'gi']
} as const;

function old(name: keyof typeof OLD): RegExp {
	const [source, flags] = OLD[name];
	return new RegExp(source, flags);
}

const reference = {
	replaceTags: (text: string, replacement: string) => text.replaceAll(old('tag'), () => replacement),
	pageText: (html: string) => {
		const body = html
			.replaceAll(old('comment'), '')
			.replaceAll(old('block'), ' ')
			.replaceAll(old('lineBreak'), '\n')
			.replaceAll(old('tag'), ' ');
		return decodeEntities(body)
			.split('\n')
			.map((line) => line.replaceAll(/\s+/gv, ' ').trim())
			.filter(Boolean)
			.join('\n');
	},
	metaContent: (html: string, name: string) => {
		const property = new RegExp(String.raw`\b(?:property|name)\s*=\s*["']${escapeRegex(name)}["']`, 'iv');
		const tags = html.matchAll(old('meta'));
		for (const [tag] of tags) {
			if (!property.test(tag)) continue;
			const content: (string | undefined)[] | null = old('content').exec(tag);
			if (content) return decodeEntities(content.at(1) ?? content.at(2) ?? '').trim() || null;
		}
		return null;
	},
	jsonLdScripts: (html: string) => {
		return html
			.matchAll(old('jsonLd'))
			.map((match) => match.at(1) ?? '')
			.toArray();
	}
};

const PIECES = [
	'<',
	'>',
	'<!--',
	'-->',
	'-',
	'<!--->',
	'<script',
	'<SCRIPT',
	'</script>',
	'</Script >',
	'<style',
	'</style>',
	'</styles>',
	'<li',
	'<LI',
	'</li>',
	'<br',
	'<br/>',
	'<p>',
	'</p>',
	'<h2>',
	'<hr>',
	'<nav>',
	'</nav >',
	'x',
	' ',
	'\n',
	'&amp;',
	'<meta',
	' property="og:a"',
	" name='og:a'",
	' content="v1"',
	" content='v2'",
	' content="',
	' type="application/ld+json"',
	' type=application/ld+json',
	'{"a":1}',
	'[2]',
	'<scripts',
	'<form',
	'</form>',
	'<template>',
	'</TEMPLATE>'
];

function randomHtml(seed: number): string {
	let state = seed;
	const next = () => {
		state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
		return state;
	};
	const length = next() % 30;
	return Array.from({ length }, () => PIECES[next() % PIECES.length]).join('');
}

describe('linear html scans', () => {
	it('give the same results as the regexes that they replace, also in the edge cases of comments and blocks, in linear time', () => {
		for (let seed = 1; seed <= 3000; seed++) {
			const html = randomHtml(seed);
			expect(replaceTags(html, '|'), html).toBe(reference.replaceTags(html, '|'));
			expect(pageText(html), html).toBe(reference.pageText(html));
			expect(metaContent(html, 'og:a'), html).toBe(reference.metaContent(html, 'og:a'));
			const blocks = reference.jsonLdScripts(html).flatMap((raw) => {
				try {
					return [JSON.parse(raw.trim()) as unknown];
				} catch {
					return [];
				}
			});
			expect(jsonLdBlocks(html), html).toEqual(blocks);
		}
		{
			expect(pageText('a<!--->b-->c')).toBe('ac');
			expect(pageText('a<!-->b-->c')).toBe('ac');
			expect(pageText('a<script>b<style>c</style>d<script>e</SCRIPT >f')).toBe('a f');
			expect(pageText('a<script>b<style>c</style>d')).toBe('a b d');
			expect(pageText('a<li x<b>c')).toBe('a\nc');
			expect(replaceTags('a<b<c>d<e', '')).toBe('ad<e');
		}
		{
			const runs: [string, (size: number) => unknown][] = [
				['tags', (size) => plainText('<'.repeat(size))],
				['line break tags', (size) => pageText('<li '.repeat(size / 4))],
				['hidden blocks', (size) => pageText('<script '.repeat(size / 8))],
				['comments', (size) => pageText('<!--'.repeat(size / 4))],
				['meta tags', (size) => metaContent('<meta '.repeat(size / 6), 'og:a')],
				['JSON-LD scripts', (size) => jsonLdBlocks('<script type=application/ld+json>'.repeat(size / 33))],
				['unclosed JSON-LD tags', (size) => jsonLdBlocks('<script '.repeat(size / 8))]
			];
			for (const [label, run] of runs) expectLinear(run, undefined, label);
		}
	});
});
