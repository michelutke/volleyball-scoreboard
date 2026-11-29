<script lang="ts">
	import { dev } from '$app/environment';
	import { page } from '$app/state';
	import { frameFor, resolveBug, type Rect } from './overlay-geometry.js';
	import { LINEUP_OVERLAY_VARIANTS } from './overlay/index.js';
	import { getLayout } from '$lib/components/scoreboards/index.js';
	import { logVariantError, pickVariant, SHIPPED_OVERLAY_VARIANT } from './registry.js';
	import type { LineupOverlayController } from './overlay-controller.svelte.js';

	let {
		controller,
		bugEl,
		layoutId = null,
		customCode = false
	}: { controller: LineupOverlayController; bugEl: HTMLElement | null; layoutId?: string | null; customCode?: boolean } = $props();

	let viewport = $state({ width: 1920, height: 1080 });
	let measured = $state<Rect | null>(null);
	// Variants are not rendered on the server: a boundary cannot catch an error there.
	let mounted = $state(false);

	const frame = $derived(frameFor(viewport.width, viewport.height));
	const bug = $derived(resolveBug(measured, viewport, page.url.searchParams, customCode));
	const variant = $derived(pickVariant(LINEUP_OVERLAY_VARIANTS, page.url.searchParams.get('lineupOverlay'), dev, SHIPPED_OVERLAY_VARIANT));
	const Variant = $derived(variant.component);
	const activeLayoutId = $derived(getLayout(layoutId).id);
	const noAnimation = $derived(dev && page.url.searchParams.get('noanim') === '1');

	function measure() {
		viewport = { width: window.innerWidth, height: window.innerHeight };
		if (!bugEl) {
			measured = null;
			return;
		}
		const rect = bugEl.getBoundingClientRect();
		measured = { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
	}

	$effect(() => {
		mounted = true;
	});

	$effect(() => {
		measure();
		if (!bugEl) return;
		const observer = new ResizeObserver(measure);
		observer.observe(bugEl);
		return () => observer.disconnect();
	});
</script>

<svelte:window onresize={measure} />

<svelte:head>
	{#if noAnimation}
		<style>
			* { animation: none !important; transition: none !important; }
		</style>
	{/if}
</svelte:head>

<div class="host">
	{#if mounted && controller.current}
		<div class="frame" style:width="{frame.width}px" style:height="{frame.height}px" style:transform="scale({frame.scale})">
			<svelte:boundary onerror={(error) => logVariantError('overlay', variant.id, error)}>
				<Variant
					show={controller.current}
					layoutId={activeLayoutId}
					frame={{ width: frame.width, height: frame.height, orientation: frame.orientation }}
					{bug}
				/>
				{#snippet failed()}{/snippet}
			</svelte:boundary>
		</div>
	{/if}
</div>

<style>
	.host {
		position: fixed;
		inset: 0;
		pointer-events: none;
		z-index: 10000;
	}

	.frame {
		position: absolute;
		top: 0;
		left: 0;
		transform-origin: top left;
	}
</style>
