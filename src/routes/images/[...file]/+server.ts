import { error } from '@sveltejs/kit';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { cleanPath, IMAGE_EXTENSIONS, IMAGE_TYPES, type ImageExtension } from '#lib/server/paths.ts';
import type { RequestHandler } from './$types';

/** Serves recipe photos straight from the repository. */
export const GET: RequestHandler = async ({ locals, params, url }) => {
	const file = cleanPath(params.file);
	const ext = file.slice(file.lastIndexOf('.') + 1).toLowerCase() as ImageExtension;
	if (!IMAGE_EXTENSIONS.includes(ext)) error(404, 'Not a photo');
	let data: Buffer;
	try {
		data = await readFile(join(locals.app.store.root, file));
	} catch {
		error(404, 'Photo not found');
	}
	return new Response(new Uint8Array(data), {
		headers: {
			'content-type': IMAGE_TYPES[ext],
			'cache-control': url.searchParams.has('v') ? 'private, max-age=31536000, immutable' : 'private, no-cache',
			'x-content-type-options': 'nosniff'
		}
	});
};
