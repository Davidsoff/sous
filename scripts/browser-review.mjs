// Real-browser review: overflow, keyboard reach and painted contrast on every page.
// Usage: node scripts/browser-review.mjs [baseUrl] [outDir]  (server running with seeded data)
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

// Playwright is installed globally (NODE_PATH), not as a project dependency.
const { chromium } = createRequire(import.meta.url)('playwright');

const base = process.argv[2] ?? 'http://localhost:3000';
const out = process.argv[3] ?? 'review-out';
mkdirSync(out, { recursive: true });

const recipe = 'Mains/Spaghetti al Pomodoro';
const pages = [
	['home', '/'],
	['recipe', `/recipes/${recipe}`],
	['recipe-long', '/recipes/Mains/Lemon Roast Chicken with a Very Long Title for Wrapping Checks'],
	['cook', `/cook/${recipe}`],
	['edit', `/edit/${recipe}`],
	['new', '/new'],
	['import', '/import'],
	['plan', '/plan/2026-W49'],
	['shopping', '/shopping'],
	['pantry', '/pantry'],
	['history', '/history/Basics/Tomato Sauce'],
	['settings', '/settings'],
	['error', '/recipes/Nope/Missing']
];
const viewports = [
	['phone', { width: 390, height: 844 }, true],
	['desktop', { width: 1280, height: 800 }, false]
];
const schemes = ['light', 'dark'];

// Runs in the page: painted contrast of every visible text element and control edge.
function audit(scope) {
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = 1;
	const context = canvas.getContext('2d', { willReadFrequently: true });
	const rgba = (css) => {
		context.clearRect(0, 0, 1, 1);
		context.fillStyle = '#000';
		context.fillStyle = css;
		context.fillRect(0, 0, 1, 1);
		const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
		return a === 0 ? [0, 0, 0, 0] : [r, g, b, a / 255];
	};
	const over = (top, bottom) => {
		const a = top[3] + bottom[3] * (1 - top[3]);
		return a === 0
			? [0, 0, 0, 0]
			: [0, 1, 2].map((index) => (top[index] * top[3] + bottom[index] * bottom[3] * (1 - top[3])) / a).concat(a);
	};
	const lum = ([r, g, b]) => {
		const c = [r, g, b].map((v) => {
			v /= 255;
			return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
		});
		return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
	};
	const ratio = (a, b) => {
		const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
		return Math.round(((l1 + 0.05) / (l2 + 0.05)) * 100) / 100;
	};
	const pageBg = rgba(getComputedStyle(document.body).backgroundColor);
	const backdrop = (element) => {
		const layers = [];
		let isImage = false;
		for (let node = element; node && node.nodeType === 1; node = node.parentElement) {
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
	const opacity = (element) => {
		let o = 1;
		for (let node = element; node && node.nodeType === 1; node = node.parentElement) o *= Number(getComputedStyle(node).opacity);
		return o;
	};
	const visible = (element) => {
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
	const describe = (element) => {
		const slot = element.getAttribute('data-slot');
		const text = (element.getAttribute('aria-label') || element.textContent || element.getAttribute('placeholder') || '')
			.trim()
			.replaceAll(/\s+/g, ' ')
			.slice(0, 40);
		return `${element.tagName.toLowerCase()}${slot ? `[${slot}]` : ''}${element.className && typeof element.className === 'string' ? '.' + element.className.split(' ', 1)[0] : ''} "${text}"`;
	};
	const root = scope ? document.querySelector(scope) : document.body;
	const issues = [];
	const seen = new Set();
	for (const element of root.querySelectorAll('*')) {
		if (!visible(element)) continue;
		const isOwn = [...element.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
		const s = getComputedStyle(element);
		const inputLike = element.matches('input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file]), textarea, select');
		if (isOwn || (inputLike && (element.value || element.placeholder))) {
			const { bg, image } = backdrop(element);
			if (!image) {
				const fg = over(
					rgba(s.color).map((v, index) => (index === 3 ? v * opacity(element) : v)),
					bg
				);
				const size = Number.parseFloat(s.fontSize);
				const isLarge = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
				const need = isLarge ? 3 : 4.5;
				const r = ratio(fg, bg);
				const disabled = element.closest('[data-disabled], :disabled, [aria-disabled="true"]');
				if (r < need) issues.push({ kind: disabled ? 'text-disabled' : 'text', el: describe(element), ratio: r, need });
				if (inputLike && element.placeholder && !element.value) {
					const ph = getComputedStyle(element, '::placeholder');
					const pr = ratio(over(rgba(ph.color), bg), bg);
					if (pr < 4.5) issues.push({ kind: 'placeholder', el: describe(element), ratio: pr, need: 4.5 });
				}
			}
		}
		const slot = element.getAttribute('data-slot') ?? '';
		if (/^(checkbox|combobox-input|date-input|input|number-input|search-input|select-trigger|switch|textarea)/.test(slot) || inputLike) {
			const bw = Number.parseFloat(s.borderTopWidth);
			const key = element;
			if (bw > 0 && !seen.has(key) && !element.closest('[data-disabled], :disabled')) {
				seen.add(key);
				const parentBg = backdrop(element.parentElement).bg;
				const r = ratio(over(rgba(s.borderTopColor), parentBg), parentBg);
				const fillR = ratio(backdrop(element).bg, parentBg);
				if (r < 3 && fillR < 3) issues.push({ kind: 'edge', el: describe(element), ratio: r, need: 3 });
			}
		}
	}
	return issues;
}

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
				wide.push(`${element.tagName.toLowerCase()}.${element.className.split(' ', 1)[0]} right=${Math.round(r.right)}`);
			}
		}
	}
	return { scrollWidth: document.documentElement.scrollWidth, width: w, wide: wide.slice(0, 8) };
}

