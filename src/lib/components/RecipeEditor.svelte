<script lang="ts">
	import { untrack } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import { Button } from '@ui-sdk/svelte/button';
	import { Field, FieldDescription, FieldError, FieldLabel } from '@ui-sdk/svelte/field';
	import { Input } from '@ui-sdk/svelte/input';
	import { toast } from '@ui-sdk/svelte/toast';
	import type { ParsedRecipe, RecipeSummary } from '../cooklang/types';
	import { api, ApiError, errorMessage, recipeUrl } from '../ui/api';
	import { inBackground } from '../ui/background';
	import { navigate } from '../ui/kit';
	import {
		cleanFolder,
		errorField,
		frontMatterTitle,
		isSaveShortcut,
		renamedNotice,
		saveRequest,
		savePhoto,
		setFrontMatterTitle,
		splitPath,
		type ErrorField
	} from '../ui/recipe-editor';
	import ConfirmDialog from './ConfirmDialog.svelte';
	import { createConfirmDialog } from './confirm-dialog.svelte';
	import CooklangWorkspace from './CooklangWorkspace.svelte';
	import CreatableCombobox from './CreatableCombobox.svelte';
	import PageHeader from './PageHeader.svelte';
	import PhotoField from './PhotoField.svelte';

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
		parsed = null,
		image = null,
		warnings = [],
		imageUrl = null,
		startDirty = false,
		onSaved
	}: Props = $props();

	const start = untrack(() => {
		return {
			text: initialText,
			imageUrl,
			...(path === null ? { folder: '', name: '' } : splitPath(path))
		};
	});
	const isNew = $derived(path === null);

	let text = $state(start.text);
	let title = $state(frontMatterTitle(start.text) ?? '');
	let name = $state(start.name);
	let folder = $state<string | null>(start.folder || null);
	let folderQuery = $state(start.folder);
	let message = $state('');
	let photos = $state<File[]>([]);
	let remotePhoto = $state(start.imageUrl);

	let errors = $state<Partial<Record<ErrorField | 'photo', string>>>({});
	let isSaving = $state(false);
	let isLeaving = false;
	const confirmLeave = createConfirmDialog();

	const folderValue = $derived(cleanFolder(folderQuery === '' ? (folder ?? '') : folderQuery));
	const isDirty = $derived(
		startDirty || text !== start.text || photos.length > 0 || (!isNew && (name.trim() !== start.name || folderValue !== start.folder))
	);
	const pageTitle = $derived(isNew ? 'New recipe' : `Edit ${frontMatterTitle(start.text) ?? start.name}`);

	function changeText(value: string) {
		text = value;
		title = frontMatterTitle(value) ?? '';
		delete errors.text;
	}

	function changeTitle(value: string) {
		title = value;
		text = setFrontMatterTitle(text, value);
		delete errors.title;
	}

	async function save() {
		if (isSaving) return;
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
		isSaving = true;
		let summary: RecipeSummary;
		try {
			summary = await api<RecipeSummary>(request.url, { method: request.method, json: request.json });
		} catch (error) {
			isSaving = false;
			const status = error instanceof ApiError ? error.status : 0;
			const field = errorField(status, { isNew, renaming: 'path' in request.json, hasFolder: folderValue !== '' });
			errors[field] = errorMessage(error);
			return;
		}
		const photoProblem = await savePhoto(summary.path, photos[0], remotePhoto);
		isLeaving = true;
		onSaved?.(summary);
		const renamed = isNew ? renamedNotice(summary.path, title) : null;
		if (photoProblem)
			toast.warning(`Saved ${summary.title}, but not its photo`, { description: renamed ? `${renamed} ${photoProblem}` : photoProblem });
		else if (renamed) toast.info(`Saved ${summary.title}`, { description: renamed });
		else toast.success(`Saved ${summary.title}`);
		await navigate(recipeUrl(summary.path));
	}

	function submit(event: SubmitEvent) {
		event.preventDefault();
		inBackground(save(), 'Couldn’t save the recipe');
	}

	function keydown(event: KeyboardEvent) {
		if (!isSaveShortcut(event)) return;
		event.preventDefault();
		inBackground(save(), 'Couldn’t save the recipe');
	}

	function beforeUnload(event: BeforeUnloadEvent) {
		if (!isDirty || isLeaving) return;
		event.preventDefault();
		// eslint-disable-next-line @typescript-eslint/no-deprecated -- Chrome before 119 shows the prompt only when returnValue is set
		event.returnValue = '';
	}

	async function leave(to: URL) {
		const isConfirmed = await confirmLeave({
			title: 'Leave without saving?',
			description: 'Your changes to this recipe haven’t been saved and will be lost.',
			confirmLabel: 'Discard changes',
			cancelLabel: 'Keep editing',
			agentConfirm: 'Leaves the editor and throws away the unsaved changes'
		});
		if (!isConfirmed) return;
		isLeaving = true;
		await navigate(to);
	}

	beforeNavigate((navigation) => {
		if (!isDirty || isLeaving || navigation.type === 'leave' || !navigation.to) return;
		const to = navigation.to.url;
		navigation.cancel();
		inBackground(leave(to), 'Couldn’t leave the editor');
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
		<Button data-variant="solid" onclick={save} disabled={isSaving} aria-keyshortcuts="Control+S Meta+S">
			{isSaving ? 'Saving…' : 'Save recipe'}
		</Button>
	{/snippet}
</PageHeader>

{#if warnings.length > 0}
	<div class="notice" role="note" aria-label="Import warnings">
		<p class="notice-title">Check these parts of the imported recipe</p>
		<ul>
			{#each warnings as warning, index (index)}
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
		<Field {...errors.title ? { invalid: true } : {}}>
			<FieldLabel>Title</FieldLabel>
			<Input value={title} onValueChange={changeTitle} placeholder="Grandma’s apple pie" autocomplete="off" />
			<FieldDescription>Also names the file. Kept in sync with the title in the recipe text.</FieldDescription>
			{#if errors.title}<FieldError match>{errors.title}</FieldError>{/if}
		</Field>
	{:else}
		<Field {...errors.name ? { invalid: true } : {}}>
			<FieldLabel>Name</FieldLabel>
			<Input bind:value={name} onValueChange={() => delete errors.name} autocomplete="off" />
			<FieldDescription>The file name. Change it to rename the recipe.</FieldDescription>
			{#if errors.name}<FieldError match>{errors.name}</FieldError>{/if}
		</Field>
	{/if}

	<div class="field">
		<CreatableCombobox
			label="Folder"
			placeholder="No folder"
			noun="folder"
			options={folders}
			bind:value={folder}
			bind:query={folderQuery}
		/>
		<p class="hint">Pick a folder or type a new one. Leave it empty for the top level.</p>
		{#if errors.folder}<p class="field-error" role="alert">{errors.folder}</p>{/if}
	</div>

	<PhotoField {image} {maxImageBytes} bind:photos bind:remotePhoto bind:error={errors.photo} />

	<Field>
		<FieldLabel>Commit message</FieldLabel>
		<Input bind:value={message} placeholder={isNew ? 'Add recipe' : 'Update recipe'} autocomplete="off" />
		<FieldDescription>Optional. Describes this change in the recipe’s history.</FieldDescription>
	</Field>
</form>

<CooklangWorkspace {text} {title} {parsed} error={errors.text} onTextChange={changeText} />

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
</style>
