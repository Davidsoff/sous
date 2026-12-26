import { existsSync } from 'node:fs';
import { appendFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import nodePath from 'node:path';
import type { ParsedRecipe, RecipeSummary } from '../cooklang/types';
import { parseRecipe } from './cooklang/parse';
import { errorMessage, messageFor } from './errors';
import { GitRepository, type Author, type Commit, type LogEntry } from './git';
import { Mutex } from './mutex';
import {
	baseName,
	folderOf,
	IMAGE_EXTENSIONS,
	isDataFile,
	recipeFile,
	recipePath,
	LOG_FILES,
	SHOPPING_CHECKED,
	type ImageExtension,
	recipeFileOf
} from './paths';
import { encodePath, summarize } from './summary';

export class StoreError extends Error {
	constructor(
		message: string,
		readonly status: number,
		options?: ErrorOptions
	) {
		super(message, options);
		this.name = 'StoreError';
	}
}

export interface StoreOptions {
	commitDelayMs: number;
	syncDelayMs: number;
	syncIntervalMs: number;
	appAuthor: Author;
	plansDir: string;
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

const GIT_ATTRIBUTES = '.gitattributes';

function isSameAuthor(a: Author, b: Author): boolean {
	return a.name === b.name && a.email === b.email;
}

function saveVerb(isNew: boolean, isRenaming: boolean): string {
	if (isNew) return 'Add';
	return isRenaming ? 'Rename' : 'Update';
}

async function putBack(target: string, content: Buffer | null): Promise<void> {
	if (content === null) await rm(target, { force: true });
	else await writeFile(target, content);
}

interface Entry {
	summary: RecipeSummary;
	parsed: ParsedRecipe;
	mtimeMs: number;
}

export class RecipeStore {
	private readonly lock = new Mutex();
	private readonly index = new Map<string, Entry>();
	private pending: Pending | null = null;
	// The paths of the commits that are not pushed yet. A commit adds its paths and each sync reads them from Git,
	// so syncStatus() runs no Git command.
	private unpushed = new Set<string>();
	private commitError: string | null = null;
	private commitTimer?: ReturnType<typeof setTimeout>;
	private syncTimer?: ReturnType<typeof setTimeout>;
	private interval?: ReturnType<typeof setInterval>;
	private status: SyncStatus;
	readonly repo: GitRepository;

	constructor(
		repository: GitRepository,
		readonly options: StoreOptions
	) {
		this.repo = repository;
		this.status = { remote: repository.options.remote !== null, lastSync: null, lastError: null, pendingChanges: 0, syncing: false };
	}

	// The text of .gitattributes with the merge rule of the log. Null if the file already has the rule.
	private async attributesFor(log: string): Promise<string | null> {
		const current = this.dataExists(GIT_ATTRIBUTES) ? await this.readExistingData(GIT_ATTRIBUTES) : '';
		const rule = `${log} merge=union`;
		if (current.split(/\r?\n/v).some((line) => line.trim() === rule)) return null;
		const prefix = current && !current.endsWith('\n') ? '\n' : '';
		return `${current}${prefix}${rule}\n`;
	}

	private async ensureAttributes(): Promise<void> {
		const attributes = await this.attributesFor(SHOPPING_CHECKED);
		if (attributes === null) return;
		await writeFile(nodePath.join(this.root, GIT_ATTRIBUTES), attributes);
		await this.repo.commit('Merge shopping check-offs from every device', this.options.appAuthor, [GIT_ATTRIBUTES]);
	}

	// A crash leaves edits uncommitted, and Git refuses to rebase over them.
	// A crash in ensureAttributes() can also leave .gitattributes uncommitted.
	private async commitUncommittedLocked(): Promise<void> {
		const uncommitted = await this.repo.uncommittedPaths();
		// An image is a photo only if its recipe exists or is one of the deleted files.
		const isRecipeOrPhoto = (path: string) => {
			const recipe = recipeFileOf(path);
			return recipe !== null && (this.dataExists(recipe) || uncommitted.includes(recipe));
		};
		const paths = uncommitted.filter((path) => path === GIT_ATTRIBUTES || isRecipeOrPhoto(path) || isDataFile(path, this.options.plansDir));
		if (paths.length === 0) return;
		this.addPending(this.options.appAuthor, paths, ['Commit the changes that Sous did not commit before it stopped']);
		if ((await this.commitNow()) === 'commit') this.scheduleCommit();
	}

	// Runs under the lock, so a save or delete cannot fall between the walk and the clean-up.
	private async reindexLocked(): Promise<void> {
		const seen = new Set<string>();
		const walk = async (directory: string, prefix: string) => {
			let entries;
			try {
				entries = await readdir(directory, { withFileTypes: true });
			} catch {
				return;
			}
			const files = new Set(entries.filter((e) => e.isFile()).map((e) => e.name));
			for (const entry of entries) {
				if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
				const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
				if (entry.isDirectory()) {
					await walk(nodePath.join(directory, entry.name), relativePath);
				} else if (entry.isFile() && entry.name.endsWith('.cook')) {
					const path = relativePath.slice(0, -5);
					seen.add(path);
					await this.indexFile(path, files);
				}
			}
		};
		await walk(this.root, '');
		for (const path of this.index.keys()) {
			if (!seen.has(path)) this.index.delete(path);
		}
	}

	private async summaryOf(path: string): Promise<RecipeSummary> {
		const entry = await this.indexFile(path);
		if (!entry) throw new StoreError(`${path} disappeared before Sous could read it`, 409);
		return entry.summary;
	}

	private async indexFile(path: string, siblings?: Set<string>): Promise<Entry | null> {
		const file = nodePath.join(this.root, recipeFile(path));
		let info;
		try {
			info = await stat(file);
		} catch {
			this.index.delete(path);
			return null;
		}
		const existing = this.index.get(path);
		const image = await this.findImage(path, siblings);
		const imageUrl = image ? `/images/${encodePath(image.path)}?v=${String(Math.round(image.mtimeMs))}` : null;
		if (existing?.mtimeMs === info.mtimeMs) {
			existing.summary = summarize(path, existing.parsed, imageUrl);
			return existing;
		}
		const parsed = parseRecipe(await readFile(file, 'utf8'));
		const entry = { parsed, mtimeMs: info.mtimeMs, summary: summarize(path, parsed, imageUrl) };
		this.index.set(path, entry);
		return entry;
	}

	// Renames the .cook file and its photo; returns the changed paths besides the new .cook file.
	private async moveRecipe(from: string, to: string): Promise<string[]> {
		await rename(nodePath.join(this.root, recipeFile(from)), nodePath.join(this.root, recipeFile(to)));
		const paths = [recipeFile(from)];
		const image = await this.findImage(from);
		if (image) {
			const imageTarget = `${to}${nodePath.posix.extname(image.path)}`;
			await rename(image.file, nodePath.join(this.root, imageTarget));
			paths.push(image.path, imageTarget);
		}
		this.index.delete(from);
		return paths;
	}

	private async restore(originals: Map<string, Buffer | null>): Promise<void> {
		for (const [file, content] of originals) {
			const target = nodePath.join(this.root, file);
			try {
				await putBack(target, content);
			} catch (error) {
				console.error(`Sous could not restore ${file} after a failed change:`, error);
			}
		}
	}

	// Commits the other person's pending changes first, so each commit keeps its real author.
	private async authorBoundary(author: Author): Promise<void> {
		const earlier = this.pending?.author;
		if (!earlier || isSameAuthor(earlier, author)) return;
		try {
			await this.flushLocked();
		} catch (error) {
			throw new StoreError(
				`Sous could not commit the earlier changes by ${earlier.name}, so it did not make this change. ${messageFor(error)}`,
				503
			);
		}
	}

	private addPending(author: Author, paths: Iterable<string>, messages: Iterable<string>): void {
		this.pending ??= { paths: new Set(), messages: new Set(), author };
		for (const path of paths) this.pending.paths.add(path);
		for (const message of messages) this.pending.messages.add(message);
	}

	// Without a remote, a commit puts the change into the recipe repository.
	private noteCommitted(commit: Commit | null): void {
		if (!commit || !this.status.remote) return;
		for (const path of commit.paths) this.unpushed.add(path);
	}

	private recordCommitError(paths: Iterable<string>, error: unknown): void {
		this.commitError = `Sous could not commit ${[...paths].join(', ')}: ${messageFor(error)}`;
		console.error(this.commitError);
	}

	// A recipe or photo commit that fails stays pending like a data edit, so the next flush or sync tries it again.
	private async commitChange(message: string, author: Author, paths: string[]): Promise<void> {
		let commit;
		try {
			commit = await this.repo.commit(message, author, paths);
		} catch (error) {
			this.addPending(author, paths, [message]);
			this.recordCommitError(paths, error);
			this.scheduleCommit();
			return;
		}
		this.noteCommitted(commit);
		this.scheduleSync();
	}

	private async flushOrRetry(): Promise<void> {
		try {
			await this.flush();
		} catch {
			this.scheduleCommit();
		}
	}

	// A failed commit stays pending and shows in syncStatus(); the change itself is on disk.
	private async commitNow(): Promise<'sync' | 'commit'> {
		try {
			await this.flushLocked();
			return 'sync';
		} catch {
			return 'commit';
		}
	}

	private scheduleCommit(): void {
		clearTimeout(this.commitTimer);
		// A failed flush keeps its changes pending, so the timer tries again.
		this.commitTimer = setTimeout(() => {
			// eslint-disable-next-line @typescript-eslint/no-floating-promises -- flushOrRetry() catches every failure and schedules the next try
			void this.flushOrRetry();
		}, this.options.commitDelayMs);
		this.commitTimer.unref();
	}

	// Clears the batch only after Git accepts it, so a failed commit can try again.
	private async flushLocked(): Promise<void> {
		if (!this.pending) return;
		const { paths, messages, author } = this.pending;
		let commit;
		try {
			commit = await this.repo.commit([...messages].join('; '), author, [...paths]);
		} catch (error) {
			this.recordCommitError(paths, error);
			throw error;
		}
		this.noteCommitted(commit);
		this.pending = null;
		this.commitError = null;
	}

	private scheduleSync(): void {
		clearTimeout(this.syncTimer);
		// eslint-disable-next-line @typescript-eslint/no-floating-promises -- syncNow() records every failure in syncStatus().lastError
		this.syncTimer = setTimeout(() => void this.syncNow(), this.options.syncDelayMs);
		this.syncTimer.unref();
	}

	private async syncLocked(): Promise<void> {
		await this.flushLocked();
		const before = await this.repo.head();
		try {
			await this.repo.sync();
		} finally {
			// A failed push comes after the rebase, so HEAD can hold pulled recipes.
			if ((await this.repo.head()) !== before) await this.reindexLocked();
		}
	}

	private async countUnpushed(): Promise<void> {
		this.unpushed = new Set(await this.repo.unpushedPaths());
	}

	get root(): string {
		return this.repo.dir;
	}

	async start(): Promise<void> {
		await this.repo.init();
		await this.lock.run(async () => {
			await this.ensureAttributes();
			await this.commitUncommittedLocked();
		});
		await this.syncNow();
		await this.reindex();
		if (!(this.options.syncIntervalMs > 0 && this.status.remote)) {
			return;
		}

		// eslint-disable-next-line @typescript-eslint/no-floating-promises -- syncNow() records every failure in syncStatus().lastError
		this.interval = setInterval(() => void this.syncNow(), this.options.syncIntervalMs);
		this.interval.unref();
	}

	async stop(): Promise<void> {
		clearInterval(this.interval);
		await this.flush();
		// flush() schedules a sync; the sync below replaces it.
		clearTimeout(this.syncTimer);
		await this.syncNow();
	}

	syncStatus(): SyncStatus {
		const pending = new Set([...this.unpushed, ...(this.pending?.paths ?? [])]);
		return { ...this.status, lastError: this.commitError ?? this.status.lastError, pendingChanges: pending.size };
	}

	// Cheap enough to run after every pull.
	reindex(): Promise<void> {
		return this.lock.run(() => this.reindexLocked());
	}

	// path is the photo as named on disk; ext is only for format decisions.
	async findImage(
		path: string,
		siblings?: Set<string>
	): Promise<{ ext: ImageExtension; path: string; file: string; mtimeMs: number } | null> {
		const name = baseName(path);
		for (const extension of IMAGE_EXTENSIONS) {
			for (const candidate of [`${name}.${extension}`, `${name}.${extension.toUpperCase()}`]) {
				if (siblings && !siblings.has(candidate)) continue;
				const relative = nodePath.posix.join(folderOf(path), candidate);
				const file = nodePath.join(this.root, relative);
				try {
					const info = await stat(file);
					return { ext: extension, path: relative, file, mtimeMs: info.mtimeMs };
				} catch {
					// Not there: try the next name.
				}
			}
		}
		return null;
	}

	list(): RecipeSummary[] {
		return Array.from(this.index.values(), (e) => e.summary).toSorted((a, b) => a.title.localeCompare(b.title));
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
		return [...folders].toSorted((a, b) => a.localeCompare(b));
	}

	async get(path: string): Promise<{ text: string; parsed: ParsedRecipe; summary: RecipeSummary } | null> {
		const clean = recipePath(path);
		const entry = await this.indexFile(clean);
		return entry
			? { text: await readFile(nodePath.join(this.root, recipeFile(clean)), 'utf8'), parsed: entry.parsed, summary: entry.summary }
			: null;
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
		return existsSync(nodePath.join(this.root, recipeFile(path)));
	}

	async save(
		path: string,
		text: string,
		author: Author,
		options: { previousPath?: string | null; message?: string | null } = {}
	): Promise<RecipeSummary> {
		const target = recipePath(path);
		const previous = options.previousPath ? recipePath(options.previousPath) : null;
		return this.lock.run(async () => {
			const targetFile = recipeFile(target);
			const isRenaming = previous !== null && previous !== target;
			if ((previous === null || isRenaming) && this.exists(target)) throw new StoreError(`A recipe called ${target} already exists`, 409);
			if (previous !== null && !this.exists(previous)) throw new StoreError(`${previous} does not exist`, 404);
			await this.authorBoundary(author);
			await mkdir(nodePath.dirname(nodePath.join(this.root, targetFile)), { recursive: true });
			const paths = [targetFile];
			if (isRenaming) paths.push(...(await this.moveRecipe(previous, target)));
			await writeFile(nodePath.join(this.root, targetFile), text.endsWith('\n') ? text : `${text}\n`);
			const verb = saveVerb(previous === null, isRenaming);
			await this.commitChange(options.message ?? `${verb} ${target}`, author, paths);
			return this.summaryOf(target);
		});
	}

	async delete(path: string, author: Author): Promise<void> {
		const clean = recipePath(path);
		await this.lock.run(async () => {
			if (!this.exists(clean)) throw new StoreError(`${clean} does not exist`, 404);
			await this.authorBoundary(author);
			const paths = [recipeFile(clean)];
			await rm(nodePath.join(this.root, recipeFile(clean)));
			const image = await this.findImage(clean);
			if (image) {
				await rm(image.file);
				paths.push(image.path);
			}
			this.index.delete(clean);
			await this.commitChange(`Delete ${clean}`, author, paths);
		});
	}

	async saveImage(path: string, data: Uint8Array, extension: ImageExtension, author: Author): Promise<RecipeSummary> {
		const clean = recipePath(path);
		return this.lock.run(async () => {
			if (!this.exists(clean)) throw new StoreError(`${clean} does not exist`, 404);
			await this.authorBoundary(author);
			const existing = await this.findImage(clean);
			if (existing) await rm(existing.file);
			const file = `${clean}.${extension}`;
			await writeFile(nodePath.join(this.root, file), data);
			await this.commitChange(`Update photo of ${clean}`, author, existing ? [existing.path, file] : [file]);
			return this.summaryOf(clean);
		});
	}

	async history(path: string): Promise<LogEntry[]> {
		return this.repo.log(recipeFile(path));
	}

	async revision(path: string, hash: string): Promise<string> {
		return this.repo.show(hash, recipeFile(path));
	}

	readExistingData(file: string): Promise<string> {
		return readFile(nodePath.join(this.root, file), 'utf8');
	}

	async readData(file: string): Promise<string> {
		try {
			return await this.readExistingData(file);
		} catch {
			return '';
		}
	}

	dataExists(file: string): boolean {
		return existsSync(nodePath.join(this.root, file));
	}

	// Runs a whole read-modify-write under the store lock and puts every touched file back if it fails.
	// Do not call other store writers inside `edit`: the lock is not reentrant.
	async update<T>(author: Author, edit: (tx: DataEdit) => Promise<T>, mode?: 'now' | 'later'): Promise<T> {
		const { result, next } = await this.lock.run(async () => {
			await this.authorBoundary(author);
			const originals = new Map<string, Buffer | null>();
			const messages: string[] = [];
			const keepOriginal = async (file: string) => {
				if (!originals.has(file)) originals.set(file, this.dataExists(file) ? await readFile(nodePath.join(this.root, file)) : null);
			};
			const touch = async (file: string, message: string) => {
				await keepOriginal(file);
				messages.push(message);
				await mkdir(nodePath.dirname(nodePath.join(this.root, file)), { recursive: true });
				const attributes = LOG_FILES.includes(file) ? await this.attributesFor(file) : null;
				if (attributes === null) return;
				// In the same commit as the log, so that Git merges each version of the log with the rule.
				await keepOriginal(GIT_ATTRIBUTES);
				await writeFile(nodePath.join(this.root, GIT_ATTRIBUTES), attributes);
			};
			const tx: DataEdit = {
				read: (file) => this.readData(file),
				exists: (file) => this.dataExists(file),
				write: async (file, content, message) => {
					await touch(file, message);
					await writeFile(nodePath.join(this.root, file), content);
				},
				append: async (file, content, message) => {
					await touch(file, message);
					await appendFile(nodePath.join(this.root, file), content);
				},
				remove: async (file, message) => {
					await touch(file, message);
					await rm(nodePath.join(this.root, file), { force: true });
				}
			};
			let result: T;
			try {
				result = await edit(tx);
			} catch (error) {
				await this.restore(originals);
				throw error;
			}
			if (originals.size === 0) return { result };
			this.addPending(author, originals.keys(), messages);
			const next = mode === 'now' ? await this.commitNow() : 'commit';
			return { result, next };
		});
		if (next === 'sync') this.scheduleSync();
		else if (next === 'commit') this.scheduleCommit();
		return result;
	}

	async flush(): Promise<void> {
		clearTimeout(this.commitTimer);
		await this.lock.run(() => this.flushLocked());
		this.scheduleSync();
	}

	async syncNow(): Promise<SyncStatus> {
		if (!this.status.remote) return this.syncStatus();
		this.status.syncing = true;
		try {
			await this.lock.run(async () => {
				try {
					await this.syncLocked();
				} catch (error) {
					// Also after a failed flush, so the commits that start() made count before the first push.
					// The sync error stays the error that syncStatus() shows.
					try {
						await this.countUnpushed();
					} catch (countError) {
						console.error(`Sous could not count the changes that it did not push: ${messageFor(countError)}`);
					}
					throw error;
				}
				await this.countUnpushed();
			});
			const now = new Date();
			this.status.lastSync = now.toISOString();
			this.status.lastError = null;
		} catch (error) {
			this.status.lastError = errorMessage(error);
		} finally {
			this.status.syncing = false;
		}
		return this.syncStatus();
	}
}
