<script lang="ts">
	import { Dialog, DialogContent, DialogTitle } from '@ui-sdk/svelte/dialog';
	import DialogActions from '../../lib/components/DialogActions.svelte';

	interface Props {
		action: () => Promise<void>;
		error?: string | undefined;
	}

	let { action, error = '' }: Props = $props();
</script>

<Dialog defaultOpen>
	<DialogContent>
		<DialogTitle>Rename the meal</DialogTitle>
		<DialogActions bind:error confirmLabel="Rename" {action} />
	</DialogContent>
</Dialog>
