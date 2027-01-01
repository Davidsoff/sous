import { AsyncLocalStorage } from 'node:async_hooks';
import { existsSync, readFileSync } from 'node:fs';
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

// The edits inside a recipe or photo change.
interface FileEdit extends DataEdit {
	write(file: string, content: string | Uint8Array, message: string): Promise<void>;
	rename(from: string, to: string, message: string): Promise<void>;
}

// A recipe or photo change gets a commit of its own at once. A data change joins the grouped commit, which Sous makes now or later.
type CommitPolicy = 'own' | 'now' | 'later';

// One commit that Sous still has to make.
interface Pending {
	author: Author;
	paths: string[];
	messages: string[];
	isGrouped: boolean;
	// Why the last try failed.
	problem: string | null;
}

const GIT_ATTRIBUTES = '.gitattributes';

function isSameAuthor(a: Author, b: Author): boolean {
	return a.name === b.name && a.email === b.email;
}

function saveVerb(isNew: boolean, isRenaming: boolean): string {
	if (isNew) return 'Add';
	return isRenaming ? 'Rename' : 'Update';
}

// Only ENOENT means that a file does not exist. Sous cannot read a file with a different error, and must not take it for an empty file.
function isMissing(error: unknown): boolean {
	return (error as NodeJS.ErrnoException).code === 'ENOENT';
}

function unreadable(file: string, error: unknown): StoreError {
	return new StoreError(`${file} cannot be read: ${errorMessage(error)}`, 500, { cause: error });
}