function focusInfo() {
	const element = document.activeElement;
	if (!element || element === document.body) return null;
	const s = getComputedStyle(element);
	const name =
		element.getAttribute('aria-label') ||
		(element.getAttribute('aria-labelledby') &&
			element
				.getAttribute('aria-labelledby')
				.split(' ')
				.map((id) => document.getElementById(id)?.textContent ?? '')
				.join(' ')) ||
		element.labels?.[0]?.textContent ||
		element.textContent ||
		element.getAttribute('title') ||
		element.getAttribute('placeholder') ||
		'';
	const r = element.getBoundingClientRect();
	const ringed = (node) => {
		const st = getComputedStyle(node);
		return (st.outlineStyle !== 'none' && Number.parseFloat(st.outlineWidth) > 0) || st.boxShadow !== 'none';
	};
	let isOutline = ringed(element);
	for (let n = element.parentElement, index = 0; !isOutline && n && n !== document.body && index < 6; n = n.parentElement, index++)
		isOutline = ringed(n);
	const isRing = false;
	return {
		el: `${element.tagName.toLowerCase()}[${element.getAttribute('data-slot') ?? ''}]`,
		name: name.trim().replaceAll(/\s+/g, ' ').slice(0, 50),
		indicator: isOutline || isRing,
		outlineColor: s.outlineColor,
		inViewport: r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth,
		hidden: r.width === 0 || r.height === 0
	};
}

async function tabThrough(page) {
	await page.evaluate(() => {
		document.activeElement?.blur();
		window.scrollTo(0, 0);
	});
	const stops = [];
	for (let index = 0; index < 80; index++) {
		await page.keyboard.press('Tab');
		await page.waitForTimeout(30);
		const info = await page.evaluate(focusInfo);
		if (!info) break;
		const key = `${info.el}|${info.name}`;
		if (stops.length > 0 && stops[0].key === key) break;
		stops.push({ key, ...info });
	}
	return stops.map(({ key, ...rest }) => rest);
}

const POPUP = '[role=dialog]:visible, [role=alertdialog]:visible, [role=menu]:visible, [role=listbox]:visible';

