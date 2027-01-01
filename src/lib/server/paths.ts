import nodePath from 'node:path';

export class PathError extends Error {
	constructor(message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = 'PathError';
	}
}

// The characters that Windows forbids, and the ASCII control characters (U+0000 to U+001F and U+007F).
const FORBIDDEN = /["*:<>?\\\|[\p{Cc}&&\p{ASCII}]]/v;

// Refuses anything that could leave the collection or touch Git's own files.
export function cleanPath(input: string): string {
	const names = input.trim().split('/');
	const first = names.findIndex((name) => name !== '');
	if (first === -1) throw new PathError('Path is empty');
	const last = names.findLastIndex((name) => name !== '');
	const parts = names.slice(first, last + 1).map((part) => part.trim());
	for (const part of parts) {
		if (!part) throw new PathError('Path has an empty folder name');
		if (part === '.' || part === '..') throw new PathError('Path may not contain . or ..');
		if (part.startsWith('.')) throw new PathError('Hidden files and folders are not allowed');
		if (FORBIDDEN.test(part)) throw new PathError(`"${part}" contains characters that are not allowed`);
		if (part.length > 200) throw new PathError('Name is too long');
	}
	return nodePath.posix.join(...parts);
}

export function recipePath(input: string): string {
	return cleanPath(input.replace(/\.cook$/iv, ''));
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

export const SHOPPING_LIST = '.shopping-list';
export const SHOPPING_CHECKED = '.shopping-checked';
export const SHOPPING_IN_BASKET = '.shopping-in-basket';
export const AISLE_FILE = 'config/aisle.conf';
export const PANTRY_FILE = 'config/pantry.conf';
export const HOUSEHOLD_SETTINGS_FILE = 'config/sous.toml';
export const PRODUCT_MATCHES_FILE = 'config/product-matches.toml';

// The data files other than the week menus. Add each new data file here.
const DATA_FILES = new Set([
	SHOPPING_LIST,
	SHOPPING_CHECKED,
	SHOPPING_IN_BASKET,
	AISLE_FILE,
	PANTRY_FILE,
	HOUSEHOLD_SETTINGS_FILE,
	PRODUCT_MATCHES_FILE
]);

// The data files that Sous appends to. Git keeps the lines from both sides of a merge.
export const LOG_FILES = [SHOPPING_CHECKED, SHOPPING_IN_BASKET];

export function isWeekMenuFile(path: string): boolean {
	return path.endsWith('.menu');
}

// Sous writes the week menus directly in the plans folder.
export function isDataFile(path: string, plansDirectory: string): boolean {
	return DATA_FILES.has(path) || (isWeekMenuFile(path) && folderOf(path) === cleanPath(plansDirectory));
}

export const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'heic'] as const;

// The recipe file of a recipe file or of a possible photo. Sous does not read hidden files, so these give null.
export function recipeFileOf(path: string): string | null {
	const isHidden = path.split('/').some((name) => name.startsWith('.'));
	const extension = nodePath.posix.extname(path);
	const isKnown = extension === '.cook' || IMAGE_EXTENSIONS.some((each) => `.${each}` === extension.toLowerCase());
	return isHidden || !isKnown ? null : `${path.slice(0, -extension.length)}.cook`;
}

export { fileNameFor } from '../cooklang/file-name';

export type ImageExtension = (typeof IMAGE_EXTENSIONS)[number];

export const IMAGE_TYPES: Record<ImageExtension, string> = {
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	png: 'image/png',
	webp: 'image/webp',
	heic: 'image/heic'
};
