<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import { Button } from '@ui-sdk/svelte/button';
	import {
		Combobox,
		ComboboxContent,
		ComboboxEmpty,
		ComboboxInput,
		ComboboxItem,
		ComboboxLabel,
		ComboboxList
	} from '@ui-sdk/svelte/combobox';
	import { Field, FieldDescription, FieldError, FieldLabel } from '@ui-sdk/svelte/field';
	import {
		FileInput,
		FileInputItem,
		FileInputItemRemove,
		FileInputList,
		FileInputTrigger,
		formatFileSize,
		type FileRejection
	} from '@ui-sdk/svelte/file-input';
	import { Input } from '@ui-sdk/svelte/input';
	import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/svelte/tabs';
	import { Textarea } from '@ui-sdk/svelte/textarea';
	import { toast } from '@ui-sdk/svelte/toast';
	import { Toolbar, ToolbarButton, ToolbarSeparator } from '@ui-sdk/svelte/toolbar';
	import type { ParsedRecipe, RecipeSummary } from '../cooklang/types';
	import { api, ApiError, errorMessage, recipeUrl } from '../ui/api';
	import { insertSnippet, type SnippetKind } from '../ui/editor';
	import { navigate } from '../ui/kit';
	import {
		cleanFolder,
		errorField,
		frontMatterTitle,
		isSaveShortcut,
		joinPath,
		PHOTO_TYPES,
		photoUrl,
		PREVIEW_DELAY,
		rejectionMessage,
		renamedNotice,
		saveRequest,
		setFrontMatterTitle,
		splitPath,
		type ErrorField
	} from '../ui/recipe-editor';
	import { resizeImage } from '../ui/resize';
	import ConfirmDialog, { createConfirmDialog } from './ConfirmDialog.svelte';
	import PageHeader from './PageHeader.svelte';
	import RecipeBody from './RecipeBody.svelte';
	import RecipeImage from './RecipeImage.svelte';
	import RecipeMeta from './RecipeMeta.svelte';

	interface Props {
		path: string | null;
		text: string;
		folders: string[];
		maxImageBytes: number;
		parsed?: ParsedRecipe | null;
		image?: string | null;
		warnings?: string[];
		imageUrl?: string | null;
		startDirty?: boolean;
		onSaved?: (summary: RecipeSummary) => void;
	}

	let {
		path,
		text: initialText,
		folders,
		maxImageBytes,
		parsed: initialParsed = null,
		image = null,
		warnings = [],
		imageUrl = null,
		startDirty = false,
		onSaved
	}: Props = $props();

	const start = untrack(() => ({
		text: initialText,
		parsed: initialParsed,
		imageUrl,
		...(path === null ? { folder: '', name: '' } : splitPath(path))
	}));
	const isNew = $derived(path === null);

	let text = $state(start.text);
	let title = $state(frontMatterTitle(start.text) ?? '');
	let name = $state(start.name);
	let folder = $state<string | null>(start.folder || null);
	let folderQuery = $state(start.folder);
	let message = $state('');
	let photos = $state<File[]>([]);
	let remotePhoto = $state(start.imageUrl);
	let view = $state<string | null>('edit');

	let preview = $state<ParsedRecipe | null>(start.parsed);
	let previewError = $state('');
	let errors = $state<Partial<Record<ErrorField | 'photo', string>>>({});
	let saving = $state(false);
	let leaving = false;
	const confirmLeave = createConfirmDialog();
	let editorArea: HTMLDivElement | undefined = $state();

	const folderValue = $derived(cleanFolder(folderQuery || folder || ''));
	const dirty = $derived(
		startDirty || text !== start.text || photos.length > 0 || (!isNew && (name.trim() !== start.name || folderValue !== start.folder))
	);
	const pageTitle = $derived(isNew ? 'New recipe' : `Edit ${frontMatterTitle(start.text) ?? start.name}`);

	let previewTimer: ReturnType<typeof setTimeout> | undefined;
	let previewRun = 0;

	async function updatePreview(source: string) {
		const run = ++previewRun;
		try {
			const result = await api<ParsedRecipe>('/api/preview', { json: { text: source } });
			if (run !== previewRun) return;
			preview = result;
			previewError = '';
		} catch (error) {
			if (run === previewRun) previewError = `The preview couldn’t be updated: ${errorMessage(error)}`;
		}
	}

	function schedulePreview() {
		clearTimeout(previewTimer);
		const source = text;
		previewTimer = setTimeout(() => void updatePreview(source), PREVIEW_DELAY);
	}

	onMount(() => {
		if (!start.parsed) void updatePreview(text);
		return () => clearTimeout(previewTimer);
	});

	function changeText(value: string) {
		text = value;
		title = frontMatterTitle(value) ?? '';
		delete errors.text;
		schedulePreview();
	}

	function changeTitle(value: string) {
		title = value;
		text = setFrontMatterTitle(text, value);
		delete errors.title;
		schedulePreview();
	}

	function textarea(): HTMLTextAreaElement | null {
		return editorArea?.querySelector('textarea') ?? null;
	}

	async function insert(kind: SnippetKind) {
		const field = textarea();
		const at = field ? [field.selectionStart, field.selectionEnd] : [text.length, text.length];
		const edit = insertSnippet(text, at[0], at[1], kind);
		changeText(edit.text);
		await tick();
		field?.focus();
		field?.setSelectionRange(edit.selectionStart, edit.selectionEnd);
	}

	const snippets: { kind: SnippetKind; label: string }[] = [
		{ kind: 'ingredient', label: 'Ingredient' },
		{ kind: 'cookware', label: 'Cookware' },
		{ kind: 'timer', label: 'Timer' }
	];
	const blocks: { kind: SnippetKind; label: string }[] = [
		{ kind: 'section', label: 'Section' },
		{ kind: 'note', label: 'Note' }
	];

	function rejectPhoto(rejected: FileRejection[]) {
		const first = rejected[0];
		if (first) errors.photo = rejectionMessage(first.reasons, maxImageBytes);
	}

	function choosePhotos(value: File[]) {
		photos = value;
		delete errors.photo;
	}

	const previewSource = (file: File) => (img: HTMLImageElement) => {
		const url = URL.createObjectURL(file);
		img.src = url;
		return () => URL.revokeObjectURL(url);
	};

	async function savePhoto(target: string): Promise<string | null> {
		try {
			const [file] = photos;
			if (file) {
				const body = await resizeImage(file);
				await api(photoUrl(target), { method: 'PUT', body, headers: { 'content-type': body.type || 'application/octet-stream' } });
			} else if (remotePhoto) {
				await api(photoUrl(target), { json: { url: remotePhoto } });
			}
			return null;
		} catch (error) {
			return errorMessage(error);
		}
	}

	async function save() {
		if (saving) return;
		errors = {};
		if (!text.trim()) {
			errors.text = 'Write the recipe before saving it.';
			return;
		}
		if (!isNew && !name.trim()) {
			errors.name = 'Give the recipe a name.';
			return;
		}
		const request = saveRequest({ path, text, title, folder: folderValue, name, message });
		saving = true;
		let summary: RecipeSummary;
		try {
			summary = await api<RecipeSummary>(request.url, { method: request.method, json: request.json });
		} catch (error) {
			saving = false;
			const status = error instanceof ApiError ? error.status : 0;
			const field = errorField(status, { isNew, renaming: 'path' in request.json, hasFolder: folderValue !== '' });
			errors[field] = errorMessage(error);
			return;
		}
		const photoProblem = await savePhoto(summary.path);
		leaving = true;
		onSaved?.(summary);
		const renamed = isNew ? renamedNotice(summary.path, title) : null;
		if (photoProblem) toast.warning(`Saved ${summary.title}, but not its photo`, { description: renamed ? `${renamed} ${photoProblem}` : photoProblem });
		else if (renamed) toast.info(`Saved ${summary.title}`, { description: renamed });
		else toast.success(`Saved ${summary.title}`);
		await navigate(recipeUrl(summary.path));
	}

	function submit(event: SubmitEvent) {
		event.preventDefault();
		void save();
	}

	function keydown(event: KeyboardEvent) {
		if (!isSaveShortcut(event)) return;
		event.preventDefault();
		void save();
	}

	function beforeUnload(event: BeforeUnloadEvent) {
		if (!dirty || leaving) return;
		event.preventDefault();
		event.returnValue = '';
	}

	beforeNavigate((navigation) => {
		if (!dirty || leaving || navigation.type === 'leave' || !navigation.to) return;
		const to = navigation.to.url;
		navigation.cancel();
		void (async () => {
			const yes = await confirmLeave({
				title: 'Leave without saving?',
				description: 'Your changes to this recipe haven’t been saved and will be lost.',
				confirmLabel: 'Discard changes',
				cancelLabel: 'Keep editing',
				agentConfirm: 'Leaves the editor and throws away the unsaved changes'
			});
			if (!yes) return;
			leaving = true;
			await navigate(to);
		})();
	});
