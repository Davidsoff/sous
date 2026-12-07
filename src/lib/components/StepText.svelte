<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { StepPiece } from '../ui/recipe-view';
	import Icon from './Icon.svelte';

	type TimerPiece = Extract<StepPiece, { kind: 'timer' }>;

	interface Props {
		pieces: StepPiece[];
		timer?: Snippet<[TimerPiece]>;
	}

	let { pieces, timer }: Props = $props();
</script>

<span class="step-text">
	{#each pieces as piece, index (index)}{#if piece.kind === 'text'}{piece.text}{:else if piece.kind === 'ingredient'}<span
				class="ingredient"
				data-ingredient
			>
				{piece.name}{#if piece.amount}<span class="amount">{` (${piece.amount})`}</span>{/if}
			</span>{:else if piece.kind === 'cookware'}<span class="cookware">{piece.name}</span>{:else if piece.kind === 'quantity'}<span
				class="quantity"
			>
				{piece.text}
			</span>{:else if timer}{@render timer(piece)}{:else}<span class="timer" data-timer>
				<Icon name="timer" class="timer-icon" />{piece.label}
			</span>{/if}{/each}
</span>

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

	.timer :global(.timer-icon) {
		width: 1rem;
		height: 1rem;
		color: var(--ui-primary);
	}
</style>
