<script lang="ts">
	import { onMount } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { Button } from '@ui-sdk/svelte/button';
	import { Checkbox, CheckboxIndicator, type CheckedState } from '@ui-sdk/svelte/checkbox';
	import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogTitle, DialogTrigger } from '@ui-sdk/svelte/dialog';
	import { Progress, ProgressIndicator, ProgressLabel, ProgressTrack } from '@ui-sdk/svelte/progress';
	import { toast } from '@ui-sdk/svelte/toast';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import StepText from '#lib/components/StepText.svelte';
	import TimerTray from '#lib/components/TimerTray.svelte';
	import type { UnitSystem } from '#lib/cooklang/types.ts';
	import { inBackground } from '#lib/ui/background.ts';
	import {
		askNotificationPermission,
		browserAlarmEnv,
		clampStep,
		exitUrl,
		keepScreenOn,
		ringAlarm,
		stepIngredientKeys,
		stepKey,
		timerName,
		type WakeLockEnv
	} from '#lib/ui/cook.ts';
	import { CookTimers, setCookTimers } from '#lib/ui/cook-timers.svelte.ts';
	import { loadUnitSystem, stepGroups } from '#lib/ui/recipe-page.ts';
	import { allSteps, ingredientRows, servingsFactor, stepPieces, stepText, type StepPiece } from '#lib/ui/recipe-view.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const title = $derived(data.summary.title);
	const base = $derived(data.parsed.meta.servings);
	const servings = $derived(base ? (data.servings ?? base) : null);
	const factor = $derived(servingsFactor(base, servings));
	let units = $state<UnitSystem>('original');

	const steps = $derived(allSteps(data.parsed));
	const groups = $derived(stepGroups(data.parsed));
	let index = $state(0);
	const current = $derived(clampStep(index, steps.length));
	const step = $derived(steps.at(current));
	const rows = $derived(ingredientRows(data.parsed, factor, units));
	const ready = new SvelteMap<string, boolean>();
	let stage = $state<HTMLElement>();

	let isAskedPermission = false;
	const timers = new CookTimers({
		onFinish(timer) {
			toast.warning(`${timer.label} is done`, { description: title, priority: 'assertive' });
			ringAlarm(browserAlarmEnv(), `${timer.label} is done`, title);
		}
	});
	setCookTimers(timers);

	onMount(() => {
		units = loadUnitSystem(() => localStorage);
		const release = keepScreenOn({ wakeLock: (navigator as WakeLockEnv).wakeLock, document });
		return () => {
			release();
			timers.destroy();
		};
	});

	function go(to: number) {
		const target = clampStep(to, steps.length);
		if (target === current) return;
		index = target;
		// Next is below the screen on a long step, so the page can be scrolled past the top of the new step.
		if (stage && stage.getBoundingClientRect().top < 0) stage.scrollIntoView();
	}

	function onKeydown(event: KeyboardEvent) {
		const direction = stepKey(event);
		if (!direction) return;
		event.preventDefault();
		go(current + (direction === 'next' ? 1 : -1));
	}

	type TimerPiece = Extract<StepPiece, { kind: 'timer' }>;

	function startTimer(piece: TimerPiece, seconds: number) {
		if (!isAskedPermission) {
			isAskedPermission = true;
			inBackground(askNotificationPermission(browserAlarmEnv()), 'Couldn’t ask for permission to show timer notifications');
		}
		const label = timerName(piece.name, piece.label, current + 1);
		timers.start(label, seconds);
	}

	function preview(item: (typeof steps)[number]): string {
		return stepText(stepPieces(data.parsed, item.step, factor, units));
	}

	function setReady(key: string, checked: CheckedState) {
		ready.set(key, checked === true);
	}
</script>

<svelte:window onkeydown={onKeydown} />

