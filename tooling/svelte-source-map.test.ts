import { decode } from '@jridgewell/sourcemap-codec';
import { compile } from 'svelte/compiler';
import type { ResolvedConfig } from 'vite';
import { expect, test } from 'vitest';
import { mapIfBlocks, svelteIfBlockMappings, type Compiled } from './svelte-source-map';

// {#if a} and {#if b} test a prop, so the compiler maps nothing on their line. {#if c.x} has a mapping.
const COMPONENT = `<script>
	import Child from './Child.svelte';
	let { a, b, c } = $props();
</script>

{#if a}A{:else if b}B{/if}
{#if c.x}C{/if}
<Child>
	{#if b}B{/if}
</Child>
`;

function compiled(): Compiled {
	return compile(COMPONENT, { filename: 'Example.svelte', dev: true, runes: true }).js;
}

// The generated lines whose mappings changed, with their new mappings.
function changes(before: Compiled, after: Compiled) {
	const lines = before.code.split('\n');
	const old = decode(before.map.mappings);
	return decode(after.map.mappings)
		.map((segments, line) => ({ code: lines.at(line)!.trim(), segments, isSame: JSON.stringify(segments) === JSON.stringify(old[line]) }))
		.filter((line) => !line.isSame)
		.map(({ code, segments }) => ({ code, segments }));
}

test('maps the `if` of an {#if} block with an unmapped test to the {#if} tag, and keeps every other mapping', () => {
	const before = compiled();
	expect(changes(before, mapIfBlocks(before))).toEqual([
		// [generated column, source, line, column]: {#if a} is on line 6 (index 5) at column 0.
		{ code: 'if ($$props.a) $$render(consequent); else if ($$props.b) $$render(consequent_1, 1);', segments: [[4, 0, 5, 0]] },
		// The {#if b} in the children of <Child> is on line 9 at column 1, not at the <Child> tag on line 8.
		{ code: 'if ($$props.b) $$render(consequent_3);', segments: [[7, 0, 8, 1]] }
	]);
});

test('the plugin maps the {#if} blocks in the output of the Svelte compile plugin and passes other files through', async () => {
	const handler = async (code: string) => (code === 'component' ? compiled() : undefined);
	const compilePlugin = { name: 'vite-plugin-svelte:compile', transform: { handler } };
	const plugin = svelteIfBlockMappings();
	expect(plugin.name).toBe('sous:svelte-if-block-mappings');
	const configResolved = plugin.configResolved as (config: ResolvedConfig) => void;
	configResolved({ plugins: [{ name: 'other' }, compilePlugin] } as unknown as ResolvedConfig);
	const before = compiled();
	expect(await compilePlugin.transform.handler('component')).toEqual(mapIfBlocks(before));
	expect(await compilePlugin.transform.handler('style')).toBeUndefined();
	expect(() => {
		configResolved({ plugins: [] } as unknown as ResolvedConfig);
	}).toThrow(new TypeError('The Svelte compile plugin has no transform handler.'));
});
