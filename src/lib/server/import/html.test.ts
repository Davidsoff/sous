import { describe, expect, it } from 'vitest';
import { decodeEntities, decodeHtml, jsonLdBlocks, metaContent, pageText, plainText } from './html';

describe('html helpers', () => {
	it('decodes entities', () => {
		expect(decodeEntities('Mac &amp; cheese &#8211; 1&frac12; cups &#x2F; 180&deg;C&nbsp;&bogus; &#0; &#xFFFFFFF;')).toBe(
			'Mac & cheese – 1½ cups / 180°C &bogus; &#0; &#xFFFFFFF;'
		);
		expect(decodeEntities('&AMP; &#X41;')).toBe('& A');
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
		const latin1 = new Uint8Array([0x63, 0x72, 0xe8, 0x6d, 0x65]);
		expect(decodeHtml(latin1, 'text/html; charset=ISO-8859-1')).toBe('crème');
		const withMeta = new Uint8Array([...new TextEncoder().encode('<meta charset="windows-1252">'), 0xe9]);
		expect(decodeHtml(withMeta, 'text/html')).toBe('<meta charset="windows-1252">é');
		expect(decodeHtml(new TextEncoder().encode('crème'), 'text/html; charset=nonsense')).toBe('crème');
		expect(decodeHtml(new TextEncoder().encode('crème'), '')).toBe('crème');
		expect(decodeHtml(latin1, 'text/html; charset = ISO-8859-1')).toBe('crème');
		const httpEquiv = new Uint8Array([
			...new TextEncoder().encode('<meta http-equiv="Content-Type" content="text/html; charset = windows-1252">'),
			0xe9
		]);
		expect(decodeHtml(httpEquiv, 'text/html')).toContain('>é');
		const unquoted = new Uint8Array([...new TextEncoder().encode('<meta charset=windows-1252>'), 0xe9]);
		expect(decodeHtml(unquoted, 'text/html')).toBe('<meta charset=windows-1252>é');
	});
});
