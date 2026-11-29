<script lang="ts">
	import { untrack } from 'svelte';
	import { dev } from '$app/environment';
	import { page } from '$app/state';
	import { KSegmented } from '$lib/components/k/index.js';
	import { lineupFor } from '$lib/lineup.js';
	import type { ApiResult, LineupApi } from '$lib/lineup-client.js';
	import { openMatchStream } from '$lib/match-stream.js';
	import type { Lineup, LineupMatchInfo, RosterResult, Rosters, SSEEvent, Team } from '$lib/types.js';
	import { carryInto, defaultSideChoice, errorText, filledSides, keepIfUnchanged, sidesOf, STATUS_LABEL, type SideChoice } from './card-state.js';
	import GuardedInput from './GuardedInput.svelte';
	import { LINEUP_CARRY_VARIANTS } from './carry/index.js';
	import { LINEUP_INPUT_VARIANTS } from './input/index.js';
	import LineupVariantSwitcher from './LineupVariantSwitcher.svelte';
	import { logVariantError, pickVariant, SHIPPED_INPUT_VARIANT } from './registry.js';

	let { match, api }: { match: LineupMatchInfo; api: LineupApi } = $props();

	const SHOW_DURATION_SEC = 20;
	const REFETCH_DELAY_MS = 300;
	const SET_OPTIONS = ['1', '2', '3', '4', '5'].map((value) => ({ value, label: value }));
	const SIDE_OPTIONS: { value: SideChoice; label: string }[] = [
		{ value: 'home', label: 'Heim' },
		{ value: 'guest', label: 'Gast' },
		{ value: 'both', label: 'Beide' }
	];
	const NO_ROSTER: RosterResult = { source: 'none', players: [], message: null };
	const NO_ROSTER_AVAILABLE: RosterResult = { source: 'none', players: [], message: 'Kader nicht verfügbar, Nummern von Hand eingeben' };

	const currentSet = $derived(match.currentSet);
	const matchId = $derived(match.matchId);
	let selectedSet = $state(untrack(() => match.currentSet));
	let selectedTeam = $state<Team>('home');
	let lineups = $state.raw<Lineup[]>([]);
	let rosters = $state<Rosters | null>(null);
	let showEndsAt = $state<number | null>(null);
	let now = $state(Date.now());
	let sideChoice = $state<SideChoice | null>(null);
	let saving = $state(false);
	// Variants are not rendered on the server: a boundary cannot catch an error there.
	let mounted = $state(false);
	let error = $state<string | null>(null);

	const teamName = (team: Team): string => (team === 'home' ? match.homeTeamName : match.guestTeamName);
	let cachedLineup: Lineup | null = null;
	let cachedPrevious: Lineup | null = null;
	const lineup = $derived.by((): Lineup => {
		cachedLineup = keepIfUnchanged(cachedLineup, lineupFor(lineups, selectedSet, selectedTeam));
		return cachedLineup;
	});
	const previous = $derived.by((): Lineup | null => {
		if (selectedSet < 2) return null;
		const earlier = lineupFor(lineups, selectedSet - 1, selectedTeam);
		if (earlier.status === 'empty') return null;
		cachedPrevious = keepIfUnchanged(cachedPrevious, earlier);
		return cachedPrevious;
	});
	const roster = $derived(rosters?.[selectedTeam] ?? NO_ROSTER);
	const effectiveChoice = $derived(sideChoice ?? defaultSideChoice(lineups, selectedSet));
	const choiceReady = $derived(sidesOf(effectiveChoice).every((team) => filledSides(lineups, selectedSet).includes(team)));
	const secondsLeft = $derived(showEndsAt === null ? 0 : Math.max(0, Math.ceil((showEndsAt - now) / 1000)));

	const requestedInput = $derived(page.url.searchParams.get('lineupInput'));
	const requestedCarry = $derived(page.url.searchParams.get('lineupCarry'));
	const inputHasPositions = $derived(pickVariant(LINEUP_INPUT_VARIANTS, requestedInput, dev, SHIPPED_INPUT_VARIANT).hasPositions);
	const carryVariant = $derived(pickVariant(LINEUP_CARRY_VARIANTS, requestedCarry, dev));
	const Carry = $derived(carryVariant.component);

	function applyShow(show: { remainingMs: number } | null) {
		now = Date.now();
		showEndsAt = show ? now + show.remainingMs : null;
	}

	async function refresh() {
		const result = await api.load();
		if (!result.ok) {
			error = errorText(result);
			return;
		}
		lineups = result.data.lineups;
		applyShow(result.data.show);
	}

	async function loadRosters() {
		const result = await api.rosters();
		if (result.ok) {
			rosters = result.data;
			return;
		}
		console.error(`[lineup] rosters failed status=${result.status}: ${result.error}`);
		rosters = { home: NO_ROSTER_AVAILABLE, guest: NO_ROSTER_AVAILABLE };
	}

	$effect(() => {
		mounted = true;
	});

	$effect(() => {
		selectedSet = currentSet;
	});

	$effect(() => {
		refresh();
		loadRosters();
	});

	$effect(() => {
		let timer: ReturnType<typeof setTimeout> | null = null;
		const close = openMatchStream(matchId, {
			onEvent: (event: SSEEvent) => {
				if (event.type === 'lineupShow') applyShow(event.data);
				if (event.type !== 'lineup') return;
				if (timer) clearTimeout(timer);
				timer = setTimeout(refresh, REFETCH_DELAY_MS);
			}
		});
		return () => {
			if (timer) clearTimeout(timer);
			close();
		};
	});

	$effect(() => {
		if (showEndsAt === null) return;
		const interval = setInterval(() => {
			now = Date.now();
			if (showEndsAt !== null && now >= showEndsAt) showEndsAt = null;
		}, 1000);
		return () => clearInterval(interval);
	});

	async function onSave(input: Parameters<LineupApi['save']>[2]): Promise<ApiResult<Lineup>> {
		saving = true;
		error = null;
		const result = await api.save(selectedSet, selectedTeam, input);
		saving = false;
		if (result.ok) await refresh();
		else error = errorText(result);
		return result;
	}

	async function onCarry(rotate: number, overwrite = false): Promise<ApiResult<Lineup>> {
		error = null;
		const result = await carryInto(api, selectedSet, selectedTeam, rotate, overwrite);
		if (result.ok) await refresh();
		else error = result.error;
		return result;
	}

	async function show() {
		error = null;
		const result = await api.show({ setNumber: selectedSet, sides: sidesOf(effectiveChoice), durationSec: SHOW_DURATION_SEC });
		if (result.ok) applyShow(result.data.show);
		else error = errorText(result);
	}

	async function hide() {
		error = null;
		const result = await api.hide();
		if (result.ok) showEndsAt = null;
		else error = errorText(result);
	}
