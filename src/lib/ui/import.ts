import { ApiError } from './api';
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

export function isWebAddress(value: string): boolean {
	let url: URL;
	try {
		url = new URL(value.trim());
	} catch {
		return false;
	}
	// The URL parser rejects http and https addresses that have no host.
	return url.protocol === 'http:' || url.protocol === 'https:';
}

const URL_IN_TEXT = /https?:\/\/[^\s<>"']+/i;

// Share targets put the address in `url`, but some apps send it inside `text` instead.
export function sharedUrl(params: URLSearchParams): string | null {
	for (const key of ['url', 'text', 'title']) {
		if (!params.has(key)) continue;
		const value = params.get(key)!.trim();
		if (isWebAddress(value)) return value;
		const found = URL_IN_TEXT.exec(value)?.[0];
		if (found && isWebAddress(found)) return found;
	}
	return null;
}

export function bookmarklet(origin: string): string {
	return `javascript:location.href=${JSON.stringify(`${origin}/import?url=`)}+encodeURIComponent(location.href)`;
}

export function photoName(file: Blob, index: number): string {
	const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : file.type === 'image/heic' ? 'heic' : 'jpg';
	return `photo-${index + 1}.${ext}`;
}

export function photoForm(photos: Blob[], note: string): FormData {
	const form = new FormData();
	photos.forEach((photo, index) => form.append('photos', photo, photo instanceof File && photo.name ? photo.name : photoName(photo, index)));
	const trimmed = note.trim();
	if (trimmed) form.append('note', trimmed.slice(0, MAX_NOTE_LENGTH));
	return form;
}

export function storeDraft(storage: Pick<Storage, 'setItem'> | undefined, draft: Draft): boolean {
	// Without storage, the call throws and the catch returns false.
	try {
		storage!.setItem(DRAFT_KEY, JSON.stringify(draft));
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
	if (count === 0) return 'No photos chosen';
	return `${count} of ${MAX_IMPORT_PHOTOS} photos`;
}

export function withSignal(signal: AbortSignal): typeof fetch {
	return (input, init) => fetch(input, { ...init, signal });
}
