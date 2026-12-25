// Makes a screenshot of each page at 390px and 1280px, light and dark: <out dir>/<name>-<390|1280>-<light|dark>.png.
// Usage: npm run browser:shots -- [<out dir> [--viewport] [<name>=<path>]...], or node scripts/browser/shots.mjs <base URL> <out dir> ...
// With no <name>=<path>, it takes each page of the seed. --viewport takes only the visible screen, for cook mode and the fixed bars.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { parseArgs } from 'node:util';

// Playwright is installed globally (NODE_PATH), not as a project dependency.
const { chromium } = createRequire(import.meta.url)('playwright');

const { values, positionals } = parseArgs({ options: { viewport: { type: 'boolean', default: false } }, allowPositionals: true });
const isFullPage = !values.viewport;
const [base, out, ...named] = positionals;
if (!base || !out) throw new Error('Usage: node scripts/browser/shots.mjs <base URL> <out dir> [--viewport] [<name>=<path>]...');

const pomodoro = 'Mains/Spaghetti al Pomodoro';
const seedPages = [
	['library', '/'],
	['library-search', '/?q=potato'],
	['library-empty', '/?q=zzzz'],
	['recipe', `/recipes/${pomodoro}`],
	['recipe-long', '/recipes/Mains/Lemon Roast Chicken with a Very Long Title for Wrapping Checks'],
	['recipe-errors', '/recipes/Mains/Chilli with Errors'],
	['recipe-bare', '/recipes/Toast'],
	['cook', `/cook/${pomodoro}`],
	['edit', `/edit/${pomodoro}`],
	['new', '/new'],
	['import', '/import'],
	['plan', '/plan'],
	['plan-w49', '/plan/2026-W49'],
	['shopping', '/shopping'],
	['pantry', '/pantry'],
	['history', '/history/Basics/Tomato Sauce'],
	['settings', '/settings'],
	['error', '/recipes/Nope/Missing']
];
const splitName = (/** @type {string} */ item) => {
	const end = item.indexOf('=/');
	if (end < 1) throw new Error(`Give each page as <name>=<path>, for example plan=/plan. Got: ${item}`);
	return [item.slice(0, end), item.slice(end + 1)];
};
const pages = named.length > 0 ? named.map((item) => splitName(item)) : seedPages;
const sizes = [
	{ width: 390, height: 844, mobile: true },
	{ width: 1280, height: 800, mobile: false }
];

// Lazy images load when they are near the screen, so scroll once through the page. Then make the viewport as high as the page:
// the fixed tab bar is then below the content and not over it.
/**
@param {any} page
@param {{ width: number, height: number }} size
*/
async function showFullPage(page, size) {
	await page.evaluate(async () => {
		for (let y = 0; y < document.documentElement.scrollHeight; y += window.innerHeight) {
			window.scrollTo(0, y);
			await new Promise((resolve) => {
				requestAnimationFrame(() => requestAnimationFrame(resolve));
			});
		}
		window.scrollTo(0, 0);
	});
	/**
	@type {number}
	*/
	const height = await page.evaluate(() => document.documentElement.scrollHeight);
	await page.setViewportSize({ width: size.width, height: Math.max(height, size.height) });
}

/**
@param {any} page
@param {{ name: string, url: string, size: { width: number, height: number }, file: string }} shot
@returns {Promise<string[]>} The problems of the page.
*/
async function takeShot(page, { name, url, size, file }) {
	const problems = [];
	const response = await page.goto(url, { waitUntil: 'networkidle' });
	if (name !== 'error' && response.status() !== 200) problems.push(`status ${String(response.status())}`);
	if (isFullPage) await showFullPage(page, size);
	await page.waitForFunction(
		() => document.fonts.status === 'loaded' && [...document.images].every((image) => image.complete || image.loading === 'lazy')
	);
	const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
	if (extra > 1) problems.push(`scrolls sideways by ${String(extra)}px`);
	await page.screenshot({ path: file, fullPage: isFullPage });
	return problems;
}

mkdirSync(out, { recursive: true });
const browser = await chromium.launch();

/**
@param {{ name: string, url: string, size: { width: number, height: number, mobile: boolean }, scheme: string }} job
*/
async function runJob({ name, url, size, scheme }) {
	const { width, height, mobile } = size;
	const context = await browser.newContext({
		viewport: { width, height },
		colorScheme: scheme,
		hasTouch: mobile,
		isMobile: mobile,
		reducedMotion: 'reduce',
		timezoneId: 'UTC',
		serviceWorkers: 'block'
	});
	const page = await context.newPage();
	const label = `${name}-${String(width)}-${scheme}`;
	const problems = [];
	page.on('pageerror', (error) => {
		problems.push(`page error: ${String(error)}`);
	});
	try {
		problems.push(...(await takeShot(page, { name, url, size, file: path.join(out, `${label}.png`) })));
	} catch (error) {
		problems.push(String(error).split('\n', 1)[0]);
	}
	await context.close();
	for (const problem of problems) console.log(`${label}: ${problem}`);
	return problems.length;
}

const jobs = pages
	.flatMap(([name, route]) =>
		sizes.flatMap((size) => ['light', 'dark'].map((scheme) => ({ name, url: base + encodeURI(route), size, scheme })))
	)
	.values();
// The workers take their jobs from one iterator, so 3 jobs run at the same time.
async function work() {
	let count = 0;
	for (const job of jobs) count += await runJob(job);
	return count;
}
const counts = await Promise.all([work(), work(), work()]);
await browser.close();
let problemCount = 0;
for (const count of counts) problemCount += count;
console.log(`${String(pages.length * 4)} screenshots, ${String(problemCount)} problem(s): ${out}`);
if (problemCount > 0) process.exitCode = 1;