<div class="cook">
	<PageHeader {title}>
		{#snippet actions()}
			{#if steps.length > 0}
				<Dialog>
					<DialogTrigger>All steps</DialogTrigger>
					<DialogBackdrop />
					<DialogContent class="steps-dialog">
						<DialogTitle>All steps</DialogTitle>
						{#each groups as group (group.key)}
							{#if group.name}<h3>{group.name}</h3>{/if}
							<ol>
								{#each group.steps as item (item.number)}
									<li>
										<DialogClose
											class="overview-step"
											aria-current={item.number - 1 === current ? 'step' : undefined}
											onclick={() => {
												go(item.number - 1);
											}}
										>
											<span class="overview-number">Step {item.number}</span>
											<span class="overview-text">{preview(item)}</span>
										</DialogClose>
									</li>
								{/each}
							</ol>
						{/each}
						<DialogClose>Close</DialogClose>
					</DialogContent>
				</Dialog>
			{/if}
			<Button>
				{#snippet render({ props })}
					<a {...props} href={exitUrl(data.path, base && servings !== base ? servings : null)}>Exit cook mode</a>
				{/snippet}
			</Button>
		{/snippet}
	</PageHeader>

	{#if step}
		{@const pieces = stepPieces(data.parsed, step.step, factor, units)}
		{@const highlighted = stepIngredientKeys(data.parsed, step.step)}
		<div class="layout">
			<section class="stage" bind:this={stage} aria-label="Current step">
				<Progress
					value={current + 1}
					min={0}
					max={steps.length}
					getValueLabel={() => `Step ${String(current + 1)} of ${String(steps.length)}`}
				>
					<ProgressLabel>Step {current + 1} of {steps.length}</ProgressLabel>
					<ProgressTrack>
						<ProgressIndicator />
					</ProgressTrack>
				</Progress>
				{#if step.section}<p class="section">{step.section}</p>{/if}
				{#each step.notes as note, index_ (index_)}
					<p class="note">{note}</p>
				{/each}
				<p class="step-text" aria-live="polite">
					<StepText {pieces}>
						{#snippet timer(piece: TimerPiece)}
							{#if piece.seconds}
								{@const seconds = piece.seconds}
								<Button
									class="timer-button"
									data-variant="solid"
									onclick={() => {
										startTimer(piece, seconds);
									}}
								>
									Start {piece.label}
								</Button>
							{:else}
								<span class="timer-label">{piece.label}</span>
							{/if}
						{/snippet}
					</StepText>
				</p>
				<div class="step-nav">
					<Button
						disabled={current === 0}
						onclick={() => {
							go(current - 1);
						}}
					>
						Previous
					</Button>
					<Button
						data-variant="solid"
						disabled={current === steps.length - 1}
						onclick={() => {
							go(current + 1);
						}}
					>
						Next
					</Button>
				</div>
			</section>

			<section class="ingredients" aria-labelledby="cook-ingredients">
				<h2 id="cook-ingredients">Ingredients</h2>
				{#if rows.length > 0}
					<ul>
						{#each rows as row (row.key)}
							<li data-current={highlighted.has(row.key) || undefined} data-ready={ready.get(row.key) === true || undefined}>
								<label>
									<Checkbox
										checked={ready.get(row.key) ?? false}
										onCheckedChange={(checked) => {
											setReady(row.key, checked);
										}}
									>
										<CheckboxIndicator>
											<Icon name="check" class="check-icon" />
										</CheckboxIndicator>
									</Checkbox>
									<span class="row-text">
										{#if row.amount}<span class="amount">{row.amount}</span>{/if}
										<span class="name">{row.name}</span>
										{#if row.optional}<span class="muted">optional</span>{/if}
										{#if row.notes.length > 0}<span class="muted">{row.notes.join('; ')}</span>{/if}
									</span>
								</label>
								{#if highlighted.has(row.key)}<span class="in-step">This step</span>{/if}
							</li>
						{/each}
					</ul>
				{:else}
					<p class="muted">No ingredients listed.</p>
				{/if}
			</section>
		</div>
	{:else}
		<EmptyState title="This recipe has no steps yet" description="Add steps to the recipe to cook along with them here." />
	{/if}

	<TimerTray />
</div>

<style>
	.cook {
		font-size: 1.125rem;
	}

	/* The step is the largest text on the page, not the title. */
	.cook :global(h1) {
		font-size: 1.625rem;
		font-stretch: var(--sous-heading-width);
	}

	.layout {
		display: grid;
		grid-template-columns: 2fr minmax(15rem, 1fr);
		gap: 2rem;
		align-items: start;
	}

	@media (width <= 48rem) {
		.layout {
			grid-template-columns: 1fr;
		}
	}

	.stage {
		display: grid;
		gap: 1.25rem;
		scroll-margin-top: 1rem;
	}

	.stage :global([data-slot='progress']) {
		display: grid;
		gap: 0.375rem;
	}

	.stage :global([data-slot='progress-label']) {
		font-size: 1.375rem;
		font-stretch: var(--sous-heading-width);
		font-weight: var(--sous-heading-weight);
		line-height: 1.2;
	}

	.stage :global([data-slot='progress-track']) {
		height: 0.75rem;
		border-radius: var(--sous-radius-label);
		background: var(--ui-muted);
		overflow: hidden;
	}

	.stage :global([data-slot='progress-indicator']) {
		height: 100%;
		background: var(--ui-primary);
	}

	.section {
		margin: 0;
		font-weight: 700;
	}

	.note {
		margin: 0;
		color: var(--ui-muted-foreground);
		font-style: italic;
	}

	.step-text {
		margin: 0;
		font-size: clamp(1.875rem, 3.6vw, 3.25rem);
		line-height: 1.3;
	}

	.step-text :global(:is([data-ingredient], [data-ingredient] .amount, .quantity)),
	.timer-label {
		font-weight: 800;
	}

	.step-text :global(.timer-button) {
		height: auto;
		margin-block: 0.1em;
		padding: 0.15em 0.5em;
		font-size: 0.86em;
		font-weight: 700;
		line-height: 1.25;
		vertical-align: baseline;
	}

	.step-nav {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 1rem;
	}

	.step-nav :global([data-slot='button']) {
		height: 4.5rem;
		font-size: 1.5rem;
		font-weight: 700;
	}

	.ingredients {
		padding: 1rem 1.25rem;
		border: 1px solid var(--ui-border);
		border-radius: var(--sous-radius-panel);
		background: var(--sous-surface);
	}

	.ingredients h2 {
		margin-bottom: 0.75rem;
	}

	.ingredients ul {
		display: grid;
		gap: 0.25rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.ingredients li {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.375rem 0.5rem;
		border-radius: var(--ui-radius);
	}

	/* In the dark theme the fill is close to the panel color, so the edge shows it too. */
	.ingredients li[data-current] {
		outline: 1px solid var(--ui-border);
		outline-offset: -1px;
		background: var(--sous-accent-soft);
	}

	.ingredients li[data-ready] .row-text {
		color: var(--ui-muted-foreground);
		text-decoration: line-through;
	}

	.ingredients label {
		display: flex;
		flex: 1;
		align-items: center;
		gap: 0.625rem;
		cursor: pointer;
	}

	.ingredients :global(.check-icon) {
		width: 1rem;
		height: 1rem;
		stroke-width: 3;
	}

	.amount {
		font-weight: 700;
	}

	.muted {
		color: var(--ui-muted-foreground);
		font-size: 0.9375rem;
	}

	.in-step {
		flex: none;
		font-size: 0.9375rem;
		font-weight: 700;
	}

	:global(.steps-dialog ol) {
		display: grid;
		gap: 0.375rem;
		margin: 0 0 1rem;
		padding: 0;
		list-style: none;
	}

	:global(.overview-step) {
		display: grid;
		width: 100%;
		height: auto;
		padding-block: 0.5rem;
		justify-content: stretch;
		justify-items: start;
		text-align: start;
		white-space: normal;
	}

	:global(.overview-step[aria-current='step']) {
		border-color: var(--ui-primary);
		background: var(--sous-accent-soft);
	}

	:global(.overview-number) {
		font-weight: 700;
	}

	:global(.overview-text) {
		color: var(--ui-muted-foreground);
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
</style>