async function restore(target: string, content: Buffer | null): Promise<void> {
	if (content === null) await rm(target);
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
	// All of one author, and no two of them have the same path.
	private pending: Pending[] = [];
	// The files that Sous could not put back after a failed change, with the content that they must have.
	private readonly notPutBack = new Map<string, Buffer | null>();
	// Set inside the edit of a change, because a second change there would wait for itself.
	private readonly editing = new AsyncLocalStorage<true>();
	// The paths of the commits that are not pushed yet. A commit adds its paths and each sync reads them from Git,
	// so syncStatus() runs no Git command.
	private unpushed = new Set<string>();
	private commitTimer?: ReturnType<typeof setTimeout>;
	private syncTimer?: ReturnType<typeof setTimeout>;
	private interval?: ReturnType<typeof setInterval>;
	private status: SyncStatus;
	private readonly repo: GitRepository;

	constructor(
		repository: GitRepository,
		readonly options: StoreOptions
	) {
		this.repo = repository;
		this.status = { remote: repository.options.remote !== null, lastSync: null, lastError: null, pendingChanges: 0, syncing: false };
	}

	private locate(file: string): string {
		return nodePath.join(this.repo.dir, file);
	}

	private async locked<T>(task: () => Promise<T>): Promise<T> {
		if (this.editing.getStore()) throw new StoreError('Sous cannot start a change of the store inside the edit of another change', 500);
		return this.lock.run(task);
	}

	// The text of .gitattributes with the merge rule of the log. Null if the file already has the rule.
	private async attributesFor(log: string): Promise<string | null> {
		const current = await this.readData(GIT_ATTRIBUTES);
		const rule = `${log} merge=union`;
		if (current.split(/\r?\n/v).some((line) => line.trim() === rule)) return null;
		const prefix = current && !current.endsWith('\n') ? '\n' : '';
		return `${current}${prefix}${rule}\n`;
	}

	private async ensureAttributes(): Promise<void> {
		const attributes = await this.attributesFor(SHOPPING_CHECKED);
		if (attributes === null) return;
		await writeFile(this.locate(GIT_ATTRIBUTES), attributes);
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
		const batch = this.addPending(this.options.appAuthor, paths, ['Commit the changes that Sous did not commit before it stopped'], false);
		await this.commitBatches([batch]);
		// For a commit that failed.
		this.scheduleCommit();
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
			const files = new Set(entries.map((e) => e.name));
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
		await walk(this.repo.dir, '');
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
		const file = recipeFile(path);
		let info;
		try {
			info = await stat(this.locate(file));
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
		const parsed = parseRecipe(await this.readRecipe(file));
		const entry = { parsed, mtimeMs: info.mtimeMs, summary: summarize(path, parsed, imageUrl) };
		this.index.set(path, entry);
		return entry;
	}

	private async readRecipe(file: string): Promise<string> {
		try {
			return await readFile(this.locate(file), 'utf8');
		} catch (error) {
			throw unreadable(file, error);
		}
	}

	private hasContent(file: string, content: Buffer | null): boolean {
		let current: Buffer;
		try {
			current = readFileSync(this.locate(file));
		} catch (error) {
			return content === null && isMissing(error);
		}
		return content?.equals(current) ?? false;
	}

	private async putBack(originals: Map<string, Buffer | null>): Promise<void> {
		for (const [file, content] of originals) {
			// A write can fail and empty the file, so Sous writes only a file that the change damaged.
			if (this.hasContent(file, content)) continue;
			try {
				await restore(this.locate(file), content);
			} catch (error) {
				console.error(`Sous could not restore ${file} after a failed change:`, error);
				if (!this.notPutBack.has(file)) this.notPutBack.set(file, content);
			}
		}
		const recipes = new Set(
			originals
				.keys()
				.map((file) => recipeFileOf(file))
				.filter((file) => file !== null)
				.map((file) => recipePath(file))
		);
		const reads = Array.from(recipes, (path) => {
			this.index.delete(path);
			return this.indexFile(path);
		});
		// A recipe that Sous cannot read stays out of the index. The next read of it gives that error.
		await Promise.allSettled(reads);
	}

	private filesNotPutBack(): string[] {
		for (const [file, content] of this.notPutBack) {
			if (this.hasContent(file, content)) this.notPutBack.delete(file);
		}
		return this.notPutBack.keys().toArray();
	}

	// Commits the other person's pending changes first, so each commit keeps its real author.
	private async authorBoundary(author: Author): Promise<void> {
		const earlier = this.pending[0]?.author;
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

	// A change joins the pending commits of the same files, so that none of their messages is lost.
	private addPending(author: Author, paths: string[], messages: string[], isGrouped: boolean): Pending {
		const joined = this.pending.filter((each) => (isGrouped && each.isGrouped) || each.paths.some((path) => paths.includes(path)));
		const batch = {
			author,
			paths: [...new Set([...joined.flatMap((each) => each.paths), ...paths])],
			messages: [...new Set([...joined.flatMap((each) => each.messages), ...messages])],
			isGrouped,
			problem: joined.flatMap((each) => each.problem ?? []).at(0) ?? null
		};
		this.pending = [...this.pending.filter((each) => !joined.includes(each)), batch];
		return batch;
	}

	// Without a remote, a commit puts the change into the recipe repository.
	private noteCommitted(commit: Commit | null): void {
		if (!commit || !this.status.remote) return;
		for (const path of commit.paths) this.unpushed.add(path);
	}

	private async flushOrRetry(): Promise<void> {
		try {
			await this.flush();
		} catch {
			this.scheduleCommit();
		}
	}

	// Tries each commit and gives the errors. A failed commit stays pending and shows in syncStatus(); the change itself is on disk.
	private async commitBatches(batches: Pending[]): Promise<unknown[]> {
		const errors: unknown[] = [];
		for (const batch of batches) {
			try {
				this.noteCommitted(await this.repo.commit(batch.messages.join('; '), batch.author, batch.paths));
				this.pending = this.pending.filter((each) => each !== batch);
			} catch (error) {
				batch.problem = `Sous could not commit ${batch.paths.join(', ')}: ${messageFor(error)}`;
				console.error(batch.problem);
				errors.push(error);
			}
		}
		return errors;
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

	private async flushLocked(): Promise<void> {
		const errors = await this.commitBatches(this.pending);
		if (errors.length > 0) throw errors[0];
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

	private async readBytes(file: string): Promise<Buffer | null> {
		try {
			return await readFile(this.locate(file));
		} catch (error) {
			if (isMissing(error)) return null;
			throw unreadable(file, error);
		}
	}

	// The edits of one change. They keep the original of each file before they touch it.
	private fileEdit(originals: Map<string, Buffer | null>, messages: string[]): FileEdit {
		const keepOriginal = async (file: string) => {
			if (!originals.has(file)) originals.set(file, await this.readBytes(file));
		};
		const touch = async (file: string, message: string) => {
			await keepOriginal(file);
			messages.push(message);
			await mkdir(nodePath.dirname(this.locate(file)), { recursive: true });
			const attributes = LOG_FILES.includes(file) ? await this.attributesFor(file) : null;
			if (attributes === null) return;
			// In the same commit as the log, so that Git merges each version of the log with the rule.
			await keepOriginal(GIT_ATTRIBUTES);
			await writeFile(this.locate(GIT_ATTRIBUTES), attributes);
		};
		return {
			read: (file) => this.readData(file),
			exists: (file) => this.dataExists(file),
			write: async (file, content, message) => {
				await touch(file, message);
				await writeFile(this.locate(file), content);
			},
			append: async (file, content, message) => {
				await touch(file, message);
				await appendFile(this.locate(file), content);
			},
			remove: async (file, message) => {
				await touch(file, message);
				await rm(this.locate(file), { force: true });
			},
			rename: async (from, to, message) => {
				await touch(from, message);
				await touch(to, message);
				await rename(this.locate(from), this.locate(to));
			}
		};
	}

	// The one path of each recipe, photo and data change. If the edit fails, it puts every touched file back.
	private async changeLocked<T>(author: Author, policy: CommitPolicy, edit: (tx: FileEdit) => Promise<T>): Promise<T> {
		await this.authorBoundary(author);
		// Forgets the files that are correct again, so that this change does not make them look wrong.
		this.filesNotPutBack();
		const originals = new Map<string, Buffer | null>();
		const messages: string[] = [];
		let result: T;
		try {
			result = await this.editing.run(true, () => edit(this.fileEdit(originals, messages)));
		} catch (error) {
			await this.putBack(originals);
			throw error;
		}
		if (originals.size === 0) return result;
		const files = originals.keys().toArray();
		const batch = this.addPending(author, files, messages, policy !== 'own');
		// A recipe or photo change gives a file its whole content. A data change starts from the content that can be wrong.
		if (policy === 'own') for (const file of files) this.notPutBack.delete(file);
		const batches = { own: [batch], now: this.pending, later: [] }[policy];
		const errors = await this.commitBatches(batches);
		if (batches.length > 0 && errors.length === 0) this.scheduleSync();
		else this.scheduleCommit();
		return result;
	}

	async start(): Promise<void> {
		await this.repo.init();
		await this.locked(async () => {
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
		const pending = new Set([...this.unpushed, ...this.pending.flatMap((each) => each.paths)]);
		const files = this.filesNotPutBack();
		const restoreProblem = files.length > 0 ? `Sous could not put back ${files.join(', ')} after a failed change` : null;
		// A sync commits first, so a commit that fails is also the reason of the sync error.
		const commitProblems = this.pending.flatMap((each) => each.problem ?? []);
		const syncProblem = commitProblems.length > 0 ? commitProblems.join('; ') : this.status.lastError;
		const problems = [restoreProblem, syncProblem].filter((each) => each !== null);
		return { ...this.status, lastError: problems.length > 0 ? problems.join('; ') : null, pendingChanges: pending.size };
	}

	// Cheap enough to run after every pull.
	reindex(): Promise<void> {
		return this.locked(() => this.reindexLocked());
	}

	// path is the photo as named on disk; ext is only for format decisions.
	async findImage(path: string, siblings?: Set<string>): Promise<{ ext: ImageExtension; path: string; mtimeMs: number } | null> {
		const name = baseName(path);
		for (const extension of IMAGE_EXTENSIONS) {
			for (const candidate of [`${name}.${extension}`, `${name}.${extension.toUpperCase()}`]) {
				if (siblings && !siblings.has(candidate)) continue;
				const relative = nodePath.posix.join(folderOf(path), candidate);
				let info;
				try {
					info = await stat(this.locate(relative));
				} catch {
					// Not there: try the next name.
					continue;
				}
				if (info.isFile()) return { ext: extension, path: relative, mtimeMs: info.mtimeMs };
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
		return entry ? { text: await this.readRecipe(recipeFile(clean)), parsed: entry.parsed, summary: entry.summary } : null;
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
		return existsSync(this.locate(recipeFile(path)));
	}

	async save(
		path: string,
		text: string,
		author: Author,
		options: { previousPath?: string | null; message?: string | null } = {}
	): Promise<RecipeSummary> {
		const target = recipePath(path);
		const previous = options.previousPath ? recipePath(options.previousPath) : null;
		return this.locked(async () => {
			const targetFile = recipeFile(target);
			const isRenaming = previous !== null && previous !== target;
			if ((previous === null || isRenaming) && this.exists(target)) throw new StoreError(`A recipe called ${target} already exists`, 409);
			if (previous !== null && !this.exists(previous)) throw new StoreError(`${previous} does not exist`, 404);
			const verb = saveVerb(previous === null, isRenaming);
			const message = options.message ?? `${verb} ${target}`;
			await this.changeLocked(author, 'own', async (tx) => {
				await tx.write(targetFile, text.endsWith('\n') ? text : `${text}\n`, message);
				if (!isRenaming) return;
				const image = await this.findImage(previous);
				if (image) await tx.rename(image.path, `${target}${nodePath.posix.extname(image.path)}`, message);
				// The old recipe goes last, so that most failures leave it as it was.
				await tx.remove(recipeFile(previous), message);
				this.index.delete(previous);
			});
			return this.summaryOf(target);
		});
	}

	async delete(path: string, author: Author): Promise<void> {
		const clean = recipePath(path);
		await this.locked(async () => {
			if (!this.exists(clean)) throw new StoreError(`${clean} does not exist`, 404);
			const message = `Delete ${clean}`;
			await this.changeLocked(author, 'own', async (tx) => {
				await tx.remove(recipeFile(clean), message);
				const image = await this.findImage(clean);
				if (image) await tx.remove(image.path, message);
				this.index.delete(clean);
			});
		});
	}

	async saveImage(path: string, data: Uint8Array, extension: ImageExtension, author: Author): Promise<RecipeSummary> {
		const clean = recipePath(path);
		return this.locked(async () => {
			if (!this.exists(clean)) throw new StoreError(`${clean} does not exist`, 404);
			const file = `${clean}.${extension}`;
			const message = `Update photo of ${clean}`;
			await this.changeLocked(author, 'own', async (tx) => {
				const existing = await this.findImage(clean);
				await tx.write(file, data, message);
				if (existing && existing.path !== file) await tx.remove(existing.path, message);
			});
			return this.summaryOf(clean);
		});
	}

	async history(path: string): Promise<LogEntry[]> {
		return this.repo.log(recipeFile(path));
	}

	async revision(path: string, hash: string): Promise<string> {
		return this.repo.show(hash, recipeFile(path));
	}

	// The text of a data file, or an empty text if the file does not exist. Throws if Sous cannot read the file.
	async readData(file: string): Promise<string> {
		const content = await this.readBytes(file);
		return content?.toString('utf8') ?? '';
	}

	// Null if the photo does not exist.
	readPhoto(file: string): Promise<Buffer | null> {
		return this.readBytes(file);
	}

	// The names in a folder of data files. Empty if the folder does not exist.
	async dataFileNames(folder: string): Promise<string[]> {
		try {
			return await readdir(this.locate(folder));
		} catch (error) {
			if (isMissing(error)) return [];
			throw unreadable(folder, error);
		}
	}

	dataExists(file: string): boolean {
		return existsSync(this.locate(file));
	}

	// Runs a whole read-modify-write under the store lock and puts every touched file back if it fails.
	// The edit must not start another change: Sous refuses that change.
	update<T>(author: Author, edit: (tx: DataEdit) => Promise<T>, mode: 'now' | 'later' = 'later'): Promise<T> {
		return this.locked(() => this.changeLocked(author, mode, edit));
	}

	async flush(): Promise<void> {
		clearTimeout(this.commitTimer);
		await this.locked(() => this.flushLocked());
		this.scheduleSync();
	}

	async syncNow(): Promise<SyncStatus> {
		if (!this.status.remote) return this.syncStatus();
		this.status.syncing = true;
		try {
			await this.locked(async () => {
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
