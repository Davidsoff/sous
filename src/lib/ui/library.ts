import type { LibraryFilter, SortOrder } from './search';

export const SORT_OPTIONS: { value: SortOrder; label: string }[] = [
	{ value: 'title', label: 'Title' },
	{ value: 'time', label: 'Total time' },
	{ value: 'folder', label: 'Folder' }
];

function parseSort(value: string | null | undefined): SortOrder {
	return SORT_OPTIONS.find((option) => option.value === value)?.value ?? 'title';
}

function nonEmpty(value: string | null): string | null {
	return value === '' ? null : value;
}

export function parseLibraryParameters(params: Pick<URLSearchParams, 'get'>): LibraryFilter {
	return {
		query: params.get('q') ?? '',
		folder: nonEmpty(params.get('folder')),
		tag: nonEmpty(params.get('tag')),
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
	return path.replaceAll('/', ' / ');
}

export interface FolderOption {
	value: string;
	label: string;
	parent: string | null;
	name: string;
}

// A folder or tag from an old link stays choosable, so the select can show it.
export function withCurrent(options: string[], current: string | null): string[] {
	return !current || options.includes(current) ? options : [...options, current].toSorted((a, b) => a.localeCompare(b));
}

export function folderOptions(folders: string[], current: string | null): FolderOption[] {
	return withCurrent(folders, current).map((value) => {
		const index = value.lastIndexOf('/');
		const parent = index === -1 ? null : folderLabel(value.slice(0, index));
		return { value, label: folderLabel(value), parent, name: value.slice(index + 1) };
	});
}

export function countLabel(shown: number, total: number): string {
	const noun = total === 1 ? 'recipe' : 'recipes';
	return shown === total ? `${String(total)} ${noun}` : `${String(shown)} of ${String(total)} ${noun}`;
}

export interface FolderGroup<T> {
	folder: string;
	label: string;
	recipes: T[];
}

export function groupByFolder<T extends { folder: string }>(recipes: T[]): FolderGroup<T>[] {
	return [...Map.groupBy(recipes, ({ folder }) => folder)]
		.toSorted(([a], [b]) => a.localeCompare(b))
		.map(([folder, list]) => ({ folder, label: folderLabel(folder) || 'Top folder', recipes: list }));
}

export { parseLibraryParameters as parseLibraryParams };
