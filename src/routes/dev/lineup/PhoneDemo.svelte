<script lang="ts">
	import { untrack } from 'svelte';
	import { logVariantError } from '$lib/components/lineup/registry.js';
	import type { LineupCarryVariant, LineupInputVariant } from '$lib/components/lineup/types.js';
	import { createMemoryLineupApi, type ApiResult } from '$lib/lineup-client.js';
	import { SAMPLE_LINEUPS_SET1, SAMPLE_MATCH, SAMPLE_ROSTERS } from '$lib/lineup-sample.js';
	import { lineupFor } from '$lib/lineup.js';
	import type { Lineup, LineupInput, Team } from '$lib/types.js';

	let { input, carry = null }: { input: LineupInputVariant; carry?: LineupCarryVariant | null } = $props();

	const team: Team = 'home';
	const setNumber = untrack(() => (carry ? 2 : 1));
	const api = createMemoryLineupApi({
		lineups: untrack(() => (carry ? SAMPLE_LINEUPS_SET1 : [])),
		rosters: SAMPLE_ROSTERS,
		currentSet: setNumber
	});

	let lineups = $state<Lineup[]>([]);
	let saving = $state(false);
	let mounted = $state(false);

	const lineup = $derived(lineupFor(lineups, setNumber, team));
	const previous = $derived.by((): Lineup | null => {
		const earlier = lineupFor(lineups, setNumber - 1, team);
		return setNumber > 1 && earlier.status !== 'empty' ? earlier : null;
	});

	async function refresh() {
		const result = await api.load();
		if (result.ok) lineups = result.data.lineups;
	}

	async function onSave(value: LineupInput): Promise<ApiResult<Lineup>> {
		saving = true;
		const result = await api.save(setNumber, team, value);
		saving = false;
		await refresh();
		return result;
	}

	async function onCarry(rotate: number, overwrite = false): Promise<ApiResult<Lineup>> {
		const result = await api.carry({ toSet: setNumber, team, rotate, overwrite });
		await refresh();
		return result.ok ? { ok: true, data: result.data.lineups[0] } : result;
	}

	$effect(() => {
		mounted = true;
		refresh();
	});

	const Input = $derived(input.component);
	const Carry = $derived(carry?.component ?? null);
</script>

<div class="phone">
	{#if mounted}
	<svelte:boundary onerror={(error) => logVariantError(carry ? 'carry' : 'input', carry?.id ?? input.id, error)}>
		{#if Carry}
			<Carry
				match={SAMPLE_MATCH}
				{Input}
				inputHasPositions={input.hasPositions}
				{setNumber}
				{team}
				teamName={SAMPLE_MATCH.homeTeamName}
				{lineup}
				{previous}
				roster={SAMPLE_ROSTERS.home}
				{saving}
				{onSave}
				{onCarry}
			/>
		{:else}
			<Input
				{setNumber}
				{team}
				teamName={SAMPLE_MATCH.homeTeamName}
				{lineup}
				{previous}
				roster={SAMPLE_ROSTERS.home}
				{saving}
				{onSave}
			/>
		{/if}
		{#snippet failed()}{/snippet}
	</svelte:boundary>
	{/if}
</div>

<style>
	.phone {
		width: 390px;
		padding: 16px;
		background: var(--k-surface);
		border: 1px solid var(--k-line);
		color: var(--k-text);
		font-family: var(--font-sans);
	}
</style>
