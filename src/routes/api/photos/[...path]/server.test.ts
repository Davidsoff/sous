import { expect, it, vi } from 'vitest';
import { PUT } from './+server';

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);

function upload(body: Uint8Array<ArrayBuffer>, headers: Record<string, string> = {}) {
	const saveImage = vi.fn(async () => ({ image: '/images/Pasta.jpg' }));
	const event = {
		locals: {
			app: { config: { maxImageBytes: 4 }, store: { saveImage } },
			user: { id: 'ann', name: 'Ann', email: 'ann@example.test', groups: [] }
		},
		params: { path: 'Pasta' },
		request: new Request('http://sous.test/api/photos/Pasta', { method: 'PUT', body, headers })
	};
	return { saveImage, result: PUT(event as unknown as Parameters<typeof PUT>[0]) };
}

it('saves a photo with the sniffed type', async () => {
	const { saveImage, result } = upload(jpeg);
	const response = await result;
	expect(await response.json()).toEqual({ image: '/images/Pasta.jpg' });
	expect(saveImage).toHaveBeenCalledWith('Pasta', jpeg, 'jpg', expect.objectContaining({ name: 'Ann' }));
});

it('refuses a declared size above the limit before it reads the body', async () => {
	const { saveImage, result } = upload(jpeg, { 'content-length': '5' });
	await expect(result).rejects.toMatchObject({ status: 413, message: 'The photo is larger than 0.000003814697265625 MB' });
	expect(saveImage).not.toHaveBeenCalled();
});

it('refuses bodies that are too large or not photos', async () => {
	await expect(upload(new Uint8Array(5)).result).rejects.toMatchObject({ status: 413 });
	await expect(upload(new Uint8Array([1, 2, 3])).result).rejects.toMatchObject({
		status: 415,
		message: 'The photo is not a JPEG, PNG, WebP or HEIC image'
	});
});