</script>

<section class="card">
	<div class="card-header">
		<h2>Startaufstellung</h2>
	</div>
	<div class="card-body">
		<div class="selectors">
			<KSegmented
				ariaLabel="Satz"
				options={SET_OPTIONS}
				value={String(selectedSet)}
				onChange={(value) => (selectedSet = parseInt(value, 10))}
			/>
		</div>

		<div class="tabs" role="tablist">
			{#each ['home', 'guest'] as const as team (team)}
				<button
					type="button"
					role="tab"
					class="tab"
					class:active={selectedTeam === team}
					aria-selected={selectedTeam === team}
					onclick={() => (selectedTeam = team)}
				>
					<span class="tab-side k-mono">{team === 'home' ? 'Heim' : 'Gast'}</span>
					<span class="tab-name">{teamName(team)}</span>
					<span class="chip k-mono" class:filled={lineupFor(lineups, selectedSet, team).status !== 'empty'}>
						{STATUS_LABEL[lineupFor(lineups, selectedSet, team).status]}
					</span>
				</button>
			{/each}
		</div>

		{#key `${selectedSet}-${selectedTeam}`}
			{#if mounted}
				<svelte:boundary onerror={(error) => logVariantError('carry', carryVariant.id, error)}>
					<Carry
						{match}
						Input={GuardedInput}
						{inputHasPositions}
						setNumber={selectedSet}
						team={selectedTeam}
						teamName={teamName(selectedTeam)}
						{lineup}
						{previous}
						{roster}
						{saving}
						{onSave}
						{onCarry}
					/>
					{#snippet failed()}{/snippet}
				</svelte:boundary>
			{/if}
		{/key}
	</div>

	<div class="card-foot">
		<div class="show-row">
			<span class="show-title">Im Stream zeigen</span>
			<KSegmented ariaLabel="Teams im Stream" options={SIDE_OPTIONS} value={effectiveChoice} onChange={(value) => (sideChoice = value)} />
		</div>
		<div class="show-row">
			{#if showEndsAt !== null}
				<span class="countdown k-mono">Sichtbar noch {secondsLeft} s</span>
				<button type="button" class="action" onclick={hide}>Ausblenden</button>
			{:else}
				<button type="button" class="action primary" disabled={!choiceReady} onclick={show}>Zeigen</button>
				<span class="duration k-mono">{SHOW_DURATION_SEC} s</span>
			{/if}
		</div>
		{#if error}
			<p class="error">{error}</p>
		{/if}
	</div>

	{#if dev}
		<LineupVariantSwitcher {matchId} />
	{/if}
</section>

<style>
	.card {
		grid-column: 1 / -1;
		background: var(--k-surface-alt);
		border: 1px solid var(--k-line);
		border-radius: 0;
		overflow: hidden;
		color: var(--k-text);
		font-family: var(--font-sans);
	}

	.card-header {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 14px 20px;
		border-bottom: 1px solid var(--k-line);
		font-family: var(--font-display);
		font-weight: var(--type-wght-bold);
		font-size: 15px;
		letter-spacing: -0.01em;
	}

	.card-header h2 { margin: 0; font-size: 15px; letter-spacing: -0.01em; }

	.card-body { padding: 16px 20px; display: flex; flex-direction: column; gap: 16px; }

	.tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }

	.tab {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 4px;
		min-width: 0;
		padding: 10px 12px;
		border: 1px solid var(--k-line);
		border-radius: 0;
		background: transparent;
		color: var(--k-text);
		font-family: var(--font-sans);
		text-align: left;
		cursor: pointer;
	}

	.tab.active { border-color: var(--k-text); background: var(--k-surface); }

	.tab-side {
		font-size: 10px;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--k-text-dim);
	}

	.tab-name {
		max-width: 100%;
		font-size: 14px;
		font-weight: var(--type-wght-display);
		text-transform: uppercase;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.chip {
		padding: 2px 6px;
		border: 1px solid var(--k-line);
		font-size: 10px;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--k-text-dim);
	}

	.chip.filled { border-color: var(--k-text); color: var(--k-text); }

	.card-foot {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 16px 20px;
		border-top: 1px solid var(--k-line);
	}

	.show-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
	.show-title { font-size: 14px; font-weight: var(--type-wght-bold); }
	.countdown { font-size: 13px; letter-spacing: 0.04em; }
	.duration { font-size: 11px; letter-spacing: 0.08em; color: var(--k-text-dim); }

	.action {
		min-height: 44px;
		padding: 0 20px;
		border: 1px solid var(--k-line);
		border-radius: 0;
		background: transparent;
		color: var(--k-text);
		font-family: var(--font-sans);
		font-size: 14px;
		font-weight: var(--type-wght-medium);
		cursor: pointer;
	}

	.action.primary { border-color: var(--k-text); background: var(--k-text); color: var(--k-surface); }
	.action:disabled { opacity: 0.4; cursor: not-allowed; }

	.error { margin: 0; font-size: 13px; color: var(--color-error); }
</style>
