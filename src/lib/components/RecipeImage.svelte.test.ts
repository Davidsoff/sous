import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import RecipeImage from './RecipeImage.svelte';

describe('RecipeImage', () => {
	it('loads eagerly in another shape, shows a placeholder without a photo or when it fails, and tries a new one', async () => {
		const eager = render(RecipeImage, { src: '/a.jpg', alt: '', loading: 'eager', aspect: '16 / 9' });
		expect(eager.container.querySelector('img')?.getAttribute('loading')).toBe('eager');
		expect((eager.container.firstElementChild as HTMLElement).style.getPropertyValue('--sous-image-aspect')).toBe('16 / 9');
		eager.unmount();

		const none = render(RecipeImage, { src: null, alt: 'Soup' });
		expect(screen.queryByRole('img')).toBeNull();
		expect(none.container.querySelector('[data-placeholder]')?.getAttribute('aria-hidden')).toBe('true');
		none.unmount();

		const { container, rerender } = render(RecipeImage, { src: '/broken.jpg', alt: 'Stew' });
		await fireEvent.error(screen.getByRole('img', { name: 'Stew' }));
		expect(screen.queryByRole('img')).toBeNull();
		expect(container.querySelector('[data-placeholder]')).not.toBeNull();
		await rerender({ src: '/fixed.jpg' });
		expect(screen.getByRole('img', { name: 'Stew' }).getAttribute('src')).toBe('/fixed.jpg');
	});
});
