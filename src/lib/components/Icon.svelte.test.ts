import { render } from '@testing-library/svelte';
import { expect, test } from 'vitest';
import Icon from './Icon.svelte';

test('draws the named icon as decoration, with the class it is given', () => {
	const { container } = render(Icon, { name: 'plan', class: 'nav-icon' });
	const svg = container.querySelector('svg');
	expect(svg?.getAttribute('aria-hidden')).toBe('true');
	expect(svg?.getAttribute('focusable')).toBe('false');
	expect(svg?.getAttribute('class')).toBe('nav-icon');
	expect(svg?.dataset['icon']).toBe('plan');
	expect(svg?.querySelector('path')?.getAttribute('d')).toBe('M4 6h16v14H4zM4 10h16M8 3v4M16 3v4');
});
