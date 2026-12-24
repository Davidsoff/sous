<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import { Progress, ProgressIndicator, ProgressTrack } from '@ui-sdk/svelte/progress';
	import { formatClock } from '../cooklang/quantity';
	import { getCookTimers } from '../ui/cook-timers.svelte';
	import Icon from './Icon.svelte';

	const timers = getCookTimers();
</script>

{#if timers.timers.length > 0}
	<section class="timer-tray" aria-label="Timers">
		<ul>
			{#each timers.timers as timer (timer.id)}
				<li class="timer" data-done={timer.done || undefined} data-paused={(!timer.running && !timer.done) || undefined}>
					<div class="top">
						<Icon name="timer" class="timer-icon" />
						<span class="label">{timer.label}</span>
						<span class="clock">{timer.done ? 'Done' : formatClock(timer.remaining)}</span>
					</div>
					<Progress value={timer.progress} aria-label={`${timer.label} progress`}>
						<ProgressTrack>
							<ProgressIndicator />
						</ProgressTrack>
					</Progress>
					<div class="actions">
						{#if !timer.done}
							{#if timer.running}
								<Button
									aria-label={`Pause ${timer.label}`}
									onclick={() => {
										timers.pause(timer.id);
									}}
								>
									Pause
								</Button>
							{:else}
								<Button
									aria-label={`Resume ${timer.label}`}
									onclick={() => {
										timers.resume(timer.id);
									}}
								>
									Resume
								</Button>
							{/if}
						{/if}
						<Button
							aria-label={`Add 1 minute to ${timer.label}`}
							onclick={() => {
								timers.addMinute(timer.id);
							}}
						>
							+1 min
						</Button>
						<Button
							aria-label={`Dismiss ${timer.label}`}
							data-variant={timer.done ? 'solid' : undefined}
							onclick={() => {
								timers.dismiss(timer.id);
							}}
						>
							Dismiss
						</Button>
					</div>
				</li>
			{/each}
		</ul>
	</section>
{/if}

<style>
	.timer-tray {
		position: sticky;
		bottom: calc(var(--sous-tabbar-height) + 0.5rem);
		z-index: 2;
		margin-top: 1.5rem;
	}

	ul {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
		gap: 0.5rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.timer {
		display: grid;
		gap: 0.5rem;
		padding: 0.75rem 1rem;
		border: 1px solid var(--ui-border);
		border-radius: calc(var(--ui-radius) * 2);
		background: var(--sous-surface);
		box-shadow: var(--ui-shadow);
	}

	.timer[data-done] {
		border-color: var(--ui-primary);
		background: var(--sous-accent-soft);
	}

	.top {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.top :global(.timer-icon) {
		flex: none;
		width: 1.25rem;
		height: 1.25rem;
		color: var(--ui-primary);
	}

	.label {
		flex: 1;
		min-width: 0;
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	.clock {
		font-size: 1.5rem;
		font-variant-numeric: tabular-nums;
		font-weight: 700;
	}

	.timer[data-done] .clock {
		color: var(--ui-primary);
	}

	.timer[data-paused] .clock {
		color: var(--ui-muted-foreground);
	}

	.timer :global([data-slot='progress-track']) {
		height: 0.375rem;
		border-radius: var(--sous-radius-label);
		background: var(--ui-muted);
		overflow: hidden;
	}

	.timer :global([data-slot='progress-indicator']) {
		height: 100%;
		background: var(--ui-primary);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
</style>
