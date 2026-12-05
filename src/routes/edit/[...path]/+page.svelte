<script lang="ts">
	import RecipeEditor from '#lib/components/RecipeEditor.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

{#key data.path}
	<RecipeEditor
		path={data.path}
		text={data.text}
		parsed={data.parsed}
		image={data.summary.image}
		folders={data.folders}
		maxImageBytes={data.maxImageBytes}
	/>
{/key}
