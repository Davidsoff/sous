<!-- PROTOTYPE (sous-69f) -->
<script lang="ts">
	import { dayCode } from './days';

	interface Props {
		date: string;
		what?: string;
		withDate?: boolean;
	}
	let { date, what = 'Planned for', withDate = false }: Props = $props();
</script>

<span class="day-tag" data-day={dayCode(date)}>
	<span class="visually-hidden">{what}</span>
	{dayCode(date)}{#if withDate}<span class="num">{Number(date.slice(8))}</span>{/if}
</span>
