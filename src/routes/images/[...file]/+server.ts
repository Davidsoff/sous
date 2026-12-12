import { error } from '@sveltejs/kit';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { cleanPath, IMAGE_EXTENSIONS, IMAGE_TYPES, type ImageExtension } from '#lib/server/paths.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, params, url }) => {
	const file = cleanPath(params.file);
	const extension = file.slice(file.lastIndexOf('.') + 1).toLowerCase() as ImageExtension;
	if (!IMAGE_EXTENSIONS.includes(extension)) error(404, 'Not a photo');
	let data: Buffer;
	try {
		data = await readFile(path.join(locals.app.store.root, file));
	} catch {
		error(404, 'Photo not found');
	}
	return new Response(new Uint8Array(data), {
		headers: {
			'content-type': IMAGE_TYPES[extension],
			'cache-control': url.searchParams.has('v') ? 'private, max-age=31536000, immutable' : 'private, no-cache',
			'x-content-type-options': 'nosniff'
		}
	});
};
