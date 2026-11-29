<script lang="ts">
	import { dev } from '$app/environment';
	import { page } from '$app/state';
	import { LINEUP_INPUT_VARIANTS } from './input/index.js';
	import { logVariantError, pickVariant, SHIPPED_INPUT_VARIANT } from './registry.js';
	import type { LineupInputProps } from './types.js';

	let props: LineupInputProps = $props();

	const variant = $derived(pickVariant(LINEUP_INPUT_VARIANTS, page.url.searchParams.get('lineupInput'), dev, SHIPPED_INPUT_VARIANT));
	const Input = $derived(variant.component);

	// Variants are not rendered on the server: a boundary cannot catch an error there.
	let mounted = $state(false);
	$effect(() => {
		mounted = true;
	});
</script>

{#if mounted}
	<svelte:boundary onerror={(error) => logVariantError('input', variant.id, error)}>
		<Input {...props} />
		{#snippet failed()}{/snippet}
	</svelte:boundary>
{/if}
