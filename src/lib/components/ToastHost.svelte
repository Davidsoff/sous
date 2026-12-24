<script lang="ts">
	import { OverlayHost } from '@ui-sdk/svelte/overlays';
	import { Toast, ToastAction, ToastDescription, ToastTitle, type ToastContent, type ToastData } from '@ui-sdk/svelte/toast';
	import Icon from './Icon.svelte';
	import type { IconName } from './icon-paths';

	const icons = new Map<string, IconName>([
		['success', 'check'],
		['info', 'info'],
		['warning', 'alert'],
		['error', 'alert']
	]);
</script>

{#snippet children(toast: ToastData<ToastContent>)}
	{@const icon = icons.get(toast.type)}
	<Toast class="toast">
		{#if icon}<Icon name={icon} class="toast-icon" />{/if}
		<div class="toast-text">
			<ToastTitle />
			<ToastDescription />
			<ToastAction class="toast-action" />
		</div>
	</Toast>
{/snippet}

<OverlayHost toast={{ children }} />

<style>
	:global(.toast-icon) {
		flex: none;
		align-self: flex-start;
		width: 1.25rem;
		height: 1.25rem;
		margin-top: 0.125rem;
	}

	.toast-text {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	:global(.toast-action) {
		margin-top: 0.5rem;
	}

	/* One red edge, in place of the thin edge of a popup, which would hide it. */
	:global(.toast[data-type='error']) {
		outline: 1px solid var(--ui-destructive);
		border-color: var(--ui-destructive);
	}

	:global(.toast[data-type='error'] .toast-icon) {
		color: var(--ui-destructive);
	}
</style>
