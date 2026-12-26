// Checks facts that jsdom cannot show, on a server with the seed: <base URL> <output directory>.
// Exit code 1 means that a fact is false. The output names the fact and has a screenshot of the page.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { launchBrowser } from './launch.mjs';
import { contextOptions, firstLine, recipes, viewports } from './shared.mjs';

const [base = '', out = ''] = process.argv.slice(2);
if (!base || !out) throw new Error('Usage: node scripts/browser/check.mjs <base URL> <output directory>');
const [phone, desktop] = viewports;
const TIMEOUT_MS = 10_000;
const photo = path.join(import.meta.dirname, 'photos/lemon-pasta.jpg');

/**
@param {import('playwright').Page} page
*/
function workspace(page) {
	const preview = page.getByRole('region', { name: 'Preview' });
	return { editor: page.getByLabel('Cooklang', { exact: true }), preview, typed: preview.getByText('zebra fruit').first() };
}

// The preview must show this text, so the check knows that it is not an old preview.
/**
@param {import('playwright').Page} page
*/
async function typeRecipe(page) {
	await page.goto(`${base}/new`, { waitUntil: 'networkidle' });
	const parts = workspace(page);
	await parts.editor.fill('Cut the @zebra fruit{2}.');
	return parts;
}

/**
@param {import('playwright').Page} page
*/
async function panesSideBySide(page) {
	const { editor, preview, typed } = await typeRecipe(page);
	await typed.waitFor();
	const [left, right] = [await editor.boundingBox(), await preview.boundingBox()];
	if (!left || !right) throw new Error('The editor or the preview is not visible.');
	const isBeside = left.x + left.width <= right.x && right.x + right.width <= desktop.size.width;
	const isSameHeight = left.y < right.y + right.height && right.y < left.y + left.height;
	if (!isBeside || !isSameHeight) throw new Error(`Editor: ${JSON.stringify(left)}, preview: ${JSON.stringify(right)}.`);
}

/**
@param {import('playwright').Page} page
*/
async function tabsChangePane(page) {
	const { editor, preview, typed } = await typeRecipe(page);
	await preview.waitFor({ state: 'hidden' });
	await page.getByRole('tab', { name: 'Preview' }).click();
	await typed.waitFor();
	await editor.waitFor({ state: 'hidden' });
	await page.getByRole('tab', { name: 'Edit' }).click();
	await editor.waitFor();
	await preview.waitFor({ state: 'hidden' });
}

/**
@param {import('playwright').Page} page
*/
async function removeButtonHoldsText(page) {
	await page.goto(`${base}/new`, { waitUntil: 'networkidle' });
	await page.locator('input[type=file]').first().setInputFiles(photo);
	const button = page.getByRole('list', { name: 'New photo' }).getByRole('button', { name: 'Remove' });
	await button.waitFor();
	const { box, text } = await button.evaluate((/** @type {HTMLElement} */ element) => {
		const range = document.createRange();
		range.selectNodeContents(element);
		return { box: element.getBoundingClientRect().toJSON(), text: range.getBoundingClientRect().toJSON() };
	});
	const isInside = text.left >= box.left && text.right <= box.right && text.top >= box.top && text.bottom <= box.bottom;
	if (!isInside) throw new Error(`Button: ${JSON.stringify(box)}, text: ${JSON.stringify(text)}.`);
}

// Runs in the page.
async function savedPaths() {
	const names = await caches.keys();
	const saved = await Promise.all(
		names.map(async (name) => {
			const cache = await caches.open(name);
			return cache.keys();
		})
	);
	return saved.flat().map(({ url }) => {
		const { pathname } = new URL(url);
		return pathname;
	});
}

// The service worker saves the data after the page shows. waitForFunction() does not wait for the promise of an async function.
/**
@param {import('playwright').Page} page
@param {string} start The start of the path of the saved data.
*/
async function waitUntilSaved(page, start) {
	const end = Date.now() + TIMEOUT_MS;
	while (Date.now() < end) {
		const paths = await page.evaluate(savedPaths);
		if (paths.some((saved) => saved.startsWith(start))) return;
		await setTimeout(50);
	}
	throw new Error('The service worker did not save the data of cook mode when the recipe opened.');
}

/**
@param {import('playwright').Page} page
*/
async function cookOffline(page) {
	await page.goto(base);
	await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
	// A full load of the recipe page saves other data than its link does, so use the link.
	const recipePath = encodeURI(recipes.pomodoro);
	await page.locator(`main a[href="/recipes/${recipePath}"]`).first().click();
	const moreServings = page.getByRole('button', { name: 'More servings' });
	await moreServings.waitFor();
	await waitUntilSaved(page, `/cook/${recipePath}`);
	await page.context().setOffline(true);
	await moreServings.click();
	await page.locator(`main a[href="/cook/${recipePath}?servings=3"]`).click();
	// The recipe has 200 g for 2 servings.
	await page.getByRole('region', { name: 'Current step' }).waitFor();
	await page.getByRole('listitem').filter({ hasText: 'spaghetti' }).getByText('300 g').waitFor();
}

const checks = [
	{ name: 'new-panes-1280', fact: 'The editor and its preview are side by side', viewport: desktop, run: panesSideBySide },
	{ name: 'new-tabs-390', fact: 'One pane shows, and the tabs change it', viewport: phone, run: tabsChangePane },
	{ name: 'remove-photo-1280', fact: 'The Remove button holds its text', viewport: desktop, run: removeButtonHoldsText },
	{ name: 'remove-photo-390', fact: 'The Remove button holds its text', viewport: phone, run: removeButtonHoldsText },
	{ name: 'cook-offline', fact: 'The Cook link of an opened recipe works offline', viewport: phone, run: cookOffline }
];

// The call log of a timeout names the element that did not come.
/**
@param {unknown} error
*/
function reason(error) {
	const awaited = String(error)
		.split('\n')
		.find((line) => line.includes('waiting for'));
	return awaited === undefined ? firstLine(error) : `${firstLine(error)} ${awaited.trim()}.`;
}

mkdirSync(out, { recursive: true });
const browser = await launchBrowser();
/**
@param {(typeof checks)[number]} check
*/
async function isTrue({ name, fact, viewport, run }) {
	const context = await browser.newContext(contextOptions(viewport, 'light'));
	context.setDefaultTimeout(TIMEOUT_MS);
	const page = await context.newPage();
	try {
		await run(page);
		console.log(`ok    ${name}: ${fact}`);
		return true;
	} catch (error) {
		const file = path.join(out, `${name}.png`);
		console.log(`FAIL  ${name}: ${fact}. ${reason(error)} Screenshot: ${file}`);
		await page.screenshot({ path: file });
		return false;
	} finally {
		await context.close();
	}
}
const results = await Promise.all(checks.map((check) => isTrue(check)));
await browser.close();
if (results.includes(false)) process.exitCode = 1;
