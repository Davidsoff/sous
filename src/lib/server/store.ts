import { existsSync } from 'node:fs';
import { appendFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, posix } from 'node:path';
import type { ParsedRecipe, RecipeSummary } from '../cooklang/types';
import { parseRecipe } from './cooklang/parse';
import { messageFor } from './errors';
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

// One file edit inside RecipeStore.update(). Each write names its commit message.
export interface DataEdit {
	read(file: string): Promise<string>;
	exists(file: string): boolean;
	write(file: string, content: string, message: string): Promise<void>;
	append(file: string, content: string, message: string): Promise<void>;
	remove(file: string, message: string): Promise<void>;
}

interface Pending {
	paths: Set<string>;
	messages: Set<string>;
	author: Author;
}

function sameAuthor(a: Author, b: Author): boolean {
	return a.name === b.name && a.email === b.email;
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
	private pending: Pending | null = null;
	private commitError: string | null = null;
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
		return { ...this.status, lastError: this.commitError ?? this.status.lastError, pendingChanges: this.pending?.paths.size ?? 0 };
	}

	// Cheap enough to run after every pull.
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
		const imageUrl = image ? `/images/${encodePath(image.path)}?v=${Math.round(image.mtimeMs)}` : null;
		if (existing && existing.mtimeMs === info.mtimeMs) {
			existing.summary = summarize(path, existing.parsed, imageUrl);
			return existing;
		}
		const parsed = parseRecipe(await readFile(file, 'utf8'));
		const entry = { parsed, mtimeMs: info.mtimeMs, summary: summarize(path, parsed, imageUrl) };
		this.index.set(path, entry);
		return entry;
	}

	// path is the photo as named on disk; ext is only for format decisions.
	async findImage(path: string, siblings?: Set<string>): Promise<{ ext: ImageExtension; path: string; file: string; mtimeMs: number } | null> {
		const name = baseName(path);
		for (const ext of IMAGE_EXTENSIONS) {
			for (const candidate of [`${name}.${ext}`, `${name}.${ext.toUpperCase()}`]) {
				if (siblings && !siblings.has(candidate)) continue;
				const relative = posix.join(folderOf(path), candidate);
				const file = join(this.root, relative);
				try {
					const info = await stat(file);
					return { ext, path: relative, file, mtimeMs: info.mtimeMs };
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
		const entry = await this.indexFile(clean);
		if (!entry) return null;
		return { text: await readFile(join(this.root, recipeFile(clean)), 'utf8'), parsed: entry.parsed, summary: entry.summary };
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
					const imageTarget = `${target}${posix.extname(image.path)}`;
					await rename(image.file, join(this.root, imageTarget));
					paths.push(image.path, imageTarget);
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
				paths.push(image.path);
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
				paths.push(existing.path);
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

	// Runs a whole read-modify-write under the store lock and puts every touched file back if it fails.
	// Do not call other store writers inside `edit`: the lock is not reentrant.
	async update<T>(author: Author, edit: (tx: DataEdit) => Promise<T>, mode: 'now' | 'later' = 'later'): Promise<T> {
		const { result, changed, committed } = await this.lock.run(async () => {
			await this.authorBoundary(author);
			const originals = new Map<string, string | null>();
			const messages: string[] = [];
			const touch = async (file: string, message: string) => {
				if (!originals.has(file)) originals.set(file, this.dataExists(file) ? await readFile(join(this.root, file), 'utf8') : null);
				messages.push(message);
				await mkdir(dirname(join(this.root, file)), { recursive: true });
			};
			const tx: DataEdit = {
				read: (file) => this.readData(file),
				exists: (file) => this.dataExists(file),
				write: async (file, content, message) => {
					await touch(file, message);
					await writeFile(join(this.root, file), content);
				},
				append: async (file, content, message) => {
					await touch(file, message);
					await appendFile(join(this.root, file), content);
				},
				remove: async (file, message) => {
					await touch(file, message);
					await rm(join(this.root, file), { force: true });
				}
			};
			let result: T;
			try {
				result = await edit(tx);
			} catch (error) {
				await this.restore(originals);
				throw error;
			}
			if (originals.size === 0) return { result, changed: false, committed: false };
			this.pending ??= { paths: new Set(), messages: new Set(), author };
			for (const file of originals.keys()) this.pending.paths.add(file);
			for (const message of messages) this.pending.messages.add(message);
			// A failed commit stays pending and shows in syncStatus(); the change itself is on disk.
			const committed = mode === 'now' && (await this.flushLocked().then(() => true, () => false));
			return { result, changed: true, committed };
		});
		if (committed) this.scheduleSync();
		else if (changed) this.scheduleCommit();
		return result;
	}

	private async restore(originals: Map<string, string | null>): Promise<void> {
		for (const [file, text] of originals) {
			const target = join(this.root, file);
			try {
				if (text === null) await rm(target, { force: true });
				else await writeFile(target, text);
			} catch (error) {
				console.error(`Sous could not restore ${file} after a failed change:`, error);
			}
		}
	}

	// Commits the other person's pending changes first, so each commit keeps its real author.
	private async authorBoundary(author: Author): Promise<void> {
		const earlier = this.pending?.author;
		if (!earlier || sameAuthor(earlier, author)) return;
		try {
			await this.flushLocked();
		} catch (error) {
			throw new StoreError(`Sous could not commit the earlier changes by ${earlier.name}, so it did not make this change. ${messageFor(error)}`, 503);
		}
	}

	async writeData(file: string, content: string, author: Author, message: string, mode: 'now' | 'later' = 'later'): Promise<void> {
		await this.update(author, (tx) => tx.write(file, content, message), mode);
	}

	async appendData(file: string, content: string, author: Author, message: string): Promise<void> {
		await this.update(author, (tx) => tx.append(file, content, message));
	}

	async deleteData(file: string, author: Author, message: string): Promise<void> {
		await this.update(author, (tx) => tx.remove(file, message), 'now');
	}

	private scheduleCommit(): void {
		if (this.commitTimer) clearTimeout(this.commitTimer);
		// A failed flush keeps its changes pending, so the timer tries again.
		this.commitTimer = setTimeout(() => void this.flush().catch(() => this.scheduleCommit()), this.options.commitDelayMs);
		this.commitTimer.unref?.();
	}

	async flush(): Promise<void> {
		if (this.commitTimer) clearTimeout(this.commitTimer);
		this.commitTimer = null;
		await this.lock.run(() => this.flushLocked());
		this.scheduleSync();
	}

	// Clears the batch only after git accepts it, so a failed commit can try again.
	private async flushLocked(): Promise<void> {
		if (!this.pending) return;
		const { paths, messages, author } = this.pending;
		try {
			await this.repo.commit([...messages].join('; '), author, [...paths]);
		} catch (error) {
			this.commitError = `Sous could not commit ${[...paths].join(', ')}: ${messageFor(error)}`;
			console.error(this.commitError);
			throw error;
		}
		this.pending = null;
		this.commitError = null;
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
