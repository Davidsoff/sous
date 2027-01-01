<script lang="ts">
	import { Field, FieldDescription, FieldLabel } from '@ui-sdk/svelte/field';
	import { Switch, SwitchThumb } from '@ui-sdk/svelte/switch';
	import { api } from '#lib/ui/api.ts';
	import { inBackground } from '#lib/ui/background.ts';
	import { mutate } from '#lib/ui/mutate.ts';

	interface Props {
		label: string;
		description: string;
		on: boolean;
		failure: string;
		// The body of POST /api/settings.
		change: (isOn: boolean) => object;
	}

	let { label, description, on, failure, change }: Props = $props();

	const isSavedOn = $derived(on);
	let isOn = $derived(isSavedOn);

	async function save(isNextOn: boolean) {
		const isSaved = await mutate(() => api('/api/settings', { json: change(isNextOn) }), {
			failure,
			success: `${label} is ${isNextOn ? 'on' : 'off'}`
		});
		if (!isSaved) isOn = isSavedOn;
	}
</script>

<Field class="switch-field">
	<div>
		<FieldLabel>{label}</FieldLabel>
		<FieldDescription>{description}</FieldDescription>
	</div>
	<Switch
		bind:checked={isOn}
		onCheckedChange={(next) => {
			inBackground(save(next), failure);
		}}
	>
		<SwitchThumb />
	</Switch>
</Field>
