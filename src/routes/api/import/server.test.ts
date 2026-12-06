import { expect, it } from 'vitest';
import { POST } from './+server';

type Event = Parameters<typeof POST>[0];

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);

function importPhotos(files: Array<[Uint8Array<ArrayBuffer>, string]>) {
	const form = new FormData();
	for (const [data, name] of files) form.append('photos', new File([data], name));
	const event = {
		locals: { app: { config: { maxImageBytes: 4 }, importer: { visionModel: null, textModel: null, maxOutputTokens: 100 } } },
		request: new Request('http://sous.test/api/import', { method: 'POST', body: form })
	};
	return POST(event as unknown as Event);
}

it('names the photo that is too large or not a photo', async () => {
	await expect(
		importPhotos([
			[jpeg, 'a.jpg'],
			[new Uint8Array(5), 'big.jpg']
		])
	).rejects.toMatchObject({ status: 413, message: 'big.jpg is larger than 0.000003814697265625 MB' });
	await expect(importPhotos([[new Uint8Array([1, 2]), 'notes.txt']])).rejects.toMatchObject({
		status: 415,
		message: 'notes.txt is not a JPEG, PNG, WebP or HEIC image'
	});
});

it('passes checked photos on to the importer', async () => {
	await expect(importPhotos([[jpeg, 'a.jpg']])).rejects.toMatchObject({ status: 501 });
});
