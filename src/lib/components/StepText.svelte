<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { StepPiece } from '../ui/recipe-view';

	type TimerPiece = Extract<StepPiece, { kind: 'timer' }>;

	interface Props {
		pieces: StepPiece[];
		timer?: Snippet<[TimerPiece]>;
	}

	let { pieces, timer }: Props = $props();
</script>

<span class="step-text"
	>{#each pieces as piece, i (i)}{#if piece.kind === 'text'}{piece.text}{:else if piece.kind === 'ingredient'}<span
				class="ingredient"
				data-ingredient
				>{piece.name}{#if piece.amount}<span class="amount">{` (${piece.amount})`}</span>{/if}</span
			>{:else if piece.kind === 'cookware'}<span class="cookware">{piece.name}</span>{:else if piece.kind === 'quantity'}<span
				class="quantity">{piece.text}</span
			>{:else if timer}{@render timer(
				piece
			)}{:else}<span class="timer" data-timer
				><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"
					><path d="M12 7v6l3 2M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18" /></svg
				>{piece.label}</span
			>{/if}{/each}</span
>

<style>
	.ingredient {
		font-weight: 600;
	}

	.amount {
		color: var(--ui-primary);
		font-weight: 600;
	}

	.cookware {
		font-style: italic;
	}

	.quantity {
		font-weight: 600;
		white-space: nowrap;
	}

	.timer {
		display: inline-flex;
		align-items: center;
		gap: 0.25em;
		padding: 0 0.4em;
		border-radius: var(--ui-radius);
		background: var(--sous-accent-soft);
		color: var(--ui-foreground);
		font-weight: 700;
		white-space: nowrap;
	}

	.timer svg {
		fill: none;
		stroke: var(--ui-primary);
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
