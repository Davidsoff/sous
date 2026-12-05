import type { LibraryFilter, SortOrder } from './search';

export const SORT_OPTIONS: Array<{ value: SortOrder; label: string }> = [
	{ value: 'title', label: 'Title' },
	{ value: 'time', label: 'Total time' },
	{ value: 'folder', label: 'Folder' }
];

export function parseSort(value: string | null | undefined): SortOrder {
	return SORT_OPTIONS.find((option) => option.value === value)?.value ?? 'title';
}

export function parseLibraryParams(params: Pick<URLSearchParams, 'get'>): LibraryFilter {
	return {
		query: params.get('q') ?? '',
		folder: params.get('folder') || null,
		tag: params.get('tag') || null,
		sort: parseSort(params.get('sort'))
	};
}

export function libraryHref(filter: LibraryFilter): string {
	const params = new URLSearchParams();
	const query = filter.query.trim();
	if (query) params.set('q', query);
	if (filter.folder) params.set('folder', filter.folder);
	if (filter.tag) params.set('tag', filter.tag);
	if (filter.sort !== 'title') params.set('sort', filter.sort);
	const search = params.toString();
	return search ? `/?${search}` : '/';
}

export function isFiltered(filter: LibraryFilter): boolean {
	return filter.query.trim() !== '' || filter.folder !== null || filter.tag !== null;
}

export function folderLabel(path: string): string {
	return path.split('/').join(' / ');
}

export interface FolderOption {
	value: string;
	label: string;
	parent: string | null;
	name: string;
}

// A folder or tag from an old link stays choosable, so the select can show it.
export function withCurrent(options: string[], current: string | null): string[] {
	if (!current || options.includes(current)) return options;
	return [...options, current].sort((a, b) => a.localeCompare(b));
}

export function folderOptions(folders: string[], current: string | null): FolderOption[] {
	return withCurrent(folders, current).map((value) => {
		const parts = value.split('/');
		const name = parts.pop() as string;
		return { value, label: folderLabel(value), parent: parts.length > 0 ? folderLabel(parts.join('/')) : null, name };
	});
}

export function countLabel(shown: number, total: number): string {
	const noun = total === 1 ? 'recipe' : 'recipes';
	return shown === total ? `${total} ${noun}` : `${shown} of ${total} ${noun}`;
}

export function cardTags(tags: string[], max = 3): { shown: string[]; more: number } {
	return { shown: tags.slice(0, max), more: Math.max(0, tags.length - max) };
}
