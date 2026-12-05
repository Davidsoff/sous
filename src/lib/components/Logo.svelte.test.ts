import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import Logo from './Logo.svelte';

describe('Logo', () => {
	it('shows the wordmark as text and hides the mark from assistive tech', () => {
		const { container } = render(Logo);
		expect(screen.getByText('Sous').tagName).toBe('SPAN');
		const mark = container.querySelector('svg');
		expect(mark?.getAttribute('aria-hidden')).toBe('true');
		expect(mark?.getAttribute('focusable')).toBe('false');
		expect(container.querySelector('.logo')?.getAttribute('style')).toBeNull();
	});

	it('can leave out the wordmark and take a size', () => {
		const { container } = render(Logo, { wordmark: false, size: '3rem' });
		expect(screen.queryByText('Sous')).toBeNull();
		expect(container.querySelector('svg')).toBeTruthy();
		expect(container.querySelector<HTMLElement>('.logo')?.style.getPropertyValue('--logo-size')).toBe('3rem');
	});
});
