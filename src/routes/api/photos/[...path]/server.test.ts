import { expect, it, vi } from 'vitest';
import { call, jsonOf, refusal, user } from '../../../test-route';
import { POST, PUT } from './+server';

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function event(body: Uint8Array<ArrayBuffer> | string, headers: Record<string, string> = {}) {
	const saveImage = vi.fn(async () => ({ image: '/images/Pasta.jpg' }));
	const fetchPage = vi.fn(async (url: string) => ({ url, contentType: 'image/png', body: Buffer.from(png) }));
	return {
		saveImage,
		fetchPage,
		locals: { app: { config: { maxImageBytes: 8 }, store: { saveImage }, importer: { fetchPage } }, user },
		params: { path: 'Pasta' },
		request: new Request('http://sous.test/api/photos/Pasta', { method: 'PUT', body, headers })
	};
}

it('saves an uploaded photo and a downloaded photo with the sniffed type', async () => {
	const upload = event(jpeg);
	expect(await jsonOf(PUT, upload)).toEqual({ image: '/images/Pasta.jpg' });
	expect(upload.saveImage).toHaveBeenCalledWith('Pasta', jpeg, 'jpg', expect.objectContaining({ name: 'Alice' }));

	const download = event(JSON.stringify({ url: 'https://x/pasta.png' }));
	expect(await jsonOf(POST, download)).toEqual({ image: '/images/Pasta.jpg' });
	expect(download.fetchPage).toHaveBeenCalledWith('https://x/pasta.png', expect.any(String), 8);
	expect(download.saveImage).toHaveBeenCalledWith('Pasta', png, 'png', expect.objectContaining({ name: 'Alice' }));
});

const longAddress = JSON.stringify({ url: `https://x/${'a'.repeat(4000)}` });

it.each([
	[
		'a declared size above the limit before it reads the body',
		PUT,
		event(jpeg, { 'content-length': '9' }),
		413,
		'The photo is larger than 0.00000762939453125 MB'
	],
	['an address of more than 4000 characters', POST, event(longAddress), 400, '"url" is longer than 4000 characters']
])('refuses %s', async (_, handler, request, status, message) => {
	expect(await refusal(call(handler, request))).toEqual([status, message]);
	expect(request.saveImage).not.toHaveBeenCalled();
});
