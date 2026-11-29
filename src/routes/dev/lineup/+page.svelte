<script lang="ts">
	import { LINEUP_CARRY_VARIANTS } from '$lib/components/lineup/carry/index.js';
	import { LINEUP_INPUT_VARIANTS } from '$lib/components/lineup/input/index.js';
	import { LINEUP_OVERLAY_VARIANTS } from '$lib/components/lineup/overlay/index.js';
	import { SCOREBOARD_LAYOUTS } from '$lib/components/scoreboards/index.js';
	import { SAMPLE_SHOW_PAYLOAD } from '$lib/lineup-sample.js';
	import type { LineupShowPayload } from '$lib/types.js';
	import OverlayFrame from './OverlayFrame.svelte';
	import PhoneDemo from './PhoneDemo.svelte';

	const defaultInput = LINEUP_INPUT_VARIANTS[0];
	let layoutId = $state('classic');

	const showCases: { label: string; show: LineupShowPayload }[] = [
		{ label: 'Beide Teams', show: SAMPLE_SHOW_PAYLOAD },
		{ label: 'Nur Heim', show: { ...SAMPLE_SHOW_PAYLOAD, teams: SAMPLE_SHOW_PAYLOAD.teams.slice(0, 1) } },
		{
			label: 'Ohne Positionen',
			show: { ...SAMPLE_SHOW_PAYLOAD, teams: SAMPLE_SHOW_PAYLOAD.teams.map((team) => ({ ...team, hasPositions: false })) }
		}
	];
</script>

<svelte:head>
	<title>Startaufstellung Galerie</title>
</svelte:head>

<main class="gallery">
	<h1>Startaufstellung: Varianten</h1>
	<p class="hint">Nur in der Entwicklung sichtbar. Beispieldaten, kein Server nötig.</p>

	<section>
		<h2 class="k-mono">Overlay</h2>
		<div class="layouts" role="radiogroup" aria-label="Scoreboard-Layout">
			{#each SCOREBOARD_LAYOUTS as layout (layout.id)}
				<button
					type="button"
					class="layout k-mono"
					class:active={layoutId === layout.id}
					role="radio"
					aria-checked={layoutId === layout.id}
					onclick={() => (layoutId = layout.id)}
				>
					{layout.name}
				</button>
			{/each}
		</div>
		{#each LINEUP_OVERLAY_VARIANTS as variant (variant.id)}
			<article>
				<h3>{variant.name} <span class="k-mono">{variant.id}</span></h3>
				<div class="row">
					{#each showCases as showCase (showCase.label)}
						<figure>
							<OverlayFrame {variant} show={showCase.show} orientation="landscape" {layoutId} />
							<figcaption class="k-mono">{showCase.label}, 16:9</figcaption>
						</figure>
					{/each}
					<figure>
						<OverlayFrame {variant} show={SAMPLE_SHOW_PAYLOAD} orientation="portrait" {layoutId} />
						<figcaption class="k-mono">Beide Teams, 9:16</figcaption>
					</figure>
				</div>
			</article>
		{/each}
	</section>

	<section>
		<h2 class="k-mono">Eingabe</h2>
		<div class="row">
			{#each LINEUP_INPUT_VARIANTS as variant (variant.id)}
				<figure>
					<PhoneDemo input={variant} />
					<figcaption class="k-mono">{variant.name} ({variant.id})</figcaption>
				</figure>
			{/each}
		</div>
	</section>

	<section>
		<h2 class="k-mono">Satz zu Satz</h2>
		<div class="row">
			{#each LINEUP_CARRY_VARIANTS as variant (variant.id)}
				<figure>
					<PhoneDemo input={defaultInput} carry={variant} />
					<figcaption class="k-mono">{variant.name} ({variant.id}), Satz 2 in der Satzpause</figcaption>
				</figure>
			{/each}
		</div>
	</section>
</main>

<style>
	.gallery {
		min-height: 100vh;
		padding: 24px;
		background: var(--k-surface);
		color: var(--k-text);
		font-family: var(--font-sans);
	}

	h1 { margin: 0 0 4px; font-size: 24px; font-weight: var(--type-wght-display); }
	h2 { margin: 32px 0 12px; font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--k-text-dim); }
	h3 { margin: 16px 0 8px; font-size: 15px; }
	h3 span { font-size: 11px; color: var(--k-text-dim); }
	.hint { margin: 0; color: var(--k-text-mute); font-size: 14px; }

	.layouts { display: flex; gap: 8px; margin-bottom: 8px; }
	.layout {
		padding: 6px 12px;
		border: 1px solid var(--k-line);
		background: transparent;
		color: var(--k-text-dim);
		font-size: 12px;
		cursor: pointer;
	}
	.layout.active { background: var(--k-text); color: var(--k-surface); border-color: var(--k-text); }

	.row { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 24px; }
	figure { margin: 0; }
	figcaption { margin-top: 6px; font-size: 11px; letter-spacing: 0.06em; color: var(--k-text-dim); }
</style>
