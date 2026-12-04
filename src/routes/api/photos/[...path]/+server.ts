import { error, json } from '@sveltejs/kit';
import { authorOf } from '#lib/server/auth.ts';
import { downloadImage } from '#lib/server/import/index.ts';
import { sniffImage } from '#lib/server/images.ts';
import { readJson, text } from '#lib/server/input.ts';
import type { RequestHandler } from './$types';

/** Replaces a recipe's photo with the image in the request body. */
export const PUT: RequestHandler = async ({ locals, params, request }) => {
	const { config, store } = locals.app;
	const declared = Number(request.headers.get('content-length') ?? 0);
	if (declared > config.maxImageBytes) error(413, `Photos can be at most ${config.maxImageBytes / 1024 / 1024} MB`);
	const bytes = new Uint8Array(await request.arrayBuffer());
	if (bytes.length > config.maxImageBytes) error(413, `Photos can be at most ${config.maxImageBytes / 1024 / 1024} MB`);
	const ext = sniffImage(bytes);
	if (!ext) error(415, 'Upload a JPEG, PNG, WebP or HEIC photo');
	return json(await store.saveImage(params.path, bytes, ext, authorOf(locals.user)));
};

/** Downloads a photo from the web for a recipe, used after importing a recipe page. */
export const POST: RequestHandler = async ({ locals, params, request }) => {
	const { config, store, importer } = locals.app;
	const url = text(await readJson(request), 'url', { max: 4000 });
	const { data, ext } = await downloadImage(url, importer, config.maxImageBytes);
	return json(await store.saveImage(params.path, data, ext, authorOf(locals.user)));
};
