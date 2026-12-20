import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test } from 'vitest';
import RecipeImage from './RecipeImage.svelte';

const agent = createAgent();

test('an agent reads a recipe photo by its alt text, with no control to use', () => {
	const { container } = render(RecipeImage, { src: '/images/Pasta.jpg?v=1', alt: 'Pasta' });

	expect(agent.snapshot().filter((entry) => !entry.offPage)).toEqual([]);
	const img = screen.getByRole('img', { name: 'Pasta' });
	expect(img.getAttribute('src')).toBe('/images/Pasta.jpg?v=1');
	expect(img.getAttribute('loading')).toBe('lazy');
	expect(container.querySelector('[data-placeholder]')).toBeNull();
	expect((container.firstElementChild as HTMLElement).style.getPropertyValue('--sous-image-aspect')).toBe('4 / 3');
});
