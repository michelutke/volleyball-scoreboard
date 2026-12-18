<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import type { MatchState, SSEEvent, Team } from '$lib/types.js';
	import OverlayRenderer from '$lib/components/OverlayRenderer.svelte';
	import { openMatchStream } from '$lib/match-stream.js';
	import LineupOverlayHost from '$lib/components/lineup/LineupOverlayHost.svelte';
	import { LineupOverlayController } from '$lib/components/lineup/overlay-controller.svelte.js';

	let { data } = $props();

	const matchId = $derived(parseInt(page.params.matchId ?? '0'));

	// URL params for OBS positioning
	const x = $derived(parseInt(page.url.searchParams.get('x') ?? '30') || 30);
	const y = $derived(parseInt(page.url.searchParams.get('y') ?? '30') || 30);
	const scale = $derived(parseFloat(page.url.searchParams.get('scale') ?? '1') || 1);
	const anchor = $derived(page.url.searchParams.get('anchor') ?? 'tl');

	const overlayStyle = $derived((() => {
		const useRight = anchor === 'tr' || anchor === 'br';
		const useBottom = anchor === 'bl' || anchor === 'br';
		return [
			useRight ? `right: ${x}px` : `left: ${x}px`,
			useBottom ? `bottom: ${y}px` : `top: ${y}px`,
			`transform: scale(${scale})`,
			`transform-origin: ${useRight ? 'right' : 'left'} ${useBottom ? 'bottom' : 'top'}`
		].join('; ');
	})());

	const lineupOverlay = new LineupOverlayController(untrack(() => data.lineupShow ?? null));
	let overlayEl = $state<HTMLElement | null>(null);
	let match = $state<MatchState | null>(null);
	let homeTimeoutsUsed = $state(0);
	let guestTimeoutsUsed = $state(0);
	let prevSet = $state(0);

	$effect(() => {
		if (data.match) match = data.match;
		const lineupShow = data.lineupShow ?? null;
		untrack(() => lineupOverlay.set(lineupShow));
		homeTimeoutsUsed = data.timeouts?.home ?? 0;
		guestTimeoutsUsed = data.timeouts?.guest ?? 0;
		if (data.match) prevSet = data.match.currentSet;
	});

	let timeoutTeam = $state<Team | null>(null);
	let timeoutTimer = $state<ReturnType<typeof setTimeout> | null>(null);

	function startTimeout(team: Team) {
		if (timeoutTimer) clearTimeout(timeoutTimer);
		timeoutTeam = team;
		timeoutTimer = setTimeout(() => {
			timeoutTeam = null;
			timeoutTimer = null;
		}, 30000);
	}

	onMount(() => {
		const closeStream = openMatchStream(matchId, { onEvent: handleEvent });

		function handleEvent(parsed: SSEEvent) {
			lineupOverlay.apply(parsed);

			if (parsed.type === 'design') {
				invalidateAll();
			}

			if (parsed.type === 'score' || parsed.type === 'match') {
				if (parsed.type === 'match' && parsed.data.designTemplateId !== data.templateId) {
					invalidateAll();
				}
				const newSet = parsed.data.currentSet;
				if (newSet !== prevSet) {
					homeTimeoutsUsed = 0;
					guestTimeoutsUsed = 0;
					prevSet = newSet;
				}
				match = parsed.data;
			}

			if (parsed.type === 'timeout') {
				if (parsed.data.active === false) {
					timeoutTeam = null;
					if (timeoutTimer) clearTimeout(timeoutTimer);
					timeoutTimer = null;
					if (parsed.data.team === 'home') homeTimeoutsUsed = Math.max(0, homeTimeoutsUsed - 1);
					else guestTimeoutsUsed = Math.max(0, guestTimeoutsUsed - 1);
				} else {
					startTimeout(parsed.data.team);
					if (parsed.data.team === 'home') homeTimeoutsUsed++;
					else guestTimeoutsUsed++;
				}
			}
		}

		return () => {
			closeStream();
			lineupOverlay.dispose();
			if (timeoutTimer) clearTimeout(timeoutTimer);
		};
	});
</script>

<svelte:head>
	<title>Overlay Match #{matchId}</title>
	<style>
		html, body {
			background: transparent !important;
			margin: 0;
			overflow: hidden;
		}
	</style>
</svelte:head>

{#if match}
	<div class="overlay" style={overlayStyle} bind:this={overlayEl}>
		<OverlayRenderer
			{match}
			{homeTimeoutsUsed}
			{guestTimeoutsUsed}
			{timeoutTeam}
			hasCustomCode={data.hasCustomCode}
			templateId={data.templateId}
			overlayToken={data.overlayToken}
			layoutId={data.scoreboardLayout}
			options={(data.scoreboardOptions ?? {}) as Record<string, string | number | boolean>}
		/>
	</div>
{/if}

<!-- A lineup error must never take the scoreboard down with it. -->
<svelte:boundary onerror={(error) => console.error('[lineup] overlay host failed to render:', error)}>
	<LineupOverlayHost
		controller={lineupOverlay}
		bugEl={overlayEl}
		layoutId={data.scoreboardLayout}
		customCode={!!(data.hasCustomCode && data.templateId)}
	/>
	{#snippet failed()}{/snippet}
</svelte:boundary>

<style>
	.overlay {
		position: fixed;
		z-index: 9999;
	}
</style>
