import { existsSync } from 'node:fs';
import { appendFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { ParsedRecipe, RecipeSummary } from '../cooklang/types';
import { parseRecipe } from './cooklang/parse';
import { GitRepo, type Author, type LogEntry } from './git';
import { baseName, folderOf, IMAGE_EXTENSIONS, recipeFile, recipePath, type ImageExtension } from './paths';

export class Mutex {
	private last: Promise<unknown> = Promise.resolve();

	run<T>(fn: () => Promise<T>): Promise<T> {
		const result = this.last.then(fn);
		this.last = result.catch(() => undefined);
		return result;
	}
}

export class StoreError extends Error {
	constructor(
		message: string,
		readonly status: number
	) {
		super(message);
		this.name = 'StoreError';
	}
}

export interface StoreOptions {
	commitDelayMs: number;
	syncDelayMs: number;
	syncIntervalMs: number;
	appAuthor: Author;
}

export interface SyncStatus {
	remote: boolean;
	lastSync: string | null;
	lastError: string | null;
	pendingChanges: number;
	syncing: boolean;
}

interface Entry {
	summary: RecipeSummary;
	parsed: ParsedRecipe;
	mtimeMs: number;
}

export const SHOPPING_LIST = '.shopping-list';
export const SHOPPING_CHECKED = '.shopping-checked';
export const AISLE_FILE = 'config/aisle.conf';
export const PANTRY_FILE = 'config/pantry.conf';

export function encodePath(path: string): string {
	return path.split('/').map(encodeURIComponent).join('/');
}

function isWebUrl(value: string | null): value is string {
	return value !== null && /^https?:\/\//i.test(value);
}

export function summarize(path: string, parsed: ParsedRecipe, image: string | null): RecipeSummary {
	const names = new Set<string>();
	for (const ingredient of parsed.ingredients) {
		if (!ingredient.hidden && !ingredient.isReference) names.add(ingredient.name);
	}
	return {
		path,
		name: baseName(path),
		folder: folderOf(path),
		title: parsed.meta.title ?? baseName(path),
		description: parsed.meta.description,
		tags: parsed.meta.tags,
		image: image ?? (isWebUrl(parsed.meta.image) ? parsed.meta.image : null),
		servings: parsed.meta.servings,
		totalTime: parsed.meta.time.total,
		course: parsed.meta.course,
		cuisine: parsed.meta.cuisine,
		ingredients: [...names],
		hasErrors: parsed.warnings.some((w) => /\bError\b/.test(w))
	};
}

export class RecipeStore {
	private readonly lock = new Mutex();
	private readonly index = new Map<string, Entry>();
	private pending = { paths: new Set<string>(), messages: new Set<string>(), author: null as Author | null };
	private commitTimer: ReturnType<typeof setTimeout> | null = null;
	private syncTimer: ReturnType<typeof setTimeout> | null = null;
	private interval: ReturnType<typeof setInterval> | null = null;
	private status: SyncStatus;

	constructor(
		readonly repo: GitRepo,
		readonly options: StoreOptions
	) {
		this.status = { remote: repo.options.remote !== null, lastSync: null, lastError: null, pendingChanges: 0, syncing: false };
	}

	get root(): string {
		return this.repo.dir;
	}

	async start(): Promise<void> {
		await this.repo.init();
		await this.lock.run(async () => {
			await this.ensureAttributes();
		});
		await this.syncNow();
		await this.reindex();
		if (this.options.syncIntervalMs > 0 && this.status.remote) {
			this.interval = setInterval(() => void this.syncNow(), this.options.syncIntervalMs);
			this.interval.unref?.();
		}
	}

	async stop(): Promise<void> {
		if (this.interval) clearInterval(this.interval);
		if (this.syncTimer) clearTimeout(this.syncTimer);
		await this.flush();
		if (this.status.remote) await this.syncNow();
	}

	private async ensureAttributes(): Promise<void> {
		const file = join(this.root, '.gitattributes');
		const line = `${SHOPPING_CHECKED} merge=union`;
		const current = existsSync(file) ? await readFile(file, 'utf8') : '';
		if (current.split(/\r?\n/).some((l) => l.trim() === line)) return;
		const prefix = current && !current.endsWith('\n') ? '\n' : '';
		await writeFile(file, `${current}${prefix}${line}\n`);
		await this.repo.commit('Merge shopping check-offs from every device', this.options.appAuthor, ['.gitattributes']);
	}

	syncStatus(): SyncStatus {
		return { ...this.status, pendingChanges: this.pending.paths.size };
	}

	/** Re-reads changed recipe files; cheap enough to run after every pull. */
	async reindex(): Promise<void> {
		const seen = new Set<string>();
		const walk = async (dir: string, prefix: string) => {
			let entries;
			try {
				entries = await readdir(dir, { withFileTypes: true });
			} catch {
				return;
			}
			const files = new Set(entries.filter((e) => e.isFile()).map((e) => e.name));
			for (const entry of entries) {
				if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
				const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
				if (entry.isDirectory()) {
					await walk(join(dir, entry.name), rel);
				} else if (entry.isFile() && entry.name.endsWith('.cook')) {
					const path = rel.slice(0, -5);
					seen.add(path);
					await this.indexFile(path, files);
				}
			}
		};
		await walk(this.root, '');
		for (const path of [...this.index.keys()]) {
			if (!seen.has(path)) this.index.delete(path);
		}
	}

	private async indexFile(path: string, siblings?: Set<string>): Promise<Entry | null> {
		const file = join(this.root, recipeFile(path));
		let info;
		try {
			info = await stat(file);
		} catch {
			this.index.delete(path);
			return null;
		}
		const existing = this.index.get(path);
		const image = await this.findImage(path, siblings);
		const imageUrl = image ? `/images/${encodePath(path)}.${image.ext}?v=${Math.round(image.mtimeMs)}` : null;
		if (existing && existing.mtimeMs === info.mtimeMs) {
			existing.summary = summarize(path, existing.parsed, imageUrl);
			return existing;
		}
		const parsed = parseRecipe(await readFile(file, 'utf8'));
		const entry = { parsed, mtimeMs: info.mtimeMs, summary: summarize(path, parsed, imageUrl) };
		this.index.set(path, entry);
		return entry;
	}

	async findImage(path: string, siblings?: Set<string>): Promise<{ ext: ImageExtension; file: string; mtimeMs: number } | null> {
		const name = baseName(path);
		for (const ext of IMAGE_EXTENSIONS) {
			for (const candidate of [`${name}.${ext}`, `${name}.${ext.toUpperCase()}`]) {
				if (siblings && !siblings.has(candidate)) continue;
				const file = join(this.root, folderOf(path), candidate);
				try {
					const info = await stat(file);
					return { ext, file, mtimeMs: info.mtimeMs };
				} catch {
					continue;
				}
			}
		}
		return null;
	}

	list(): RecipeSummary[] {
		return [...this.index.values()].map((e) => e.summary).sort((a, b) => a.title.localeCompare(b.title));
	}

	folders(): string[] {
		const folders = new Set<string>();
		for (const { summary } of this.index.values()) {
			let folder = summary.folder;
			while (folder) {
				folders.add(folder);
				folder = folderOf(folder);
			}
		}
		return [...folders].sort((a, b) => a.localeCompare(b));
	}

	async get(path: string): Promise<{ text: string; parsed: ParsedRecipe; summary: RecipeSummary } | null> {
		const clean = recipePath(path);
		const file = join(this.root, recipeFile(clean));
		if (!existsSync(file)) return null;
		const entry = await this.indexFile(clean);
		if (!entry) return null;
		return { text: await readFile(file, 'utf8'), parsed: entry.parsed, summary: entry.summary };
	}

	async parsed(path: string): Promise<ParsedRecipe | null> {
		let clean: string;
		try {
			clean = recipePath(path);
		} catch {
			return null;
		}
		return (this.index.get(clean) ?? (await this.indexFile(clean)))?.parsed ?? null;
	}

	exists(path: string): boolean {
		return existsSync(join(this.root, recipeFile(path)));
	}

	async save(path: string, text: string, author: Author, options: { previousPath?: string | null; message?: string } = {}): Promise<RecipeSummary> {
		const target = recipePath(path);
		const previous = options.previousPath ? recipePath(options.previousPath) : null;
		return this.lock.run(async () => {
			const targetFile = recipeFile(target);
			const paths = [targetFile];
			if (previous && previous !== target) {
				if (this.exists(target)) throw new StoreError(`A recipe called ${target} already exists`, 409);
				if (!this.exists(previous)) throw new StoreError(`${previous} does not exist`, 404);
				await mkdir(dirname(join(this.root, targetFile)), { recursive: true });
				await rename(join(this.root, recipeFile(previous)), join(this.root, targetFile));
				paths.push(recipeFile(previous));
				const image = await this.findImage(previous);
				if (image) {
					const imageTarget = `${target}.${image.ext}`;
					await rename(image.file, join(this.root, imageTarget));
					paths.push(`${previous}.${image.ext}`, imageTarget);
				}
				this.index.delete(previous);
			} else if (!previous && this.exists(target)) {
				throw new StoreError(`A recipe called ${target} already exists`, 409);
			} else if (previous && !this.exists(target)) {
				throw new StoreError(`${target} does not exist`, 404);
			}
			await mkdir(dirname(join(this.root, targetFile)), { recursive: true });
			await writeFile(join(this.root, targetFile), text.endsWith('\n') ? text : `${text}\n`);
			const verb = previous === null ? 'Add' : previous !== target ? 'Rename' : 'Update';
			await this.repo.commit(options.message ?? `${verb} ${target}`, author, paths);
			this.scheduleSync();
			const entry = await this.indexFile(target);
			if (!entry) throw new StoreError('Saved recipe could not be read back', 500);
			return entry.summary;
		});
	}

	async delete(path: string, author: Author): Promise<void> {
		const clean = recipePath(path);
		await this.lock.run(async () => {
			if (!this.exists(clean)) throw new StoreError(`${clean} does not exist`, 404);
			const paths = [recipeFile(clean)];
			await rm(join(this.root, recipeFile(clean)));
			const image = await this.findImage(clean);
			if (image) {
				await rm(image.file);
				paths.push(`${clean}.${image.ext}`);
			}
			this.index.delete(clean);
			await this.repo.commit(`Delete ${clean}`, author, paths);
			this.scheduleSync();
		});
	}

	async saveImage(path: string, data: Uint8Array, ext: ImageExtension, author: Author): Promise<RecipeSummary> {
		const clean = recipePath(path);
		return this.lock.run(async () => {
			if (!this.exists(clean)) throw new StoreError(`${clean} does not exist`, 404);
			const paths: string[] = [];
			const existing = await this.findImage(clean);
			if (existing) {
				await rm(existing.file);
				paths.push(`${clean}.${existing.ext}`);
			}
			const file = `${clean}.${ext}`;
			await writeFile(join(this.root, file), data);
			paths.push(file);
			await this.repo.commit(`Update photo of ${clean}`, author, paths);
			this.scheduleSync();
			const entry = await this.indexFile(clean);
			return entry!.summary;
		});
	}

	async history(path: string): Promise<LogEntry[]> {
		return this.repo.log(recipeFile(path));
	}

	async revision(path: string, hash: string): Promise<string> {
		return this.repo.show(hash, recipeFile(path));
	}

	async readData(file: string): Promise<string> {
		try {
			return await readFile(join(this.root, file), 'utf8');
		} catch {
			return '';
		}
	}

	dataExists(file: string): boolean {
		return existsSync(join(this.root, file));
	}

	/** Writes a non-recipe file. Frequent small edits are grouped into one commit. */
	async writeData(file: string, content: string, author: Author, message: string, mode: 'now' | 'later' = 'later'): Promise<void> {
		await this.lock.run(async () => {
			await mkdir(dirname(join(this.root, file)), { recursive: true });
			await writeFile(join(this.root, file), content);
		});
		await this.record(file, author, message, mode);
	}

	async appendData(file: string, content: string, author: Author, message: string): Promise<void> {
		await this.lock.run(async () => {
			await mkdir(dirname(join(this.root, file)), { recursive: true });
			await appendFile(join(this.root, file), content);
		});
		await this.record(file, author, message, 'later');
	}

	async deleteData(file: string, author: Author, message: string): Promise<void> {
		await this.lock.run(async () => {
			await rm(join(this.root, file), { force: true });
		});
		await this.record(file, author, message, 'now');
	}

	private async record(file: string, author: Author, message: string, mode: 'now' | 'later'): Promise<void> {
		this.pending.paths.add(file);
		this.pending.messages.add(message);
		this.pending.author = author;
		if (mode === 'now') {
			await this.flush();
			return;
		}
		if (this.commitTimer) clearTimeout(this.commitTimer);
		this.commitTimer = setTimeout(() => void this.flush().catch(() => undefined), this.options.commitDelayMs);
		this.commitTimer.unref?.();
	}

	/** Commits grouped edits right away. */
	async flush(): Promise<void> {
		if (this.commitTimer) clearTimeout(this.commitTimer);
		this.commitTimer = null;
		await this.lock.run(() => this.flushLocked());
		this.scheduleSync();
	}

	private async flushLocked(): Promise<void> {
		if (this.pending.paths.size === 0) return;
		const { paths, messages, author } = this.pending;
		this.pending = { paths: new Set(), messages: new Set(), author: null };
		await this.repo.commit([...messages].join('; '), author ?? this.options.appAuthor, [...paths]);
	}

	private scheduleSync(): void {
		if (!this.status.remote) return;
		if (this.syncTimer) clearTimeout(this.syncTimer);
		this.syncTimer = setTimeout(() => void this.syncNow(), this.options.syncDelayMs);
		this.syncTimer.unref?.();
	}

	async syncNow(): Promise<SyncStatus> {
		if (!this.status.remote) return this.syncStatus();
		this.status.syncing = true;
		try {
			const result = await this.lock.run(async () => {
				await this.flushLocked();
				return this.repo.sync();
			});
			if (result.pulled) await this.reindex();
			this.status.lastSync = new Date().toISOString();
			this.status.lastError = null;
		} catch (error) {
			this.status.lastError = error instanceof Error ? error.message : String(error);
		} finally {
			this.status.syncing = false;
		}
		return this.syncStatus();
	}
}