async function inScope(page, locator) {
	return locator.evaluate((element, source) => {
		const function_ = new Function(`return (${source})`)();
		element.dataset.reviewTarget = '';
		const result = function_('[data-review-target]');
		delete element.dataset.reviewTarget;
		return result;
	}, audit.toString());
}

// Opens a dialog, tabs round it, opens its comboboxes and steps its date inputs, auditing each state.
async function dialogFlow(page, prefix, flow) {
	const result = { flow: flow.name, issues: [], stops: [] };
	try {
		await page.goto(base + encodeURI(flow.path), { waitUntil: 'networkidle' });
		for (const step of flow.open) {
			await page.getByRole(step.role, { name: step.name, exact: true }).first().click();
			await page.waitForTimeout(250);
		}
		const dialog = page.locator('[role=dialog]:visible, [role=alertdialog]:visible').last();
		await dialog.waitFor({ timeout: 2000 });
		const box = await dialog.boundingBox();
		const vp = page.viewportSize();
		result.inViewport = box.x >= 0 && box.y >= 0 && box.x + box.width <= vp.width + 1 && box.y + box.height <= vp.height + 1;
		result.issues.push(...(await inScope(page, dialog)).map((x) => ({ state: 'open', ...x })));
		for (let index = 0; index < 30; index++) {
			await page.keyboard.press('Tab');
			await page.waitForTimeout(30);
			const info = await page.evaluate(focusInfo);
			const inside = await dialog.evaluate((element) => element.contains(document.activeElement));
			if (!inside) result.focusEscaped = info?.name ?? 'body';
			if (!info || result.stops.some((s) => s.key === `${info.el}|${info.name}`)) break;
			result.stops.push({ key: `${info.el}|${info.name}`, name: info.name, indicator: info.indicator });
		}
		for (const input of await dialog.locator('[data-slot=combobox-input]:visible').all()) {
			await input.focus();
			await page.keyboard.press('ArrowDown');
			await page.waitForTimeout(250);
			const list = page.locator('[role=listbox]:visible').last();
			if (await list.count()) {
				const lb = await list.boundingBox();
				result.comboboxInViewport = lb.y >= 0 && lb.y + lb.height <= vp.height + 1 && lb.x >= 0 && lb.x + lb.width <= vp.width + 1;
				result.issues.push(...(await inScope(page, list)).map((x) => ({ state: 'combobox', ...x })));
				await page.screenshot({ path: `${out}/${prefix}-${flow.name}-combobox.png` });
			} else result.comboboxOpened = false;
			await page.keyboard.press('Escape');
			await page.waitForTimeout(150);
		}
		const segments = dialog.locator('[data-slot=date-input-segment][role=spinbutton]:visible');
		if (await segments.count()) {
			await segments.first().focus();
			await page.keyboard.press('ArrowUp');
			await page.keyboard.press('Tab');
			await page.keyboard.press('ArrowUp');
			result.dateValue = await segments.first().evaluate((element) => element.closest('[data-slot=date-input]').textContent.trim());
			result.issues.push(...(await inScope(page, dialog)).map((x) => ({ state: 'date', ...x })));
		}
		const picker = dialog.locator('[data-slot=date-picker-trigger]:visible');
		if (await picker.count()) {
			await picker.first().focus();
			await page.keyboard.press('Enter');
			await page.waitForTimeout(700);
			const calendar = page.locator('[data-slot=date-picker-content]:visible, [data-slot=calendar]:visible').last();
			if (await calendar.count()) {
				await page.keyboard.press('ArrowRight');
				await page.waitForTimeout(100);
				const callback = await calendar.boundingBox();
				result.calendarInViewport =
					callback.x >= 0 &&
					callback.y >= 0 &&
					callback.x + callback.width <= vp.width + 1 &&
					callback.y + callback.height <= vp.height + 1;
				result.calendarFocus = await page.evaluate(
					() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent
				);
				result.issues.push(...(await inScope(page, calendar)).map((x) => ({ state: 'calendar', ...x })));
				await page.screenshot({ path: `${out}/${prefix}-${flow.name}-calendar.png` });
				await page.keyboard.press('Escape');
				await page.waitForTimeout(700);
				result.escapeKeptDialog = await dialog.isVisible();
			} else result.calendarOpened = false;
		}
		await page.screenshot({ path: `${out}/${prefix}-${flow.name}.png` });
		await page.keyboard.press('Escape');
		await page.waitForTimeout(250);
		if (await page.locator('[role=dialog]:visible, [role=alertdialog]:visible').count()) {
			await page.keyboard.press('Escape');
			await page.waitForTimeout(250);
		}
		result.closed = !(await page.locator('[role=dialog]:visible').count());
	} catch (error) {
		result.error = String(error).split('\n', 1)[0];
	}
	result.issues = result.issues.filter((x) => x.kind !== 'text-disabled');
	result.stops = result.stops.map(({ key, ...rest }) => rest);
	return result;
}

