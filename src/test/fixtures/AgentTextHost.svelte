<script lang="ts">
	import AgentText from '../../lib/components/AgentText.svelte';
	import DayLabel from '../../lib/components/DayLabel.svelte';
	import type { DayForm } from '../../lib/ui/plan';

	interface Props {
		form?: DayForm;
		gray?: boolean;
	}

	let props: Props = $props();
</script>

<AgentText><DayLabel date="2026-12-24" meaning="Needed on" {...props} /> 2 recipes</AgentText>
