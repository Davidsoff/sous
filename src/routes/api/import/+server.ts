import { error, json } from '@sveltejs/kit';
import { importPhotos, importText, importUrl } from '#lib/server/import/index.ts';
import { checkImage, checkImageSize } from '#lib/server/images.ts';
import { flag, optionalText, readJson, text } from '#lib/server/input.ts';
import { IMAGE_TYPES } from '#lib/server/paths.ts';
import type { RequestHandler } from './$types';

const MAX_PHOTOS = 8;

// Nothing is saved: the draft opens in the editor first.
export const POST: RequestHandler = async ({ locals, request }) => {
	const { importer, config } = locals.app;
	if ((request.headers.get('content-type') ?? '').startsWith('multipart/form-data')) {
		const form = await request.formData();
		const files = form.getAll('photos').filter((f): f is File => typeof f !== 'string');
		if (files.length > MAX_PHOTOS) error(400, `Add at most ${MAX_PHOTOS} photos`);
		const photos = [];
		for (const file of files) {
			checkImageSize(file.size, config.maxImageBytes, file.name);
			const data = new Uint8Array(await file.arrayBuffer());
			photos.push({ data, mediaType: IMAGE_TYPES[checkImage(data, config.maxImageBytes, file.name)] });
		}
		const note = form.get('note');
		return json(await importPhotos(photos, typeof note === 'string' && note.trim() ? note.trim().slice(0, 2000) : null, importer));
	}
	const body = await readJson(request);
	const url = optionalText(body, 'url', { max: 4000 });
	if (url) return json(await importUrl(url, importer, flag(body, 'ai')));
	return json(await importText(text(body, 'text', { max: 200_000 }), importer));
};
