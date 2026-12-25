<script lang="ts">
	import { dayText, longDay, shortDay, type DayForm } from '../ui/plan';

	interface Props {
		date: string;
		meaning: string;
		form?: DayForm;
		gray?: boolean;
	}

	let { date, meaning, form = 'day', gray = false }: Props = $props();
</script>

<span class="day-label" data-day={gray ? undefined : shortDay(date)} data-gray={gray || undefined}>
	<span class="visually-hidden">{meaning} {longDay(date)}</span>
	<span aria-hidden="true">{dayText(date, form)}</span>
</span>

<style>
	.day-label {
		position: relative;
		display: inline-block;
		flex: none;
		padding: 0.24em 0.5em;
		border-radius: var(--sous-radius-label);
		background: var(--sous-day);
		color: var(--sous-day-text);
		font-family: var(--sous-font-display);
		font-stretch: var(--sous-heading-width);
		font-weight: var(--sous-title-weight);
		line-height: 1.05;
		white-space: nowrap;
	}

	.day-label[data-gray] {
		background: var(--ui-muted);
		color: var(--ui-muted-foreground);
	}

	@media print {
		.day-label {
			border: 1px solid currentcolor;
		}
	}
</style>
