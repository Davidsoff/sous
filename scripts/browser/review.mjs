// Reviews overflow, keyboard focus and painted contrast on each page of a server with the seed: [<base URL>] [<output directory>].
// Exit code 1 means that the review has a finding. A flow that does not find its control is a finding.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pageFindings } from './report.mjs';
import { contextOptions, recipes, reviewWeek, schemes, viewports } from './shared.mjs';

// Playwright is installed globally (NODE_PATH), not as a project dependency.
const { chromium } = createRequire(import.meta.url)('playwright');

const base = process.argv[2] ?? 'http://localhost:3000';
const out = process.argv[3] ?? 'review-out';
mkdirSync(out, { recursive: true });

const pages = [
	['home', '/'],
	['recipe', `/recipes/${recipes.pomodoro}`],
	['recipe-long', `/recipes/${recipes.longTitle}`],
	['cook', `/cook/${recipes.pomodoro}`],
	['edit', `/edit/${recipes.pomodoro}`],
	['new', '/new'],
	['import', '/import'],
	['plan', `/plan/${reviewWeek}`],
	['shopping', '/shopping'],
	['basket', '/shopping/basket/albert-heijn'],
	['basket-links', '/shopping/basket/albert-heijn'],
	['basket-picnic', '/shopping/basket/picnic'],
	['pantry', '/pantry'],
	['history', `/history/${recipes.sauce}`],
	['settings', '/settings'],
	['error', '/recipes/Nope/Missing']
];

// After the other pages, because one server has one Picnic connection.
const connectedPages = [
	['basket-picnic-connected', '/shopping/basket/picnic'],
	['settings-picnic-connected', '/settings']
];

// The page `basket-links` shows this fill, as if the user opened part 1 of 2 and came back.
const OPEN_FILL_KEY = 'sous:open-fill:albert-heijn';
const openFill = {
	links: [
		{ url: 'https://www.ah.nl/mijnlijst/add-multiple?p=2001:1', productIds: ['2001'] },
		{ url: 'https://www.ah.nl/mijnlijst/add-multiple?p=2006:1', productIds: ['2006'] }
	],
	opened: [1],
	items: [
		{ key: 'garlic', productId: '2001', quantities: ['2'], optionalQuantities: [] },
		{ key: 'butter', productId: '2006', quantities: ['50%g'], optionalQuantities: [] }
	]
};

/**
@typedef {{ x: number, y: number, width: number, height: number }} Box
*/
/**
@typedef {{ width: number, height: number }} Size
*/
/**
@typedef {{ kind: string, el: string, ratio: number, need: number }} Issue
*/
/**
@typedef {{ el: string, name: string, indicator: boolean }} FocusInfo
*/
/**
@typedef {{ name: string, path: string, open: { role: string, name: string }[] }} Flow
*/
/**
@typedef {{ key: string, name: string }} Stop
*/
/**
@typedef {{ flow: string, issues: Issue[], stops: Stop[], error?: string }} FlowResult
*/

/**
@param {Box | null} box
@param {Size} size
*/
function isInside(box, size) {
	return box !== null && box.x >= 0 && box.y >= 0 && box.x + box.width <= size.width + 1 && box.y + box.height <= size.height + 1;
}

/**
@param {Box | null} box
@param {Box | null} frame
*/
function isInsideWidth(box, frame) {
	return box !== null && frame !== null && box.x >= frame.x && box.x + box.width <= frame.x + frame.width;
}

/**
@param {string} message
*/
function firstLine(message) {
	return message.split('\n', 1)[0];
}

