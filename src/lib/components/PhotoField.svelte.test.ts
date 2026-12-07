import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import PhotoField from './PhotoField.svelte';

function setup(overrides: Partial<{ image: string | null; maxImageBytes: number; remotePhoto: string | null; error: string }> = {}) {
	const props = $state({
		image: null as string | null,
		maxImageBytes: 2 * 1024 * 1024,
		photos: [] as File[],
		remotePhoto: null as string | null,
		error: undefined as string | undefined,
		...overrides
	});
	const view = render(PhotoField, props);
	const input = view.container.querySelector<HTMLInputElement>('input[type="file"]')!;
	return { ...view, props, input };
}

const trigger = () => screen.getByRole('button', { name: /^Photo/v });

describe('PhotoField', () => {
	it('shows the current photo and offers to replace it', () => {
		const { container } = setup({ image: '/images/Pasta.jpg' });
		expect(container.querySelector('img')?.getAttribute('src')).toBe('/images/Pasta.jpg');
		expect(trigger().textContent).toContain('Replace photo');
		expect(container.textContent).toContain('JPEG, PNG, WebP or HEIC up to 2.1 MB. Large photos are scaled to 2000 px.');
		expect(screen.queryByText('The photo from the imported page is saved with the recipe.')).toBeNull();
	});

	it('asks for a photo when the recipe has none', () => {
		setup();
		expect(trigger().textContent).toContain('Choose a photo');
	});

	it('previews a chosen photo in place of the current one and can remove it', async () => {
		const user = userEvent.setup({ pointerEventsCheck: 0 });
		const { container, props, input } = setup({ image: '/images/Pasta.jpg', remotePhoto: 'https://example.com/pasta.jpg' });
		expect(screen.getByText('The photo from the imported page is saved with the recipe.')).toBeTruthy();
		const file = new File(['pixels'], 'pasta.png', { type: 'image/png' });
		await user.upload(input, file);
		expect(props.photos).toEqual([file]);
		expect(screen.getByRole('list', { name: 'New photo' }).textContent).toContain('pasta.png');
		expect(container.querySelector('img.chosen')?.getAttribute('src')).toMatch(/^blob:/v);
		expect(container.querySelector('img[src="/images/Pasta.jpg"]')).toBeNull();
		expect(screen.queryByText('The photo from the imported page is saved with the recipe.')).toBeNull();
		expect(trigger().textContent).toContain('Replace photo');
		await user.click(screen.getByRole('button', { name: /^Remove/v }));
		expect(props.photos).toEqual([]);
		expect(container.querySelector('img')?.getAttribute('src')).toBe('/images/Pasta.jpg');
	});

	it('refuses a photo that is too large or not an image, and clears the error on a good choice', async () => {
		const user = userEvent.setup({ pointerEventsCheck: 0, applyAccept: false });
		const { props, input } = setup({ maxImageBytes: 4 });
		await user.upload(input, new File(['too many bytes'], 'big.jpg', { type: 'image/jpeg' }));
		expect(await screen.findByText('That photo is larger than 0.0 MB. Pick a smaller one.')).toBeTruthy();
		expect(props.error).toBe('That photo is larger than 0.0 MB. Pick a smaller one.');
		await user.upload(input, new File(['x'], 'notes.txt', { type: 'text/plain' }));
		expect(await screen.findByText('Pick a JPEG, PNG, WebP or HEIC photo.')).toBeTruthy();
		expect(props.photos).toEqual([]);
		await user.upload(input, new File(['x'], 'ok.png', { type: 'image/png' }));
		expect(props.error).toBeUndefined();
		expect(screen.queryByText('Pick a JPEG, PNG, WebP or HEIC photo.')).toBeNull();
	});

	it('shows an error that it is given', () => {
		setup({ error: 'Pick a smaller photo.' });
		expect(screen.getByText('Pick a smaller photo.')).toBeTruthy();
		expect(screen.getByText('Pick a smaller photo.').closest('[data-invalid]')).toBeTruthy();
	});

	it('can skip the imported photo', async () => {
		const user = userEvent.setup();
		const { props } = setup({ remotePhoto: 'https://example.com/tea.jpg' });
		await user.click(screen.getByRole('button', { name: 'Skip the imported photo' }));
		expect(props.remotePhoto).toBeNull();
		expect(screen.queryByText('The photo from the imported page is saved with the recipe.')).toBeNull();
	});
});
