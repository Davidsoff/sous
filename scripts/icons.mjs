// Renders the PWA icons in static/icons from src/lib/assets/favicon.svg.
// Run once after changing the favicon: `node scripts/icons.mjs` (needs Playwright with Chromium; not a project dependency).
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(import.meta.url);
const playwright = (() => {
	try {
		return require('playwright');
	} catch {
		return require(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
	}
})();

const svg = readFileSync(path.join(root, 'src/lib/assets/favicon.svg'), 'utf8');
const background = '#dce1e2';
// Maskable icons keep the logo inside the 80% safe zone; plain icons fill more of the square.
const icons = [
	{ file: 'icon-192.png', size: 192, logo: 0.7 },
	{ file: 'icon-512.png', size: 512, logo: 0.7 },
	{ file: 'icon-maskable-192.png', size: 192, logo: 0.5 },
	{ file: 'icon-maskable-512.png', size: 512, logo: 0.5 },
	{ file: 'apple-touch-icon.png', size: 180, logo: 0.65 }
];

async function render(browser) {
	for (const { file, size, logo } of icons) {
		const page = await browser.newPage({ viewport: { width: size, height: size } });
		const source = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
		const inner = String(size * logo);
		await page.setContent(
			`<body style="margin:0;width:${String(size)}px;height:${String(size)}px;display:grid;place-items:center;background:${background}">` +
				`<img src="${source}" style="width:${inner}px;height:${inner}px;object-fit:contain"></body>`
		);
		await page.locator('img').evaluate((img) => img.decode());
		await page.screenshot({ path: path.join(root, 'static/icons', file), omitBackground: false });
		await page.close();
		console.log(`static/icons/${file}`);
	}
}

const browser = await playwright.chromium.launch();
try {
	await render(browser);
} finally {
	await browser.close();
}