// Runs in the page: painted contrast of every visible text element and control edge.
// Playwright ships this function to the page as text, so its helpers must stay inside it.
/* eslint-disable unicorn/consistent-function-scoping -- the helpers must stay inside audit() so that they travel with it into the page. */
/**
@param {string | null} scope
*/
// eslint-disable-next-line sonarjs/cognitive-complexity -- one function must hold the whole audit so that it can run in the page.
function audit(scope) {
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = 1;
	const context = canvas.getContext('2d', { willReadFrequently: true });
	/**
	@param {string} css
	*/
	const rgba = (css) => {
		context.clearRect(0, 0, 1, 1);
		context.fillStyle = '#000';
		context.fillStyle = css;
		context.fillRect(0, 0, 1, 1);
		const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
		return a === 0 ? [0, 0, 0, 0] : [r, g, b, a / 255];
	};
	/**
	@param {[number, number, number, number]} top
	@param {[number, number, number, number]} bottom
	*/
	const over = (top, bottom) => {
		const a = top[3] + bottom[3] * (1 - top[3]);
		return a === 0 ? [0, 0, 0, 0] : [...[0, 1, 2].map((index) => (top[index] * top[3] + bottom[index] * bottom[3] * (1 - top[3])) / a), a];
	};
	/**
	@param {number} channel
	*/
	const linear = (channel) => {
		const v = channel / 255;
		return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
	};
	/**
	@param {[number, number, number, number]} color
	*/
	const lum = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
	/**
	@param {[number, number, number, number]} a
	@param {[number, number, number, number]} b
	*/
	const ratio = (a, b) => {
		const luminances = [lum(a), lum(b)];
		return Math.round(((Math.max(...luminances) + 0.05) / (Math.min(...luminances) + 0.05)) * 100) / 100;
	};
	const pageBg = rgba(getComputedStyle(document.body).backgroundColor);
	/**
	@param {Element | null} element
	*/
	const backdrop = (element) => {
		const layers = [];
		let isImage = false;
		for (let node = element; node?.nodeType === 1; node = node.parentElement) {
			const s = getComputedStyle(node);
			if (s.backgroundImage !== 'none' && !s.backgroundImage.startsWith('url(')) isImage = true;
			if (node.tagName === 'IMG') isImage = true;
			const c = rgba(s.backgroundColor);
			if (c[3] > 0) layers.push(c);
			if (c[3] >= 1) break;
		}
		let bg = layers.at(-1)?.[3] >= 1 ? layers.pop() : over(layers.pop() ?? [0, 0, 0, 0], pageBg);
		while (layers.length > 0) bg = over(layers.pop(), bg);
		return { bg, image: isImage };
	};
	/**
	@param {Element | null} element
	*/
	const opacity = (element) => {
		let o = 1;
		for (let node = element; node?.nodeType === 1; node = node.parentElement) o *= Number(getComputedStyle(node).opacity);
		return o;
	};
	/**
	@param {Element} element
	*/
	const isVisible = (element) => {
		const r = element.getBoundingClientRect();
		const s = getComputedStyle(element);
		return (
			r.width > 0 &&
			r.height > 0 &&
			s.visibility !== 'hidden' &&
			!element.closest('[aria-hidden="true"], .visually-hidden, [data-slot="visually-hidden"]') &&
			opacity(element) > 0.05
		);
	};
	/**
	@param {HTMLElement} element
	*/
	const describe = (element) => {
		const slot = element.dataset.slot;
		const text = (element.getAttribute('aria-label') || element.textContent || element.getAttribute('placeholder') || '')
			.trim()
			.replaceAll(/\s+/gv, ' ')
			.slice(0, 40);
		const slotText = slot ? `[${slot}]` : '';
		const classText = element.className && typeof element.className === 'string' ? `.${String(element.className.split(' ', 1)[0])}` : '';
		return `${element.tagName.toLowerCase()}${slotText}${classText} "${text}"`;
	};
	const root = scope ? document.querySelector(scope) : document.body;
	const issues = [];
	const seen = new Set();
	for (const element of root.querySelectorAll('*')) {
		if (!isVisible(element)) continue;
		const isOwn = [...element.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
		const s = getComputedStyle(element);
		const isInputLike = element.matches(
			'input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file]), textarea, select'
		);
		if (isOwn || (isInputLike && (element.value || element.placeholder))) {
			const { bg, image } = backdrop(element);
			if (!image) {
				const fg = over(
					rgba(s.color).map((v, index) => (index === 3 ? v * opacity(element) : v)),
					bg
				);
				const size = Number(s.fontSize.replace('px', ''));
				const isLarge = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
				const need = isLarge ? 3 : 4.5;
				const r = ratio(fg, bg);
				const disabled = element.closest('[data-disabled], :disabled, [aria-disabled="true"]');
				if (r < need) issues.push({ kind: disabled ? 'text-disabled' : 'text', el: describe(element), ratio: r, need });
				if (isInputLike && element.placeholder && !element.value) {
					const ph = getComputedStyle(element, '::placeholder');
					const pr = ratio(over(rgba(ph.color), bg), bg);
					if (pr < 4.5) issues.push({ kind: 'placeholder', el: describe(element), ratio: pr, need: 4.5 });
				}
			}
		}
		const slot = element.dataset.slot ?? '';
		const isControl =
			isInputLike || /^(?:checkbox|combobox-input|date-input|input|number-input|search-input|select-trigger|switch|textarea)/v.test(slot);
		if (!isControl) continue;
		const bw = Number(s.borderTopWidth.replace('px', ''));
		if (bw <= 0 || seen.has(element) || element.closest('[data-disabled], :disabled')) continue;
		seen.add(element);
		const parentBg = backdrop(element.parentElement).bg;
		const r = ratio(over(rgba(s.borderTopColor), parentBg), parentBg);
		const fillR = ratio(backdrop(element).bg, parentBg);
		if (r < 3 && fillR < 3) issues.push({ kind: 'edge', el: describe(element), ratio: r, need: 3 });
	}
	return issues;
}
/* eslint-enable unicorn/consistent-function-scoping -- the helpers of audit() end here. */

function overflow() {
	const w = document.documentElement.clientWidth;
	const wide = [];
	if (document.documentElement.scrollWidth > w + 1) {
		for (const element of document.querySelectorAll('body *')) {
			const r = element.getBoundingClientRect();
			if (
				r.right > w + 1 &&
				r.width > 0 &&
				getComputedStyle(element).position !== 'fixed' &&
				!element.closest('[data-slot=visually-hidden], .visually-hidden')
			) {
				wide.push(`${element.tagName.toLowerCase()}.${String(element.className.split(' ', 1)[0])} right=${String(Math.round(r.right))}`);
			}
		}
	}
	return { scrollWidth: document.documentElement.scrollWidth, width: w, wide: wide.slice(0, 8) };
}

async function focusInfo() {
	const element = document.activeElement;
	if (!element || element === document.body) return null;
	// app.css gives each style change a transition of 0.01ms in reduced motion, so the focus styles apply one frame late.
	await new Promise((resolve) => {
		requestAnimationFrame(() => requestAnimationFrame(resolve));
	});
	const { dataset } = /** @type {HTMLElement} */ (element);
	const s = getComputedStyle(element);
	const name =
		element.getAttribute('aria-label') ||
		element
			.getAttribute('aria-labelledby')
			?.split(' ')
			.map((id) => document.querySelector(`#${CSS.escape(id)}`)?.textContent ?? '')
			.join(' ') ||
		element.labels?.[0]?.textContent ||
		element.textContent ||
		element.getAttribute('title') ||
		element.getAttribute('placeholder') ||
		'';
	const r = element.getBoundingClientRect();
	/**
	@param {Element} node
	*/
	const hasRing = (node) => {
		const st = getComputedStyle(node);
		return (st.outlineStyle !== 'none' && Number(st.outlineWidth.replace('px', '')) > 0) || st.boxShadow !== 'none';
	};
	let isOutline = hasRing(element);
	for (let n = element.parentElement, index = 0; !isOutline && n && n !== document.body && index < 6; n = n.parentElement, index++)
		isOutline = hasRing(n);
	return {
		el: `${element.tagName.toLowerCase()}[${dataset.slot ?? ''}]`,
		name: name.trim().replaceAll(/\s+/gv, ' ').slice(0, 50),
		indicator: isOutline,
		outlineColor: s.outlineColor,
		inViewport: r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth,
		hidden: r.width === 0 || r.height === 0
	};
}

/* eslint-disable sonarjs/no-fixed-wait-in-tests -- this script is not a test; the animations and popups have no event to wait for. */

async function tabThrough(page) {
	await page.evaluate(() => {
		document.activeElement?.blur();
		window.scrollTo(0, 0);
	});
	const stops = [];
	for (let index = 0; index < 80; index++) {
		await page.keyboard.press('Tab');
		await page.waitForTimeout(30);
		/**
		@type {FocusInfo | null}
		*/
		const info = await page.evaluate(focusInfo);
		if (!info) break;
		const key = `${info.el}|${info.name}`;
		if (stops.length > 0 && stops[0].key === key) break;
		stops.push({ key, ...info });
	}
	return stops.map(({ key: _key, ...rest }) => rest);
}

const POPUP = '[role=dialog]:visible, [role=alertdialog]:visible, [role=menu]:visible, [role=listbox]:visible';

// Tags the element so that audit() can take it as its scope, then removes the tag.
async function inScope(page, locator) {
	await locator.evaluate((element) => {
		element.dataset.reviewTarget = '';
	});
	try {
		return await page.evaluate(audit, '[data-review-target]');
	} finally {
		await locator.evaluate((element) => {
			delete element.dataset.reviewTarget;
		});
	}
}

async function pressEscape(page) {
	try {
		await page.keyboard.press('Escape');
	} catch {
		// The page can close while an error is handled; there is nothing left to dismiss.
	}
}

// Opens a dialog, tabs round it, opens its comboboxes and steps its date inputs, auditing each state.
/**
@param {any} page
@param {string} prefix
@param {Flow} flow
*/
async function dialogFlow(page, prefix, flow) {
	const result = { flow: flow.name, issues: [], stops: [] };
	try {
		await runDialogFlow(page, prefix, flow, result);
	} catch (error) {
		result.error = firstLine(String(error));
	}
	result.issues = result.issues.filter((x) => x.kind !== 'text-disabled');
	result.stops = result.stops.map(({ key: _key, ...rest }) => rest);
	return result;
}

/**
@param {any} page
@param {string} prefix
@param {Flow} flow
@param {FlowResult} result
*/
async function runDialogFlow(page, prefix, flow, result) {
	await page.goto(base + encodeURI(flow.path), { waitUntil: 'networkidle' });
	for (const step of flow.open) {
		await page.getByRole(step.role, { name: step.name, exact: true }).first().click();
		await page.waitForTimeout(250);
	}
	const dialog = page.locator('[role=dialog]:visible, [role=alertdialog]:visible').last();
	await dialog.waitFor({ timeout: 2000 });
	const viewport = page.viewportSize();
	result.inViewport = isInside(await dialog.boundingBox(), viewport);
	const openIssues = await inScope(page, dialog);
	result.issues.push(...openIssues.map((x) => ({ state: 'open', ...x })));
	await tabRound(page, dialog, result);
	await checkComboboxes(page, dialog, prefix, flow, viewport, result);
	await checkDateInputs(page, dialog, result);
	await checkDatePicker(page, dialog, prefix, flow, viewport, result);
	await page.screenshot({ path: `${out}/${prefix}-${flow.name}.png` });
	await page.keyboard.press('Escape');
	await page.waitForTimeout(250);
	if (await page.locator('[role=dialog]:visible, [role=alertdialog]:visible').count()) {
		await page.keyboard.press('Escape');
		await page.waitForTimeout(250);
	}
	result.closed = !(await page.locator('[role=dialog]:visible').count());
}

/**
@param {any} page
@param {any} dialog
@param {FlowResult} result
*/
async function tabRound(page, dialog, result) {
	for (let index = 0; index < 30; index++) {
		await page.keyboard.press('Tab');
		await page.waitForTimeout(30);
		/**
		@type {FocusInfo | null}
		*/
		const info = await page.evaluate(focusInfo);
		const inside = await dialog.evaluate((element) => element.contains(document.activeElement));
		if (!inside) result.focusEscaped = info?.name ?? 'body';
		if (!info || result.stops.some((s) => s.key === `${info.el}|${info.name}`)) break;
		result.stops.push({ key: `${info.el}|${info.name}`, name: info.name, indicator: info.indicator });
	}
}

/**
@param {any} page
@param {any} dialog
@param {string} prefix
@param {Flow} flow
@param {Size} viewport
@param {FlowResult} result
*/
async function checkComboboxes(page, dialog, prefix, flow, viewport, result) {
	const inputs = await dialog.locator('[data-slot=combobox-input]:visible').all();
	for (const input of inputs) {
		await input.focus();
		await page.keyboard.press('ArrowDown');
		await page.waitForTimeout(250);
		const list = page.locator('[role=listbox]:visible').last();
		if (await list.count()) {
			// The list can be higher than its popup, which scrolls.
			const popup = await page.locator('[data-slot=combobox-content]:visible').last().boundingBox();
			const frame = await dialog.boundingBox();
			result.comboboxInViewport = isInside(popup, viewport);
			result.comboboxInDialog = isInsideWidth(popup, frame);
			const listIssues = await inScope(page, list);
			result.issues.push(...listIssues.map((x) => ({ state: 'combobox', ...x })));
			await page.screenshot({ path: `${out}/${prefix}-${flow.name}-combobox.png` });
		} else result.comboboxOpened = false;
		await page.keyboard.press('Escape');
		await page.waitForTimeout(150);
	}
}

async function checkDateInputs(page, dialog, result) {
	const segments = dialog.locator('[data-slot=date-input-segment][role=spinbutton]:visible');
	if (!(await segments.count())) return;
	await segments.first().focus();
	await page.keyboard.press('ArrowUp');
	await page.keyboard.press('Tab');
	await page.keyboard.press('ArrowUp');
	result.dateValue = await segments.first().evaluate((element) => element.closest('[data-slot=date-input]').textContent.trim());
	const dateIssues = await inScope(page, dialog);
	result.issues.push(...dateIssues.map((x) => ({ state: 'date', ...x })));
}

/**
@param {any} page
@param {any} dialog
@param {string} prefix
@param {Flow} flow
@param {Size} viewport
@param {FlowResult} result
*/
async function checkDatePicker(page, dialog, prefix, flow, viewport, result) {
	const picker = dialog.locator('[data-slot=date-picker-trigger]:visible');
	if (!(await picker.count())) return;
	await picker.first().focus();
	await page.keyboard.press('Enter');
	await page.waitForTimeout(700);
	const calendar = page.locator('[data-slot=date-picker-content]:visible, [data-slot=calendar]:visible').last();
	if (!(await calendar.count())) {
		result.calendarOpened = false;
		return;
	}
	await page.keyboard.press('ArrowRight');
	await page.waitForTimeout(100);
	result.calendarInViewport = isInside(await calendar.boundingBox(), viewport);
	result.calendarFocus = await page.evaluate(
		() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent
	);
	const calendarIssues = await inScope(page, calendar);
	result.issues.push(...calendarIssues.map((x) => ({ state: 'calendar', ...x })));
	await page.screenshot({ path: `${out}/${prefix}-${flow.name}-calendar.png` });
	await page.keyboard.press('Escape');
	await page.waitForTimeout(700);
	result.escapeKeptDialog = await dialog.isVisible();
}

const flows = [
	{ name: 'pantry-add', path: '/pantry', open: [{ role: 'button', name: 'Add item' }] },
	{ name: 'plan-add', path: `/plan/${reviewWeek}`, open: [{ role: 'button', name: 'Add dish on Monday' }] },
	{ name: 'recipe-plan', path: `/recipes/${recipes.pomodoro}`, open: [{ role: 'button', name: 'Add to plan' }] },
	{
		name: 'shopping-aisle',
		path: '/shopping',
		open: [
			{ role: 'button', name: 'Actions for garlic' },
			{ role: 'menuitem', name: 'Move to aisle…' }
		]
	},
	{ name: 'basket-product', path: '/shopping/basket/albert-heijn', open: [{ role: 'button', name: 'Choose product for garlic' }] },
	{
		name: 'basket-search',
		path: '/shopping/basket/albert-heijn',
		open: [
			{ role: 'button', name: 'Choose product for garlic' },
			{ role: 'button', name: 'Find products' }
		]
	},
	{ name: 'cook-steps', path: `/cook/${recipes.pomodoro}`, open: [{ role: 'button', name: 'All steps' }] }
];

/**
@param {any} page
@param {string} prefix
*/
async function popups(page, prefix) {
	const results = [];
	const triggers = await page.locator('[aria-haspopup]:visible, [data-slot=date-input] input:visible, input[type=date]:visible').all();
	for (const [index, trigger] of triggers.slice(0, 6).entries()) {
		const ariaLabel = await trigger.getAttribute('aria-label');
		const label = (ariaLabel ?? (await trigger.textContent()) ?? '').trim().slice(0, 30);
		results.push(await probeOrError(page, trigger, label, `${out}/${prefix}-popup${String(index)}.png`));
	}
	return results;
}

async function probeOrError(page, trigger, label, shot) {
	try {
		return await probeTrigger(page, trigger, label, shot);
	} catch (error) {
		await pressEscape(page);
		return { trigger: label, error: firstLine(String(error)) };
	}
}

async function probeTrigger(page, trigger, label, shot) {
	await trigger.focus();
	const isDate = await trigger.evaluate((element) => element.tagName === 'INPUT');
	if (isDate) {
		await trigger.press('ArrowUp');
		return { trigger: label || 'date', kind: 'date-input', value: await trigger.inputValue() };
	}
	await trigger.press('Enter');
	// Phone sheets slide in and out, even with reduced motion.
	await page.waitForTimeout(700);
	const popup = page.locator(POPUP).last();
	if (!(await popup.count())) return { trigger: label, opened: false };
	const box = await popup.boundingBox();
	const viewport = page.viewportSize();
	const topLayer = await popup.evaluate((element) => {
		try {
			return element.closest(':popover-open, :modal') !== null;
		} catch {
			return false;
		}
	});
	const focusInside = await popup.evaluate((element) => element.contains(document.activeElement));
	await page.keyboard.press('ArrowDown');
	await page.waitForTimeout(80);
	const issues = await page.evaluate(audit, null);
	await page.screenshot({ path: shot });
	const result = {
		trigger: label,
		opened: true,
		topLayer,
		focusInside,
		inViewport: box ? isInside(box, viewport) : null,
		issues: issues.filter((x) => x.kind !== 'text-disabled')
	};
	await page.keyboard.press('Escape');
	await page.waitForTimeout(700);
	if (await page.locator(POPUP).count()) result.escapeClosed = false;
	return result;
}

async function hoverIssues(page, button, issues) {
	await button.hover({ timeout: 500 });
	await page.waitForTimeout(160);
	const hover = await inScope(page, button);
	issues.push(...hover.filter((issue) => issue.kind !== 'text-disabled').map((issue) => ({ state: 'hover', ...issue })));
	await button.focus();
	const focus = await inScope(page, button);
	issues.push(...focus.filter((issue) => issue.kind !== 'text-disabled').map((issue) => ({ state: 'focus', ...issue })));
}

async function hoverIssuesOrNone(page, button, issues) {
	try {
		await hoverIssues(page, button, issues);
	} catch {
		// A control that cannot be hovered (hidden or covered) has no hover state to audit.
	}
}

async function hoverStates(page) {
	const issues = [];
	const buttons = await page
		.locator('[data-slot=button]:visible, [data-slot=menu-trigger]:visible, [data-slot=select-trigger]:visible, [data-slot=toggle]:visible')
		.all();
	for (const button of buttons.slice(0, 40)) await hoverIssuesOrNone(page, button, issues);
	await page.mouse.move(0, 0);
	return issues;
}

/**
@param {any} page
@param {string[]} errors
@param {{ name: string, path: string, vpName: string, scheme: string }} target
*/
async function reviewPage(page, errors, { name, path, vpName, scheme }) {
	const prefix = `${name}-${vpName}-${scheme}`;
	errors.length = 0;
	await page.goto(base + encodeURI(path), { waitUntil: 'networkidle' });
	await page.waitForTimeout(300);
	await page.screenshot({ path: `${out}/${prefix}.png`, fullPage: true });
	/**
	@type {{ wide: string[] }}
	*/
	const overflowInfo = await page.evaluate(overflow);
	/**
	@type {Issue[]}
	*/
	const painted = await page.evaluate(audit, null);
	/**
	@type {{ name: string, indicator: boolean, hidden: boolean }[]}
	*/
	const tab = await tabThrough(page);
	/**
	@type {unknown[]}
	*/
	const hover = await hoverStates(page);
	await page.goto(base + encodeURI(path), { waitUntil: 'networkidle' });
	/**
	@type {unknown[]}
	*/
	const popupResults = await popups(page, prefix);
	/**
	@type {FlowResult[]}
	*/
	const flowResults = [];
	if (name === 'error') for (const flow of flows) flowResults.push(await dialogFlow(page, `${vpName}-${scheme}`, flow));
	const entry = {
		overflow: overflowInfo,
		contrast: painted.filter((x) => x.kind !== 'text-disabled'),
		disabled: painted.filter((x) => x.kind === 'text-disabled'),
		tab,
		unnamed: tab.filter((t) => !t.name),
		noIndicator: tab.filter((t) => !t.indicator && !t.hidden),
		hover,
		popups: popupResults,
		flows: flowResults,
		errors: errors.filter((e) => !/404|Not Found/v.test(e) || name !== 'error')
	};
	const count = pageFindings(entry).length;
	console.log(`${prefix}: ${String(count)} finding(s), ${String(entry.tab.length)} tab stops, ${String(entry.popups.length)} popups`);
	return { prefix, entry, count };
}

const browser = await chromium.launch();
const report = {};
/**
@param {any} page
@param {string} name
*/
async function setOpenFill(page, name) {
	const value = name === 'basket-links' ? JSON.stringify(openFill) : null;
	await page.evaluate(
		([key, text]) => {
			if (text === null) localStorage.removeItem(key);
			else localStorage.setItem(key, text);
		},
		[OPEN_FILL_KEY, value]
	);
}

/**
@param {{ name: string, size: Size, mobile: boolean }} viewport
@param {string} scheme
@param {string[][]} targets
*/
async function reviewMode(viewport, scheme, targets) {
	let findingCount = 0;
	const context = await browser.newContext(contextOptions(viewport, scheme));
	const page = await context.newPage();
	const errors = [];
	page.on('pageerror', (e) => {
		errors.push(String(e));
	});
	page.on('console', (m) => {
		if (m.type() === 'error') errors.push(m.text());
	});
	await page.goto(base);
	for (const [name, path] of targets) {
		await setOpenFill(page, name);
		const { prefix, entry, count } = await reviewPage(page, errors, { name, path, vpName: viewport.name, scheme });
		report[prefix] = entry;
		findingCount += count;
	}
	await context.close();
	return findingCount;
}
// Each mode has its own browser context, so the modes run at the same time.
/**
@param {string[][]} targets
*/
const reviewModes = (targets) =>
	Promise.all(viewports.flatMap((viewport) => schemes.map((scheme) => reviewMode(viewport, scheme, targets))));
const counts = await reviewModes(pages);
const connected = await fetch(`${base}/api/settings`, {
	method: 'POST',
	headers: { 'content-type': 'application/json', origin: base },
	body: JSON.stringify({ action: 'connect-picnic', email: 'cook@example.com', password: 'secret' })
});
if (!connected.ok) throw new Error(`Sous did not connect the stub of Picnic: ${await connected.text()}`);
counts.push(...(await reviewModes(connectedPages)));
let findingCount = 0;
for (const count of counts) findingCount += count;
await browser.close();
writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2));
console.log(`${String(findingCount)} finding(s) on ${String(Object.keys(report).length)} page states, report: ${out}/report.json`);
if (findingCount > 0) process.exitCode = 1;
/* eslint-enable sonarjs/no-fixed-wait-in-tests -- the end of the script. */
