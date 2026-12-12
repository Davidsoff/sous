import { fileNameFor } from '../cooklang/file-name';
import { api, errorMessage, recipeUrl } from './api';
import { resizeImage } from './resize';

export const DRAFT_KEY = 'sous:import-draft';
export const PREVIEW_DELAY = 300;
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', '.heic', '.heif'];

export interface ImportDraft {
	text: string;
	title: string | null;
	imageUrl: string | null;
	warnings: string[];
}

export function readDraft(storage: Pick<Storage, 'getItem'> | undefined): ImportDraft | null {
	const raw = storage?.getItem(DRAFT_KEY);
	if (!raw) return null;
	let data: unknown;
	try {
		data = JSON.parse(raw);
	} catch {
		// A broken draft reads as no draft.
		return null;
	}
	if (!data) return null;
	const { text, title, imageUrl, warnings } = data as Record<string, unknown>;
	if (typeof text !== 'string') return null;
	return {
		text,
		title: typeof title === 'string' && title.trim() ? title.trim() : null,
		imageUrl: typeof imageUrl === 'string' && imageUrl ? imageUrl : null,
		warnings: Array.isArray(warnings) ? warnings.filter((warning): warning is string => typeof warning === 'string') : []
	};
}

export function draftText(draft: ImportDraft): string {
	return draft.title && !frontMatterTitle(draft.text) ? setFrontMatterTitle(draft.text, draft.title) : draft.text;
}

const FRONT_MATTER = /^---\r?\n[\s\S]*?^---[\t ]*$/mv;
const TITLE_LINE = /^title:.*$/mv;
const TITLE_VALUE = /(?<=^title:).*$/mv;

function frontMatter(text: string): { all: string; body: string } | null {
	const match = FRONT_MATTER.exec(text);
	if (match?.index !== 0) return null;
	const [all] = match;
	return { all, body: all.slice(all.indexOf('\n') + 1, all.lastIndexOf('---')) };
}

function trimEnds(value: string, chars: string): string {
	let start = 0;
	let end = value.length;
	while (start < end && chars.includes(value.charAt(start))) start++;
	while (end > start && chars.includes(value.charAt(end - 1))) end--;
	return value.slice(start, end);
}

function unquote(value: string): string {
	if (value.startsWith('"') && value.endsWith('"') && value.length > 1) {
		try {
			return String(JSON.parse(value));
		} catch {
			return value.slice(1, -1);
		}
	}
	return value.startsWith("'") && value.endsWith("'") && value.length > 1 ? value.slice(1, -1).replaceAll("''", "'") : value;
}

export function frontMatterTitle(text: string): string | null {
	const block = frontMatter(text);
	const value = block && TITLE_VALUE.exec(block.body)?.[0];
	const title = value === null || value === undefined ? '' : unquote(trimEnds(value, '\t ')).trim();
	return title || null;
}

function yamlString(value: string): string {
	const isPlain = !value.startsWith('&') && !/^[\s!"#%'*,\->?@\[\]`\{\|\}]|[#:]\s|:$|\s$/v.test(value);
	return isPlain ? value : JSON.stringify(value);
}

export function setFrontMatterTitle(text: string, title: string): string {
	const line = `title: ${yamlString(title.trim())}`.trimEnd();
	const block = frontMatter(text);
	if (!block) return `---\n${line}\n---\n\n${text}`;
	const body = TITLE_LINE.test(block.body) ? block.body.replace(TITLE_LINE, () => line) : `${line}\n${block.body}`;
	return `---\n${body}${text.slice(block.all.length - 3)}`;
}

export function splitPath(path: string): { folder: string; name: string } {
	const index = path.lastIndexOf('/');
	return index === -1 ? { folder: '', name: path } : { folder: path.slice(0, index), name: path.slice(index + 1) };
}

export function cleanFolder(folder: string): string {
	return trimEnds(folder.trim(), '/').trim();
}

export function joinPath(folder: string, name: string): string {
	const clean = cleanFolder(folder);
	return clean ? `${clean}/${name.trim()}` : name.trim();
}

export interface SaveInput {
	path: string | null;
	text: string;
	title: string;
	folder: string;
	name: string;
	message: string;
}

export interface SaveRequest {
	url: string;
	method: 'POST' | 'PUT';
	json: Record<string, string>;
}

export function saveRequest(input: SaveInput): SaveRequest {
	const json: { text: string; title?: string; folder?: string; message?: string; path?: string } = { text: input.text };
	const message = input.message.trim();
	if (input.path === null) {
		const title = input.title.trim();
		const folder = cleanFolder(input.folder);
		if (title) json.title = title;
		if (folder) json.folder = folder;
		if (message) json.message = message;
		return { url: '/api/recipes', method: 'POST', json };
	}
	const target = joinPath(input.folder, input.name);
	if (target !== input.path) json.path = target;
	if (message) json.message = message;
	return { url: recipeUrl(input.path, '/api/recipes'), method: 'PUT', json };
}

// New recipes whose name is taken get a free numbered name on the server, like "Soup 2".
export function renamedNotice(savedPath: string, title: string): string | null {
	const wanted = fileNameFor(title);
	const { name } = splitPath(savedPath);
	return name.startsWith(wanted) && /^ \d+$/v.test(name.slice(wanted.length))
		? `A recipe called “${wanted}” already exists, so this one is saved as “${name}”.`
		: null;
}

export type ErrorField = 'title' | 'name' | 'folder' | 'text' | 'form';

export function errorField(status: number, context: { isNew: boolean; renaming: boolean; hasFolder: boolean }): ErrorField {
	if (status === 409) return context.isNew ? 'title' : 'name';
	if (status !== 400) return 'form';
	if (context.renaming) return 'name';
	return context.isNew && context.hasFolder ? 'folder' : 'text';
}

export function isSaveShortcut(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>): boolean {
	return (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 's';
}

export function photoUrl(path: string): string {
	return recipeUrl(path, '/api/photos');
}

export function megabytes(bytes: number): string {
	const value = bytes / 1024 / 1024;
	return `${Number.isSafeInteger(value) ? String(value) : value.toFixed(1)} MB`;
}

export function rejectionMessage(reasons: readonly string[], maxBytes: number): string {
	if (reasons.includes('file-too-large')) return `That photo is larger than ${megabytes(maxBytes)}. Pick a smaller one.`;
	if (reasons.includes('file-type')) return 'Pick a JPEG, PNG, WebP or HEIC photo.';
	return 'That file can’t be used as a photo.';
}

async function uploadPhoto(path: string, file: File | undefined, url: string | null): Promise<void> {
	if (file) {
		const body = await resizeImage(file);
		await api(photoUrl(path), { method: 'PUT', body, headers: { 'content-type': body.type || 'application/octet-stream' } });
	} else if (url) {
		await api(photoUrl(path), { json: { url } });
	}
}

export async function savePhoto(path: string, file: File | undefined, url: string | null): Promise<string | null> {
	try {
		await uploadPhoto(path, file, url);
	} catch (error) {
		return errorMessage(error);
	}
	return null;
}
