import { render, screen } from '@testing-library/svelte';
import { expect, test } from 'vitest';
import Logo from './Logo.svelte';

test('can leave out the wordmark and take a size', () => {
	const { container } = render(Logo, { wordmark: false, size: '3rem' });
	expect(screen.queryByText('Sous')).toBeNull();
	expect(container.querySelector('svg')).toBeTruthy();
	expect(container.querySelector<HTMLElement>('.logo')?.style.getPropertyValue('--logo-size')).toBe('3rem');
});