const flows = [
	{ name: 'pantry-add', path: '/pantry', open: [{ role: 'button', name: 'Add item' }] },
	{ name: 'plan-add', path: '/plan/2026-W49', open: [{ role: 'button', name: 'Add meal on Monday' }] },
	{ name: 'recipe-plan', path: `/recipes/${recipe}`, open: [{ role: 'button', name: 'Add to plan' }] },
	{
		name: 'shopping-aisle',
		path: '/shopping',
		open: [
			{ role: 'button', name: 'Actions for garlic' },
			{ role: 'menuitem', name: 'Move to aisle…' }
		]
	},
	{ name: 'cook-steps', path: `/cook/${recipe}`, open: [{ role: 'button', name: 'All steps' }] }
];

async function popups(page, name, prefix) {
	const results = [];
	const triggers = await page.locator('[aria-haspopup]:visible, [data-slot=date-input] input:visible, input[type=date]:visible').all();
	for (const [index, trigger] of triggers.slice(0, 6).entries()) {
		const label = ((await trigger.getAttribute('aria-label')) ?? (await trigger.textContent()) ?? '').trim().slice(0, 30);
		try {
			await trigger.focus();
			const isDate = await trigger.evaluate((element) => element.tagName === 'INPUT');
			if (isDate) {
				await trigger.press('ArrowUp');
				results.push({ trigger: label || 'date', kind: 'date-input', value: await trigger.inputValue() });
				continue;
			}
			await trigger.press('Enter');
			// Phone sheets slide in and out, even with reduced motion.
			await page.waitForTimeout(700);
			const popup = page.locator(POPUP).last();
			if (!(await popup.count())) {
				results.push({ trigger: label, opened: false });
				continue;
			}
			const box = await popup.boundingBox();
			const vp = page.viewportSize();
			const topLayer = await popup.evaluate((element) => {
				try {
					return element.matches(':popover-open') || element.matches(':modal') || !!element.closest(':popover-open, :modal');
				} catch {
					return false;
				}
			});
			const focusInside = await popup.evaluate((element) => element.contains(document.activeElement));
			await page.keyboard.press('ArrowDown');
			await page.waitForTimeout(80);
			const issues = await page.evaluate(audit, null);
			const shot = `${out}/${prefix}-popup${index}.png`;
			await page.screenshot({ path: shot });
			results.push({
				trigger: label,
				opened: true,
				topLayer,
				focusInside,
				inViewport: box ? box.x >= 0 && box.y >= 0 && box.x + box.width <= vp.width + 1 && box.y + box.height <= vp.height + 1 : null,
				issues: issues.filter((x) => x.kind !== 'text-disabled')
			});
			await page.keyboard.press('Escape');
			await page.waitForTimeout(700);
			const stillOpen = await page.locator(POPUP).count();
			if (stillOpen) results.at(-1).escapeClosed = false;
		} catch (error) {
			results.push({ trigger: label, error: String(error).split('\n', 1)[0] });
			await page.keyboard.press('Escape').catch(() => {});
		}
	}
	return results;
}

