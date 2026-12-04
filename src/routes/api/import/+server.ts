import { error, json } from '@sveltejs/kit';
import { importPhotos, importText, importUrl } from '#lib/server/import/index.ts';
import { sniffImage } from '#lib/server/images.ts';
import { flag, optionalText, readJson, text } from '#lib/server/input.ts';
import { IMAGE_TYPES } from '#lib/server/paths.ts';
import type { RequestHandler } from './$types';

const MAX_PHOTOS = 8;

/**
 * Makes a Cooklang draft from a web address or pasted text (JSON), or from photos (multipart form data).
 * Nothing is saved: the draft opens in the editor first.
 */
export const POST: RequestHandler = async ({ locals, request }) => {
	const { importer, config } = locals.app;
	if ((request.headers.get('content-type') ?? '').startsWith('multipart/form-data')) {
		const form = await request.formData();
		const files = form.getAll('photos').filter((f): f is File => typeof f !== 'string');
		if (files.length > MAX_PHOTOS) error(400, `Add at most ${MAX_PHOTOS} photos`);
		const photos = [];
		for (const file of files) {
			if (file.size > config.maxImageBytes) error(413, `${file.name} is larger than ${config.maxImageBytes / 1024 / 1024} MB`);
			const data = new Uint8Array(await file.arrayBuffer());
			const ext = sniffImage(data);
			if (!ext) error(415, `${file.name} is not a JPEG, PNG, WebP or HEIC photo`);
			photos.push({ data, mediaType: IMAGE_TYPES[ext] });
		}
		const note = form.get('note');
		return json(await importPhotos(photos, typeof note === 'string' && note.trim() ? note.trim().slice(0, 2000) : null, importer));
	}
	const body = await readJson(request);
	const url = optionalText(body, 'url', { max: 4000 });
	if (url) return json(await importUrl(url, importer, flag(body, 'ai')));
	return json(await importText(text(body, 'text', { max: 200_000 }), importer));
};
