<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { Field, FieldError, FieldLabel } from '@ui-sdk/svelte/field';
	import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/svelte/tabs';
	import { Textarea } from '@ui-sdk/svelte/textarea';
	import { Toolbar, ToolbarButton, ToolbarSeparator } from '@ui-sdk/svelte/toolbar';
	import { defined } from '../cooklang/defined';
	import type { ParsedRecipe } from '../cooklang/types';
	import { api, errorMessage } from '../ui/api';
	import { inBackground } from '../ui/background';
	import { insertSnippet, type SnippetKind } from '../ui/editor';
	import { PREVIEW_DELAY } from '../ui/recipe-editor';
	import RecipeBody from './RecipeBody.svelte';
	import RecipeMeta from './RecipeMeta.svelte';

	interface Props {
		text: string;
		title: string;
		parsed?: ParsedRecipe | null;
		error?: string | undefined;
		onTextChange: (text: string) => void;
	}

	let { text, title, parsed = null, error, onTextChange }: Props = $props();

	let view = $state<string | null>('edit');
	let preview = $state<ParsedRecipe | null>(untrack(() => parsed));
	let previewError = $state('');
	let editorArea: HTMLDivElement | undefined = $state();
	let previewRun = 0;
	let isFirst = true;

	async function updatePreview(source: string) {
		const run = ++previewRun;
		let result: ParsedRecipe;
		try {
			result = await api<ParsedRecipe>('/api/preview', { json: { text: source } });
		} catch (error_) {
			if (run === previewRun) previewError = `The preview couldn’t be updated: ${errorMessage(error_)}`;
			return;
		}
		if (run !== previewRun) return;
		preview = result;
		previewError = '';
	}

	// The first run previews at once unless the page already has a parsed recipe.
	$effect(() => {
		const source = text;
		if (isFirst) {
			isFirst = false;
			if (!untrack(() => preview)) inBackground(updatePreview(source), 'Couldn’t update the preview');
			return;
		}
		const timer = setTimeout(() => {
			inBackground(updatePreview(source), 'Couldn’t update the preview');
		}, PREVIEW_DELAY);
		return () => {
			clearTimeout(timer);
		};
	});

	async function insert(kind: SnippetKind) {
		// The toolbar and the editor are in the same tab panel, so the editor exists.
		const field = defined(editorArea?.querySelectorAll('textarea')[0]);
		const edit = insertSnippet(text, field.selectionStart, field.selectionEnd, kind);
		onTextChange(edit.text);
		await tick();
		field.focus();
		field.setSelectionRange(edit.selectionStart, edit.selectionEnd);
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
</script>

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
			<Field {...error ? { invalid: true } : {}}>
				<FieldLabel>Cooklang</FieldLabel>
				<Textarea value={text} onValueChange={onTextChange} spellcheck="false" rows={24} />
				{#if error}<FieldError match>{error}</FieldError>{/if}
			</Field>
		</div>
	</TabsPanel>
	<TabsPanel value="preview" keepMounted class="pane">
		<section class="preview" aria-label="Preview">
			{#if previewError}
				<p class="preview-error" role="status">{previewError}</p>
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

<style>
	.hint {
		color: var(--ui-muted-foreground);
		font-size: 0.875rem;
	}

	.preview-error {
		color: var(--ui-destructive);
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
		border-radius: var(--sous-radius-panel);
		background: var(--sous-surface);
		display: grid;
		gap: 1rem;
	}

	.preview-title {
		font-family: var(--sous-font-display);
		font-size: 1.625rem;
		font-stretch: var(--sous-heading-width);
		font-weight: var(--sous-heading-weight);
	}

	@media (width >= 40.0625rem) {
		:global(.workspace) {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
			align-items: start;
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

	/* ui-sdk hides a closed panel with an important rule in its layer, so only a rule in that layer can show it. */
	@layer ui-sdk {
		@media (width >= 40.0625rem) {
			:global(.workspace > .pane[hidden]) {
				display: block !important;
			}
		}
	}

	@media (width <= 40rem) {
		:global(.workspace .views) {
			display: flex;
		}

		.source :global(textarea) {
			min-height: 60vh;
		}
	}
</style>
