import { expect, it, vi } from 'vitest';
import { takeFocus } from './focus';

it('gives the focus to the element', () => {
	const element = { focus: vi.fn() };
	takeFocus(element);
	expect(element.focus).toHaveBeenCalledOnce();
});
