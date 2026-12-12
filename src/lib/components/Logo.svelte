<script lang="ts">
	interface Props {
		size?: string;
		wordmark?: boolean;
	}

	let { size, wordmark = true }: Props = $props();
</script>

<span class="logo" style:--logo-size={size}>
	<svg class="mark" viewBox="6 4 52 52" width="52" height="52" aria-hidden="true" focusable="false" data-logo-mark>
		<path
			d="M24 19c-2.5-3 2.5-5 0-9M32 19c-2.5-3 2.5-5 0-9M40 19c-2.5-3 2.5-5 0-9"
			fill="none"
			stroke="currentColor"
			stroke-linecap="round"
			stroke-width="3.5"
		/>
		<rect x="8" y="24" width="48" height="6" rx="3" fill="currentColor" />
		<path
			d="M14 32h36v8a12 12 0 0 1-12 12H26a12 12 0 0 1-12-12zM29.5 36a1.5 1.5 0 0 0 0 3h5a1.5 1.5 0 0 0 0-3z"
			fill="currentColor"
			fill-rule="evenodd"
		/>
	</svg>
	{#if wordmark}<span class="wordmark">Sous</span>{/if}
</span>

<style>
	.logo {
		display: inline-flex;
		align-items: center;

		--logo-mark-size: var(--logo-size, 1.75rem);

		gap: calc(var(--logo-mark-size) * 0.22);
		line-height: 1;
	}

	.mark {
		flex: none;
		width: var(--logo-mark-size);
		height: var(--logo-mark-size);
		color: var(--ui-primary);
	}

	.wordmark {
		color: var(--ui-foreground);
		font-family: var(--sous-font-display);
		font-size: calc(var(--logo-mark-size) * 0.86);
		font-weight: 700;
		letter-spacing: 0.01em;

		/* Optical nudge: serif caps sit high next to the mark. */
		translate: 0 0.04em;
	}
</style>