</script>

<svelte:window onkeydown={keydown} onbeforeunload={beforeUnload} />

<PageHeader title={pageTitle}>
	{#snippet actions()}
		<Button>
			{#snippet render({ props })}
				<a {...props} href={path ? recipeUrl(path) : '/'}>Cancel</a>
			{/snippet}
		</Button>
		<Button data-variant="solid" onclick={save} disabled={saving} aria-keyshortcuts="Control+S Meta+S">
			{saving ? 'Saving…' : 'Save recipe'}
		</Button>
	{/snippet}
</PageHeader>

{#if warnings.length}
	<div class="notice" role="note" aria-label="Import warnings">
		<p class="notice-title">Check these parts of the imported recipe</p>
		<ul>
			{#each warnings as warning, i (i)}
				<li>{warning}</li>
			{/each}
		</ul>
	</div>
{/if}

{#if errors.form}
	<p class="form-error" role="alert">{errors.form}</p>
{/if}

<form class="details" onsubmit={submit} novalidate>
	{#if isNew}
		<Field invalid={errors.title ? true : undefined}>
			<FieldLabel>Title</FieldLabel>
			<Input value={title} onValueChange={changeTitle} placeholder="Grandma’s apple pie" autocomplete="off" />
			<FieldDescription>Also names the file. Kept in sync with the title in the recipe text.</FieldDescription>
			{#if errors.title}<FieldError match>{errors.title}</FieldError>{/if}
		</Field>
	{:else}
		<Field invalid={errors.name ? true : undefined}>
			<FieldLabel>Name</FieldLabel>
			<Input bind:value={name} onValueChange={() => delete errors.name} autocomplete="off" />
			<FieldDescription>The file name. Change it to rename the recipe.</FieldDescription>
			{#if errors.name}<FieldError match>{errors.name}</FieldError>{/if}
		</Field>
	{/if}

	<div class="field">
		<Combobox allowCustomValue bind:value={folder} bind:query={folderQuery}>
			<ComboboxLabel>Folder</ComboboxLabel>
			<ComboboxInput placeholder="No folder" />
			<ComboboxContent>
				<ComboboxEmpty>
					{#snippet children(state)}
						{#if state.empty}New folder “{state.query}”{/if}
					{/snippet}
				</ComboboxEmpty>
				<ComboboxList>
					{#each folders as option (option)}
						<ComboboxItem value={option}>{option}</ComboboxItem>
					{/each}
				</ComboboxList>
			</ComboboxContent>
		</Combobox>
		<p class="hint">Pick a folder or type a new one. Leave it empty for the top level.</p>
		{#if errors.folder}<p class="field-error" role="alert">{errors.folder}</p>{/if}
	</div>

	<Field invalid={errors.photo ? true : undefined}>
		<FieldLabel>Photo</FieldLabel>
		<div class="photo">
			{#if photos.length === 0}
				<div class="current-photo">
					<RecipeImage src={image} alt="" />
				</div>
			{/if}
			<FileInput accept={PHOTO_TYPES} maxSize={maxImageBytes} value={photos} onValueChange={choosePhotos} onReject={rejectPhoto}>
				<FileInputList aria-label="New photo">
					<FileInputItem>
						{#snippet children({ file })}
							<img class="chosen" {@attach previewSource(file)} alt="" />
							<span class="file-name">{file.name}</span>
							<span class="hint">{formatFileSize(file.size)}</span>
							<FileInputItemRemove>Remove</FileInputItemRemove>
						{/snippet}
					</FileInputItem>
				</FileInputList>
				<FileInputTrigger>{photos.length || image ? 'Replace photo' : 'Choose a photo'}</FileInputTrigger>
			</FileInput>
		</div>
		<FieldDescription>JPEG, PNG, WebP or HEIC up to {formatFileSize(maxImageBytes)}. Large photos are scaled to 2000 px.</FieldDescription>
		{#if errors.photo}<FieldError match>{errors.photo}</FieldError>{/if}
	</Field>
	{#if remotePhoto && photos.length === 0}
		<div class="remote-photo">
			<p>The photo from the imported page is saved with the recipe.</p>
			<Button onclick={() => (remotePhoto = null)}>Skip the imported photo</Button>
		</div>
	{/if}

	<Field>
		<FieldLabel>Commit message</FieldLabel>
		<Input bind:value={message} placeholder={isNew ? 'Add recipe' : 'Update recipe'} autocomplete="off" />
		<FieldDescription>Optional. Describes this change in the recipe’s history.</FieldDescription>
	</Field>
</form>

<Tabs class="workspace" bind:value={view}>
	<TabsList class="views" aria-label="Editor view">
		<TabsTab value="edit">Edit</TabsTab>
		<TabsTab value="preview">Preview</TabsTab>
	</TabsList>
	<TabsPanel value="edit" keepMounted class="pane">
		<Toolbar aria-label="Insert Cooklang" class="snippets">
			{#each snippets as snippet (snippet.kind)}
				<ToolbarButton onclick={() => insert(snippet.kind)}>{snippet.label}</ToolbarButton>
			{/each}
			<ToolbarSeparator />
			{#each blocks as snippet (snippet.kind)}
				<ToolbarButton onclick={() => insert(snippet.kind)}>{snippet.label}</ToolbarButton>
			{/each}
		</Toolbar>
		<div class="source" bind:this={editorArea}>
			<Field invalid={errors.text ? true : undefined}>
				<FieldLabel>Cooklang</FieldLabel>
				<Textarea value={text} onValueChange={changeText} spellcheck="false" rows={24} />
				{#if errors.text}<FieldError match>{errors.text}</FieldError>{/if}
			</Field>
		</div>
	</TabsPanel>
	<TabsPanel value="preview" keepMounted class="pane">
		<section class="preview" aria-label="Preview">
			{#if previewError}
				<p class="field-error" role="status">{previewError}</p>
			{/if}
			{#if preview}
				<p class="preview-title">{preview.meta.title ?? (title || 'Untitled recipe')}</p>
				<RecipeMeta recipe={preview} />
				<RecipeBody recipe={preview} />
			{:else if !previewError}
				<p class="hint">Loading the preview…</p>
			{/if}
		</section>
	</TabsPanel>
</Tabs>

<ConfirmDialog ask={confirmLeave} />

<style>
	.notice {
		margin-bottom: 1.25rem;
		padding: 0.75rem 1rem;
		border: 1px solid var(--ui-border);
		border-radius: calc(var(--ui-radius) * 2);
		background: var(--sous-accent-soft);
	}

	.notice-title {
		font-weight: 600;
		color: var(--sous-warning);
	}

	.notice ul {
		margin: 0.25rem 0 0;
		padding-inline-start: 1.25rem;
	}

	.form-error,
	.field-error {
		color: var(--ui-destructive);
		font-size: 0.875rem;
	}

	.form-error {
		margin-bottom: 1rem;
	}

	.details {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
		gap: 1rem 1.5rem;
		margin-bottom: 1.5rem;
		align-items: start;
	}

	.field {
		display: grid;
		gap: 0.375rem;
	}

	.hint {
		color: var(--ui-muted-foreground);
		font-size: 0.875rem;
	}

	.photo {
		display: flex;
		gap: 0.75rem;
		align-items: center;
		flex-wrap: wrap;
	}

	.current-photo {
		width: 6rem;
	}

	.chosen {
		width: 6rem;
		aspect-ratio: 4 / 3;
		object-fit: cover;
		border-radius: var(--ui-radius);
	}

	.photo :global([data-slot='file-input-item']) {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		margin-bottom: 0.5rem;
	}

	.file-name {
		overflow-wrap: anywhere;
	}

	.remote-photo {
		display: grid;
		gap: 0.5rem;
		justify-items: start;
		font-size: 0.875rem;
	}

	:global(.workspace) {
		display: grid;
		gap: 1rem;
	}

	:global(.workspace .views) {
		display: none;
	}

	:global(.workspace .snippets) {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem;
		margin-bottom: 0.5rem;
	}

	.source :global(textarea) {
		width: 100%;
		min-height: 28rem;
		font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
		font-size: 0.9375rem;
		line-height: 1.55;
		tab-size: 4;
	}

	.preview {
		padding: 1rem 1.25rem;
		border: 1px solid var(--ui-border);
		border-radius: calc(var(--ui-radius) * 2);
		display: grid;
		gap: 1rem;
	}

	.preview-title {
		font-family: var(--sous-font-display);
		font-size: 1.5rem;
		font-weight: 600;
	}

	@media (min-width: 40.0625rem) {
		:global(.workspace) {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
			align-items: start;
		}

		:global(.workspace > .pane[hidden]) {
			display: block;
		}

		.preview {
			position: sticky;
			top: 1rem;
			max-height: calc(100vh - 2rem);
			overflow: auto;
		}

		:global(.workspace .preview .recipe-body) {
			grid-template-columns: 1fr;
		}
	}

	@media (max-width: 40rem) {
		:global(.workspace .views) {
			display: flex;
		}

		.source :global(textarea) {
			min-height: 60vh;
		}
	}
</style>
