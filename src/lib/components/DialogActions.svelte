<script lang="ts">
	import { DialogClose } from '@ui-sdk/svelte/dialog';
	import { errorMessage } from '../ui/api';

	interface Props {
		error?: string | undefined;
		confirmLabel?: string;
		// Without it, the footer has only the Cancel button.
		action?: (() => Promise<void>) | undefined;
	}

	let { error = $bindable(''), confirmLabel, action }: Props = $props();

	// A rejection keeps the dialog open; the message shows above the buttons.
	async function run(task: () => Promise<void>) {
		error = '';
		try {
			await task();
		} catch (error_) {
			error = errorMessage(error_);
			throw error_;
		}
	}
</script>

{#if error}
	<p class="error" role="alert">{error}</p>
{/if}
<div class="buttons">
	<DialogClose>Cancel</DialogClose>
	{#if action}
		<DialogClose data-variant="solid" action={() => run(action)}>{confirmLabel}</DialogClose>
	{/if}
</div>

<style>
	.error {
		color: var(--ui-destructive);
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	.buttons {
		display: flex;
		justify-content: flex-end;
		gap: 0.5rem;
	}
</style>
