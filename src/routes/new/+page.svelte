<script lang="ts">
	import { onMount } from 'svelte';
	import { toast } from '@ui-sdk/svelte/toast';
	import RecipeEditor from '#lib/components/RecipeEditor.svelte';
	import { NEW_RECIPE } from '#lib/ui/editor.ts';
	import { DRAFT_KEY, draftText, readDraft, type ImportDraft } from '#lib/ui/recipe-editor.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let draft = $state<ImportDraft | null>(null);
	let ready = $state(false);

	onMount(() => {
		if (data.draft) {
			draft = readDraft(globalThis.sessionStorage);
			if (!draft) toast.error('The imported recipe is gone', { description: 'Import it again, or start from the template below.' });
		}
		ready = true;
	});
</script>

{#if ready || !data.draft}
	{#key draft}
		<RecipeEditor
			path={null}
			text={draft ? draftText(draft) : NEW_RECIPE}
			folders={data.folders}
			maxImageBytes={data.maxImageBytes}
			warnings={draft?.warnings}
			imageUrl={draft?.imageUrl}
			startDirty={draft !== null}
			onSaved={() => globalThis.sessionStorage?.removeItem(DRAFT_KEY)}
		/>
	{/key}
{/if}
