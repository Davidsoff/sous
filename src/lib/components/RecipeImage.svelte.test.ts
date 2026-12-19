import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import RecipeImage from './RecipeImage.svelte';

describe('RecipeImage', () => {
	it('shows the photo lazily, loads eagerly in another shape when asked, and shows a decorative placeholder without a photo', () => {
		const first = render(RecipeImage, { src: '/images/Pasta.jpg?v=1', alt: 'Pasta' });
		const img = screen.getByRole('img', { name: 'Pasta' });
		expect(img.getAttribute('src')).toBe('/images/Pasta.jpg?v=1');
		expect(img.getAttribute('loading')).toBe('lazy');
		expect(first.container.querySelector('[data-placeholder]')).toBeNull();
		expect((first.container.firstElementChild as HTMLElement).style.getPropertyValue('--sous-image-aspect')).toBe('4 / 3');
		first.unmount();

		const eager = render(RecipeImage, { src: '/a.jpg', alt: '', loading: 'eager', aspect: '16 / 9' });
		expect(eager.container.querySelector('img')?.getAttribute('loading')).toBe('eager');
		expect((eager.container.firstElementChild as HTMLElement).style.getPropertyValue('--sous-image-aspect')).toBe('16 / 9');
		eager.unmount();

		const none = render(RecipeImage, { src: null, alt: 'Soup' });
		expect(screen.queryByRole('img')).toBeNull();
		expect(none.container.querySelector('[data-placeholder]')?.getAttribute('aria-hidden')).toBe('true');
	});

	it('falls back to the placeholder when the photo fails, and tries a new one', async () => {
		const { container, rerender } = render(RecipeImage, { src: '/broken.jpg', alt: 'Stew' });
		await fireEvent.error(screen.getByRole('img', { name: 'Stew' }));
		expect(screen.queryByRole('img')).toBeNull();
		expect(container.querySelector('[data-placeholder]')).not.toBeNull();
		await rerender({ src: '/fixed.jpg' });
		expect(screen.getByRole('img', { name: 'Stew' }).getAttribute('src')).toBe('/fixed.jpg');
	});
});