async function hoverStates(page) {
	const issues = [];
	const buttons = await page
		.locator('[data-slot=button]:visible, [data-slot=menu-trigger]:visible, [data-slot=select-trigger]:visible, [data-slot=toggle]:visible')
		.all();
	for (const button of buttons.slice(0, 40)) {
		try {
			await button.hover({ timeout: 500 });
			await page.waitForTimeout(160);
			const found = await button.evaluate((element, source) => {
				const function_ = new Function(`return (${source})`)();
				element.dataset.reviewTarget = '';
				const result = function_('[data-review-target]');
				delete element.dataset.reviewTarget;
				return result;
			}, audit.toString());
			for (const issue of found) if (issue.kind !== 'text-disabled') issues.push({ state: 'hover', ...issue });
			await button.focus();
			const focus = await button.evaluate((element, source) => {
				const function_ = new Function(`return (${source})`)();
				element.dataset.reviewTarget = '';
				const result = function_('[data-review-target]');
				delete element.dataset.reviewTarget;
				return result;
			}, audit.toString());
			for (const issue of focus) if (issue.kind !== 'text-disabled') issues.push({ state: 'focus', ...issue });
		} catch {}
	}
	await page.mouse.move(0, 0);
	return issues;
}

async function ringContrast(page) {
	return page.evaluate(() => {
		const element = document.createElement('div');
		document.body.append(element);
		element.style.color = 'var(--ui-ring)';
		const ring = getComputedStyle(element).color;
		element.remove();
		return { ring, bg: getComputedStyle(document.body).backgroundColor };
	});
}

const browser = await chromium.launch();
const report = {};
for (const [vpName, viewport, mobile] of viewports) {
	for (const scheme of schemes) {
		const context = await browser.newContext({
			viewport,
			deviceScaleFactor: 1,
			colorScheme: scheme,
			hasTouch: mobile,
			isMobile: mobile,
			reducedMotion: 'reduce'
		});
		const page = await context.newPage();
		const errors = [];
		page.on('pageerror', (e) => errors.push(String(e)));
		page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
		for (const [name, path] of pages) {
			const prefix = `${name}-${vpName}-${scheme}`;
			errors.length = 0;
			await page.goto(base + encodeURI(path), { waitUntil: 'networkidle' });
			await page.waitForTimeout(300);
			await page.screenshot({ path: `${out}/${prefix}.png`, fullPage: true });
			const entry = {
				overflow: await page.evaluate(overflow),
				contrast: (await page.evaluate(audit, null)).filter((x) => x.kind !== 'text-disabled'),
				disabled: (await page.evaluate(audit, null)).filter((x) => x.kind === 'text-disabled'),
				tab: await tabThrough(page)
			};
			entry.unnamed = entry.tab.filter((t) => !t.name);
			entry.noIndicator = entry.tab.filter((t) => !t.indicator && !t.hidden);
			entry.hover = await hoverStates(page);
			await page.goto(base + encodeURI(path), { waitUntil: 'networkidle' });
			entry.popups = await popups(page, name, prefix);
			entry.errors = [...errors].filter((e) => !/404|Not Found/.test(e) || name !== 'error');
			report[prefix] = entry;
			if (name === 'error') {
				entry.flows = [];
				for (const flow of flows) entry.flows.push(await dialogFlow(page, `${vpName}-${scheme}`, flow));
			}
			const n =
				(entry.flows ?? []).reduce((sum, f) => sum + f.issues.length + (f.error ? 1 : 0), 0) +
				entry.contrast.length +
				entry.hover.length +
				entry.unnamed.length +
				entry.noIndicator.length +
				(entry.overflow.wide.length > 0 ? 1 : 0);
			console.log(`${prefix}: ${n} issue(s), ${entry.tab.length} tab stops, ${entry.popups.length} popups`);
		}
		await context.close();
	}
}
await browser.close();
writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2));
console.log(`report: ${out}/report.json`);
