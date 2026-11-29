<script lang="ts">
	import { logVariantError } from '$lib/components/lineup/registry.js';
	import { getLayout } from '$lib/components/scoreboards/index.js';
	import type { LineupOverlayVariant } from '$lib/components/lineup/types.js';
	import type { LineupShowPayload } from '$lib/types.js';
	import { SAMPLE_MATCH_STATE } from './sample-match.js';

	let {
		variant,
		show,
		orientation,
		layoutId = 'classic'
	}: {
		variant: LineupOverlayVariant;
		show: LineupShowPayload;
		orientation: 'landscape' | 'portrait';
		layoutId?: string;
	} = $props();

	const LANDSCAPE = { width: 1920, height: 1080, scale: 0.5, origin: { x: 96, y: 54 } };
	const PORTRAIT = { width: 1080, height: 1920, scale: 0.25, origin: { x: 64, y: 240 } };

	const spec = $derived(orientation === 'landscape' ? LANDSCAPE : PORTRAIT);
	const layout = $derived(getLayout(layoutId));
	const Scoreboard = $derived(layout.component);
	const Variant = $derived(variant.component);
	let bugEl = $state<HTMLElement | null>(null);
	let size = $state({ width: 436, height: 128 });
	const bug = $derived({ ...spec.origin, ...size });
	let mounted = $state(false);
	$effect(() => {
		mounted = true;
	});

	$effect(() => {
		if (!bugEl) return;
		const element = bugEl;
		const measure = () => {
			size = { width: element.offsetWidth, height: element.offsetHeight };
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		return () => observer.disconnect();
	});
</script>

<div class="outer" style:width="{spec.width * spec.scale}px" style:height="{spec.height * spec.scale}px">
	<div class="frame" style:width="{spec.width}px" style:height="{spec.height}px" style:transform="scale({spec.scale})">
		<div class="bug" style:left="{spec.origin.x}px" style:top="{spec.origin.y}px" bind:this={bugEl}>
			<Scoreboard match={SAMPLE_MATCH_STATE} homeTimeoutsUsed={0} guestTimeoutsUsed={0} timeoutTeam={null} />
		</div>
		{#if mounted}
		<svelte:boundary onerror={(error) => logVariantError('overlay', variant.id, error)}>
			<Variant {show} layoutId={layout.id} frame={{ width: spec.width, height: spec.height, orientation }} {bug} />
			{#snippet failed()}{/snippet}
		</svelte:boundary>
		{/if}
	</div>
</div>

<style>
	.outer { overflow: hidden; border: 1px solid var(--k-line); }

	.frame {
		position: relative;
		transform-origin: top left;
		background: linear-gradient(180deg, #1c2a22, #0f1914);
	}

	.bug {
		position: absolute;
		width: max-content;
	}
</style>
