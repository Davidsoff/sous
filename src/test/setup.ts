import { cleanup, configure } from '@testing-library/svelte';
import { overlays } from '@ui-sdk/core/overlays';
import { afterEach } from 'vitest';

declare global {
	var __UI_SDK_STRICT__: boolean | undefined;
}
globalThis.__UI_SDK_STRICT__ = true;

// About 100 ms after a field error or a toast shows, ui-sdk copies its text into a hidden live region.
// Text queries skip that region, so they find one element however slow the machine is.
configure({ defaultIgnore: 'script, style, [data-ui-sdk-announcer]' });

// Assign rather than ??=: jsdom has some of these without the parts ui-sdk needs.
HTMLElement.prototype.showPopover = function () {};
HTMLElement.prototype.hidePopover = function () {};
Element.prototype.getAnimations = () => [];
Element.prototype.scrollIntoView = function () {};
Element.prototype.checkVisibility = () => true;
Element.prototype.getClientRects = () => [] as unknown as DOMRectList;
document.elementFromPoint = () => null;
document.elementsFromPoint = () => [];
if (!('ResizeObserver' in globalThis)) {
	globalThis.ResizeObserver = class {
		observe() {}
		unobserve() {}
		disconnect() {}
	};
}
document.head.append(
	Object.assign(document.createElement('style'), {
		textContent: '[popover] { display: block !important }'
	})
);

let objectUrls = 0;
URL.createObjectURL = () => `blob:test/${String(++objectUrls)}`;
URL.revokeObjectURL = () => {};

globalThis.matchMedia = (query: string) => {
	return {
		matches: false,
		media: query,
		onchange: null,
		addEventListener() {},
		removeEventListener() {},
		dispatchEvent: () => false
	} as unknown as MediaQueryList;
};

// Tests render OverlayHost per test, but the toaster checks for a host once, a second after its
// first toast, which can land between two tests. A standing host count keeps that check quiet.
overlays.attachHost();

afterEach(cleanup);
