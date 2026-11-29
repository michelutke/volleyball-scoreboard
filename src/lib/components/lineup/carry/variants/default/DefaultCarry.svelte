<script lang="ts">
	import type { LineupCarryProps } from '../../../types.js';

	let { match, Input, previous, lineup, onCarry, setNumber, team, teamName, roster, saving, onSave }: LineupCarryProps = $props();

	let carrying = $state(false);
	let error = $state<string | null>(null);

	const canCarry = $derived(previous !== null && lineup.status === 'empty');

	async function carry() {
		carrying = true;
		error = null;
		const result = await onCarry(0);
		carrying = false;
		if (!result.ok) error = result.error;
	}
</script>

<div class="carry" data-match={match.matchId}>
	{#if canCarry}
		<button type="button" class="carry-button" disabled={carrying} onclick={carry}>
			Wie Satz {setNumber - 1}
		</button>
		{#if error}
			<p class="error">{error}</p>
		{/if}
	{/if}
	<Input {setNumber} {team} {teamName} {lineup} {previous} {roster} {saving} {onSave} />
</div>

<style>
	.carry { display: flex; flex-direction: column; gap: 16px; }

	.carry-button {
		min-height: 48px;
		padding: 0 16px;
		border: 1px solid var(--k-line);
		border-radius: 0;
		background: transparent;
		color: var(--k-text);
		font-family: var(--font-sans);
		font-size: 15px;
		font-weight: var(--type-wght-medium);
		cursor: pointer;
	}

	.carry-button:hover:not(:disabled) { border-color: var(--k-text); }
	.carry-button:disabled { opacity: 0.4; cursor: not-allowed; }
	.error { margin: 0; font-size: 13px; color: var(--color-error); }
</style>
