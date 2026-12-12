import { json } from '@sveltejs/kit';
import { authorOf } from '#lib/server/auth.ts';
import { downloadImage } from '#lib/server/import/index.ts';
import { checkImage, checkImageSize } from '#lib/server/images.ts';
import { readJson, text } from '#lib/server/input.ts';
import type { RequestHandler } from './$types';

export const PUT: RequestHandler = async ({ locals, params, request }) => {
	const { config, store } = locals.app;
	const declared = Number(request.headers.get('content-length') ?? 0);
	checkImageSize(declared, config.maxImageBytes);
	const bytes = new Uint8Array(await request.arrayBuffer());
	const extension = checkImage(bytes, config.maxImageBytes);
	return json(await store.saveImage(params.path, bytes, extension, authorOf(locals.user)));
};

export const POST: RequestHandler = async ({ locals, params, request }) => {
	const { config, store, importer } = locals.app;
	const url = text(await readJson(request), 'url', { max: 4000 });
	const { data, ext } = await downloadImage(url, importer, config.maxImageBytes);
	return json(await store.saveImage(params.path, data, ext, authorOf(locals.user)));
};
