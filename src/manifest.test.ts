import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { offlinePage } from './lib/ui/offline';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
interface Manifest {
	theme_color: string;
	background_color: string;
	icons: { src: string; sizes: string; type: string; purpose: string }[];
	share_target: unknown;
}

const manifest = JSON.parse(read('../static/manifest.webmanifest')) as Manifest;

test('the manifest makes Sous installable', () => {
	expect(manifest).toMatchObject({ name: 'Sous', short_name: 'Sous', start_url: '/', scope: '/', display: 'standalone' });
	expect(manifest.theme_color).toMatch(/^#[0-9a-f]{6}$/v);
	expect(manifest.background_color).toBe(manifest.theme_color);
});

const [light = '', dark = ''] = read('./app.css')
	.matchAll(/--ui-background: (?<color>#[0-9a-f]{6});/gv)
	.map((match) => match.groups?.['color'])
	.toArray();

test('the colours outside the stylesheet match the theme', () => {
	expect(manifest.background_color).toBe(light);
	const html = read('./app.html');
	expect(html).toContain(`<meta name="theme-color" content="${light}" media="(prefers-color-scheme: light)" />`);
	expect(html).toContain(`<meta name="theme-color" content="${dark}" media="(prefers-color-scheme: dark)" />`);
	const offline = offlinePage('/', []);
	expect(offline).toContain(`:root{color-scheme:light dark;--page:${light};--text:#000}`);
	expect(offline).toContain(`@media (prefers-color-scheme:dark){:root{--page:${dark};--text:#fff}}`);
	expect(read('../scripts/icons.mjs')).toContain(`const background = '${light}';`);
});

test('every manifest icon exists, with plain and maskable icons at 192 and 512 pixels', () => {
	const { icons } = manifest;
	for (const icon of icons) {
		expect(icon.type).toBe('image/png');
		expect(existsSync(new URL(`../static${icon.src}`, import.meta.url)), icon.src).toBe(true);
	}
	const kinds = icons.map((icon) => `${icon.purpose} ${icon.sizes}`);
	expect(kinds).toEqual(expect.arrayContaining(['any 192x192', 'any 512x512', 'maskable 192x192', 'maskable 512x512']));
});

test('sharing a page to Sous opens the import page with its address', () => {
	expect(manifest.share_target).toEqual({
		action: '/import',
		method: 'GET',
		params: { title: 'title', text: 'text', url: 'url' }
	});
});

test('the app links the manifest with credentials, so forward auth lets it through', () => {
	expect(read('./app.html')).toContain(
		'<link rel="manifest" href="%sveltekit.assets%/manifest.webmanifest" crossorigin="use-credentials" />'
	);
});
