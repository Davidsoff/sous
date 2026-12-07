import { ApiError } from './api';
import { isWebUrl } from '../cooklang/url';
import { DRAFT_KEY } from './recipe-editor';

export const MAX_IMPORT_PHOTOS = 8;
export const MAX_NOTE_LENGTH = 2000;

export type ImportSource = 'web' | 'text' | 'photos';

export interface Draft {
	text: string;
	title: string | null;
	imageUrl: string | null;
	warnings: string[];
	method: 'structured' | 'ai';
}

// trim() also strips a no-break space, which new URL() keeps.
export function isWebAddress(value: string): boolean {
	return isWebUrl(value.trim());
}

const URL_IN_TEXT = /https?:\/\/[^\s"'<>]+/iv;

// Share targets put the address in `url`, but some apps send it inside `text` instead.
export function sharedUrl(params: URLSearchParams): string | null {
	for (const key of ['url', 'text', 'title']) {
		const raw = params.get(key);
		if (raw === null) continue;
		const value = raw.trim();
		if (isWebAddress(value)) return value;
		const found = URL_IN_TEXT.exec(value)?.[0];
		if (found && isWebAddress(found)) return found;
	}
	return null;
}

export function bookmarklet(origin: string): string {
	const target = JSON.stringify(`${origin}/import?url=`);
	// eslint-disable-next-line sonarjs/code-eval -- a bookmarklet is a javascript: URL that the user saves on purpose
	return `javascript:location.href=${target}+encodeURIComponent(location.href)`;
}

const PHOTO_EXTENSIONS = new Map([
	['image/png', 'png'],
	['image/webp', 'webp'],
	['image/heic', 'heic']
]);

export function photoName(file: Blob, index: number): string {
	const extension = PHOTO_EXTENSIONS.get(file.type) ?? 'jpg';
	return `photo-${String(index + 1)}.${extension}`;
}

export function photoForm(photos: Blob[], note: string): FormData {
	const form = new FormData();
	for (const [index, photo] of photos.entries())
		form.append('photos', photo, photo instanceof File && photo.name ? photo.name : photoName(photo, index));
	const trimmed = note.trim();
	if (trimmed) form.append('note', trimmed.slice(0, MAX_NOTE_LENGTH));
	return form;
}

export function didStoreDraft(storage: Pick<Storage, 'setItem'> | undefined, draft: Draft): boolean {
	if (!storage) return false;
	try {
		storage.setItem(DRAFT_KEY, JSON.stringify(draft));
		return true;
	} catch {
		return false;
	}
}

export function isAbort(error: unknown): boolean {
	return error instanceof Error && error.name === 'AbortError';
}

export function importErrorTitle(error: unknown): string {
	const status = error instanceof ApiError ? error.status : 0;
	if (status === 422) return 'That doesn’t look like a recipe';
	if (status === 501) return 'AI import isn’t set up';
	if (status === 502 || status === 504) return 'The site or the AI model didn’t answer properly';
	if (status === 413) return 'That’s too large to import';
	if (status === 0) return 'Couldn’t reach Sous';
	return 'Couldn’t import that';
}

export function photoCountText(count: number): string {
	return count === 0 ? 'No photos chosen' : `${String(count)} of ${String(MAX_IMPORT_PHOTOS)} photos`;
}

export function withSignal(signal: AbortSignal): typeof fetch {
	return (input, init) => fetch(input, { ...init, signal });
}

export { didStoreDraft as storeDraft };
