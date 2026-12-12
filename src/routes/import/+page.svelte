<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { Button } from '@ui-sdk/svelte/button';
	import { Field, FieldDescription, FieldError, FieldLabel } from '@ui-sdk/svelte/field';
	import {
		FileInput,
		FileInputDropzone,
		FileInputItem,
		FileInputItemRemove,
		FileInputList,
		FileInputTrigger
	} from '@ui-sdk/svelte/file-input';
	import type { FileRejection } from '@ui-sdk/svelte/file-input';
	import { Input } from '@ui-sdk/svelte/input';
	import { Progress, ProgressIndicator, ProgressLabel, ProgressTrack } from '@ui-sdk/svelte/progress';
	import { Switch, SwitchThumb } from '@ui-sdk/svelte/switch';
	import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/svelte/tabs';
	import { Textarea } from '@ui-sdk/svelte/textarea';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import { api, errorMessage } from '#lib/ui/api.ts';
	import {
		bookmarklet,
		importErrorTitle,
		isAbort,
		isWebAddress,
		MAX_IMPORT_PHOTOS,
		MAX_NOTE_LENGTH,
		photoCountText,
		photoForm,
		storeDraft,
		withSignal,
		type Draft,
		type ImportSource
	} from '#lib/ui/import.ts';
	import { navigate } from '#lib/ui/kit.ts';
	import { PHOTO_TYPES } from '#lib/ui/recipe-editor.ts';
	import { resizeImage } from '#lib/ui/resize.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let tab = $state<ImportSource>('web');
	// Shared addresses are in the server-rendered input, before the import starts on mount.
	let address = $state(untrack(() => data.sharedUrl ?? ''));
	let isUseAi = $state(false);
	let text = $state('');
	let photos = $state<File[]>([]);
	let note = $state('');
	let addressError = $state<string | null>(null);
	let textError = $state<string | null>(null);
	let photoProblem = $state<string | null>(null);
	let failure = $state<{ title: string; message: string } | null>(null);
	let controller = $state<AbortController | null>(null);
	let isFromShare = false;
	const busy = $derived(controller !== null);

	onMount(() => {
		if (!data.sharedUrl) {
			return;
		}

		isFromShare = true;
		void importPage();
	});

	async function openDraft(draft: Draft, signal: AbortSignal) {
		if (signal.aborted) return;
		if (!storeDraft(sessionStorage, draft)) {
			failure = {
				title: 'Couldn’t open the draft',
				message: 'This browser won’t keep the imported recipe. Allow site storage and try again.'
			};
			return;
		}
		await navigate('/new?draft=1', { replace: isFromShare });
	}

	async function run(request: (signal: AbortSignal) => Promise<Draft>) {
		const current = new AbortController();
		controller = current;
		failure = null;
		try {
			await openDraft(await request(current.signal), current.signal);
		} catch (error) {
			if (!isAbort(error) && !current.signal.aborted) failure = { title: importErrorTitle(error), message: errorMessage(error) };
		} finally {
			if (controller === current) controller = null;
		}
	}

	function cancel() {
		controller?.abort();
		controller = null;
	}

	function importPage() {
		if (!isWebAddress(address)) {
			addressError = 'Enter a web address that starts with http:// or https://';
			return;
		}
		addressError = null;
		const json = data.aiEnabled ? { url: address.trim(), ai: isUseAi } : { url: address.trim() };
		return run((signal) => api<Draft>('/api/import', { json, fetch: withSignal(signal) }));
	}

	function importText() {
		if (!text.trim()) {
			textError = 'Paste the recipe first';
			return;
		}
		textError = null;
		return run((signal) => api<Draft>('/api/import', { json: { text }, fetch: withSignal(signal) }));
	}

	function importPhotos() {
		if (photos.length === 0) {
			photoProblem = 'Choose at least one photo';
			return;
		}
		photoProblem = null;
		const chosen = photos;
		return run(async (signal) => {
			const resized = [];
			for (const photo of chosen) {
				const blob = await resizeImage(photo);
				signal.throwIfAborted();
				resized.push(blob);
			}
			return api<Draft>('/api/import', { body: photoForm(resized, note), fetch: withSignal(signal) });
		});
	}

	function submit(event: SubmitEvent, action: () => unknown) {
		event.preventDefault();
		if (!busy) void action();
	}

	function choosePhotos(next: File[]) {
		photos = next;
		if (next.length > 0) photoProblem = null;
	}

	function rejectPhotos(rejected: FileRejection[]) {
		const isTooMany = rejected.some((entry) => entry.reasons.includes('too-many-files'));
		const names = rejected.map((entry) => entry.file.name).join(', ');
		photoProblem = isTooMany
			? `Add at most ${String(MAX_IMPORT_PHOTOS)} photos. Left out: ${names}`
			: `Only JPEG, PNG, WebP or HEIC photos can be imported. Left out: ${names}`;
	}
