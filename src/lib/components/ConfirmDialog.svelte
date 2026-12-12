<script lang="ts" module>
	export { createConfirmDialog, type ConfirmDialogAsk, type ConfirmQuestion } from './confirm-dialog.svelte';
</script>

<script lang="ts">
	import {
		AlertDialog,
		AlertDialogBackdrop,
		AlertDialogClose,
		AlertDialogContent,
		AlertDialogDescription,
		AlertDialogTitle
	} from '@ui-sdk/svelte/alert-dialog';
	import type { DialogContentState } from '@ui-sdk/svelte/dialog';
	import type { ConfirmDialogAsk, ConfirmQuestion } from './confirm-dialog.svelte';

	interface Props {
		ask: ConfirmDialogAsk;
	}

	let { ask }: Props = $props();
</script>

<AlertDialog controller={ask.controller}>
	<AlertDialogBackdrop />
	<AlertDialogContent>
		{#snippet children(state: DialogContentState<ConfirmQuestion>)}
			{#if state.payload}
				<AlertDialogTitle>{state.payload.title}</AlertDialogTitle>
				{#if state.payload.description}
					<AlertDialogDescription>{state.payload.description}</AlertDialogDescription>
				{/if}
				<div class="confirm-buttons">
					<AlertDialogClose>{state.payload.cancelLabel ?? 'Cancel'}</AlertDialogClose>
					<AlertDialogClose value="confirm" data-variant="destructive" data-agent-confirm={state.payload.agentConfirm}>
						{state.payload.confirmLabel}
					</AlertDialogClose>
				</div>
			{/if}
		{/snippet}
	</AlertDialogContent>
</AlertDialog>

<style>
	.confirm-buttons {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 0.5rem;
		margin-top: 1rem;
	}
</style>
