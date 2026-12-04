import { posix } from 'node:path';

export class PathError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'PathError';
	}
}

const FORBIDDEN = /[\\:*?"<>|\u0000-\u001f\u007f]/;

/**
 * Cleans a path that came from a URL or a request body and refuses anything that could
 * leave the collection or touch git's own files.
 */
export function cleanPath(input: string): string {
	const trimmed = input.trim().replace(/^\/+/, '').replace(/\/+$/, '');
	if (!trimmed) throw new PathError('Path is empty');
	const parts = trimmed.split('/').map((part) => part.trim());
	for (const part of parts) {
		if (!part) throw new PathError('Path has an empty folder name');
		if (part === '.' || part === '..') throw new PathError('Path may not contain . or ..');
		if (part.startsWith('.')) throw new PathError('Hidden files and folders are not allowed');
		if (FORBIDDEN.test(part)) throw new PathError(`"${part}" contains characters that are not allowed`);
		if (part.length > 200) throw new PathError('Name is too long');
	}
	return posix.join(...parts);
}

/** A recipe's path without `.cook`, like `Mains/Pasta Carbonara`. */
export function recipePath(input: string): string {
	return cleanPath(input.replace(/\.cook$/i, ''));
}

export function recipeFile(path: string): string {
	return `${recipePath(path)}.cook`;
}

export function folderOf(path: string): string {
	const index = path.lastIndexOf('/');
	return index === -1 ? '' : path.slice(0, index);
}

export function baseName(path: string): string {
	return path.slice(path.lastIndexOf('/') + 1);
}

/** Turns a title into a file name a person would recognise. */
export function fileNameFor(title: string): string {
	const name = title
		.normalize('NFC')
		.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]+/g, ' ')
		.replace(/^\.+/, '')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, 120)
		.trim();
	return name || 'Untitled recipe';
}

export const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'heic'] as const;
export type ImageExtension = (typeof IMAGE_EXTENSIONS)[number];

export const IMAGE_TYPES: Record<ImageExtension, string> = {
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	png: 'image/png',
	webp: 'image/webp',
	heic: 'image/heic'
};

export function extensionForType(type: string): ImageExtension | null {
	switch (type.toLowerCase()) {
		case 'image/jpeg':
		case 'image/jpg':
			return 'jpg';
		case 'image/png':
			return 'png';
		case 'image/webp':
			return 'webp';
		case 'image/heic':
			return 'heic';
		default:
			return null;
	}
}
