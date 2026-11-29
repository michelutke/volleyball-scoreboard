<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { LINEUP_CARRY_VARIANTS } from './carry/index.js';
	import { LINEUP_INPUT_VARIANTS } from './input/index.js';
	import { LINEUP_OVERLAY_VARIANTS } from './overlay/index.js';
	import { pickVariant } from './registry.js';

	let { matchId }: { matchId: number } = $props();

	const kinds: { param: string; label: string; variants: { id: string; name: string }[] }[] = [
		{ param: 'lineupInput', label: 'Eingabe', variants: LINEUP_INPUT_VARIANTS },
		{ param: 'lineupCarry', label: 'Satz zu Satz', variants: LINEUP_CARRY_VARIANTS },
		{ param: 'lineupOverlay', label: 'Overlay', variants: LINEUP_OVERLAY_VARIANTS }
	];

	const selectedOverlay = $derived(pickVariant(LINEUP_OVERLAY_VARIANTS, page.url.searchParams.get('lineupOverlay'), true));

	function select(param: string, id: string) {
		const url = new URL(page.url);
		url.searchParams.set(param, id);
		goto(url, { replaceState: true, noScroll: true, keepFocus: true });
	}
</script>

<div class="switcher">
	{#each kinds as kind (kind.param)}
		<label class="switch">
			<span class="k-mono">{kind.label}</span>
			<select
				value={pickVariant(kind.variants, page.url.searchParams.get(kind.param), true).id}
				onchange={(e) => select(kind.param, e.currentTarget.value)}
			>
				{#each kind.variants as variant (variant.id)}
					<option value={variant.id}>{variant.name}</option>
				{/each}
			</select>
		</label>
	{/each}
	<a class="open k-mono" href="/matches/{matchId}/overlay?lineupOverlay={selectedOverlay.id}" target="_blank" rel="noreferrer">Overlay öffnen</a>
</div>

<style>
	.switcher {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: 12px;
		padding: 12px 20px;
		border-top: 1px dashed var(--k-line);
		background: var(--k-surface);
	}

	.switch { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
	.switch span { font-size: 10px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--k-text-dim); }

	select {
		padding: 8px;
		border: 1px solid var(--k-line);
		border-radius: 0;
		background: var(--k-surface-alt);
		color: var(--k-text);
		font-family: var(--font-sans);
		font-size: 14px;
	}

	.open { margin-left: auto; padding: 8px 0; font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--color-link); }
</style>