</script>

<PageHeader
	title="Import a recipe"
	description="Bring in a recipe from a web page, pasted text or photos. You can check it in the editor before it’s saved."
/>

<div class="import">
	<Tabs bind:value={() => tab, (next: ImportSource | null) => (tab = next ?? 'web')}>
		<TabsList aria-label="Import from">
			<TabsTab value="web" disabled={busy}>Web page</TabsTab>
			<TabsTab value="text" disabled={busy}>Text</TabsTab>
			<TabsTab value="photos" disabled={busy}>Photos</TabsTab>
		</TabsList>

		<TabsPanel value="web">
			<form
				novalidate
				onsubmit={(event) => {
					submit(event, importPage);
				}}
			>
				<Field disabled={busy} invalid={addressError ? true : undefined}>
					<FieldLabel>Web address</FieldLabel>
					<Input type="url" inputmode="url" placeholder="https://" bind:value={address} onValueChange={() => (addressError = null)} />
					{#if addressError}
						<FieldError match>{addressError}</FieldError>
					{/if}
				</Field>
				{#if data.aiEnabled}
					<Field class="switch-field" disabled={busy}>
						<div>
							<FieldLabel>Use AI</FieldLabel>
							<FieldDescription>
								Without it, the page’s structured recipe data is used, and AI only reads pages that have none.
							</FieldDescription>
						</div>
						<Switch bind:checked={isUseAi}>
							<SwitchThumb />
						</Switch>
					</Field>
				{:else}
					<p class="help">Sous reads the recipe data that most recipe sites include. Pages without it need AI, which isn’t set up here.</p>
				{/if}
				<div class="actions">
					<Button type="submit" data-variant="solid" disabled={busy}>Import page</Button>
				</div>
			</form>
		</TabsPanel>

		<TabsPanel value="text">
			{#if data.aiEnabled}
				<form
					novalidate
					onsubmit={(event) => {
						submit(event, importText);
					}}
				>
					<Field disabled={busy} invalid={textError ? true : undefined}>
						<FieldLabel>Recipe text</FieldLabel>
						<Textarea rows={12} bind:value={text} onValueChange={() => (textError = null)} />
						<FieldDescription>Paste a recipe from an email, a note or a message. AI turns it into Cooklang.</FieldDescription>
						{#if textError}
							<FieldError match>{textError}</FieldError>
						{/if}
					</Field>
					<div class="actions">
						<Button type="submit" data-variant="solid" disabled={busy}>Import text</Button>
					</div>
				</form>
			{:else}
				<p class="help">
					Turning pasted text into a recipe needs AI, which isn’t set up here. Set LLM_MODEL on the server to use it, or write the recipe in
					the editor.
				</p>
			{/if}
		</TabsPanel>

		<TabsPanel value="photos">
			{#if data.aiEnabled}
				<form
					novalidate
					onsubmit={(event) => {
						submit(event, importPhotos);
					}}
				>
					<Field disabled={busy} invalid={photoProblem ? true : undefined}>
						<FieldLabel>Recipe photos</FieldLabel>
						<FileInput
							multiple
							accept={PHOTO_TYPES}
							maxFiles={MAX_IMPORT_PHOTOS}
							disabled={busy}
							value={photos}
							onValueChange={choosePhotos}
							onReject={rejectPhotos}
						>
							<FileInputDropzone class="dropzone">
								<p>Drop photos of a cookbook page or a recipe card here, in order.</p>
								<FileInputTrigger>Choose photos</FileInputTrigger>
							</FileInputDropzone>
							<FileInputList aria-label="Chosen photos" class="photo-list">
								<FileInputItem>
									{#snippet children({ file })}
										<span>{file.name}</span>
										<FileInputItemRemove>Remove</FileInputItemRemove>
									{/snippet}
								</FileInputItem>
							</FileInputList>
						</FileInput>
						<FieldDescription>{photoCountText(photos.length)}. Large photos are made smaller before they’re sent.</FieldDescription>
						{#if photoProblem}
							<FieldError match>{photoProblem}</FieldError>
						{/if}
					</Field>
					<Field disabled={busy}>
						<FieldLabel>Note for the AI</FieldLabel>
						<Textarea rows={2} maxlength={MAX_NOTE_LENGTH} bind:value={note} />
						<FieldDescription>Optional, like “serves 4” or “only the soup on the left page”.</FieldDescription>
					</Field>
					<div class="actions">
						<Button type="submit" data-variant="solid" disabled={busy}>Import photos</Button>
					</div>
				</form>
			{:else}
				<p class="help">
					Reading photos needs an AI model that understands images, which isn’t set up here. Set LLM_MODEL (or LLM_VISION_MODEL) on the
					server to use it.
				</p>
			{/if}
		</TabsPanel>
	</Tabs>

	{#if busy}
		<div class="progress" role="group" aria-label="Import progress">
			<Progress value={null}>
				<ProgressLabel>Importing…</ProgressLabel>
				<ProgressTrack>
					<ProgressIndicator />
				</ProgressTrack>
			</Progress>
			<Button onclick={cancel}>Cancel import</Button>
		</div>
	{/if}

	{#if failure}
		<div class="failure" role="alert">
			<h2>{failure.title}</h2>
			<p>{failure.message}</p>
		</div>
	{/if}

	<section class="bookmarklet" aria-labelledby="bookmarklet-heading">
		<h2 id="bookmarklet-heading">Import from any page</h2>
		<p>
			Drag this link to your bookmarks bar. On a recipe page, click it to open the page here and start importing:
			<a class="bookmarklet-link" href={bookmarklet(data.origin)}>Import to Sous</a>
		</p>
	</section>
</div>

<style>
	.import {
		display: grid;
		gap: calc(var(--ui-spacing) * 6);
		max-inline-size: 44rem;
	}

	form {
		display: grid;
		gap: calc(var(--ui-spacing) * 4);
		padding-block-start: calc(var(--ui-spacing) * 4);
	}

	:global(.switch-field) {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: calc(var(--ui-spacing) * 4);
	}

	:global(.dropzone) {
		display: grid;
		justify-items: start;
		gap: calc(var(--ui-spacing) * 2);
		padding: calc(var(--ui-spacing) * 4);
		border: 1px dashed var(--ui-input);
		border-radius: var(--ui-radius);
		background: var(--sous-surface);
	}

	:global(.dropzone[data-drag-accept]) {
		background: var(--sous-accent-soft);
	}

	:global(.photo-list) {
		display: grid;
		gap: var(--ui-spacing);
		padding: 0;
		margin: 0;
		list-style: none;
	}

	:global(.photo-list [data-slot='file-input-item']) {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: calc(var(--ui-spacing) * 2);
	}

	.actions {
		display: flex;
		gap: calc(var(--ui-spacing) * 2);
	}

	.help {
		margin: 0;
		padding-block-start: calc(var(--ui-spacing) * 4);
		color: var(--ui-muted-foreground);
	}

	.progress {
		display: grid;
		grid-template-columns: 1fr auto;
		align-items: end;
		gap: calc(var(--ui-spacing) * 3);
	}

	.failure {
		padding: calc(var(--ui-spacing) * 4);
		border: 1px solid var(--ui-destructive);
		border-radius: var(--ui-radius);
		background: var(--sous-surface);
	}

	.failure h2 {
		margin: 0 0 var(--ui-spacing);
		font-size: 1rem;
		color: var(--ui-destructive);
	}

	.failure p {
		margin: 0;
	}

	.bookmarklet {
		color: var(--ui-muted-foreground);
	}

	.bookmarklet h2 {
		margin: 0 0 var(--ui-spacing);
		font-family: var(--sous-font-display);
		font-size: 1.125rem;
		color: var(--ui-foreground);
	}

	.bookmarklet-link {
		display: inline-block;
		padding: var(--ui-spacing) calc(var(--ui-spacing) * 3);
		border: 1px solid var(--ui-input);
		border-radius: var(--ui-radius);
		color: var(--ui-primary);
		font-weight: 600;
		text-decoration: none;
		cursor: grab;
	}
</style>
