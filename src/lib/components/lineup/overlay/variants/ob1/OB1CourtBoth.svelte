<script lang="ts">
	import type { LineupDisplaySlot, LineupShowTeam } from '$lib/types.js';
	import type { LineupOverlayProps } from '../../../types.js';
	import SingleTeam from './SingleTeam.svelte';
	import {
		SINGLE_TEAM_WIDTH,
		cellKind,
		cellName,
		cellNameSize,
		cellNameWidth,
		centredPosition,
		centredSpace,
		chooseMode,
		courtPlacement,
		displayName,
		fitScale,
		legendItems,
		liberoColumn,
		liberoRows,
		listNameSize,
		listRows,
		orderTeams,
		panelWidth
	} from './layout.js';

	let { show, layoutId, frame, bug }: LineupOverlayProps = $props();

	const GAP = 3;

	const orientation = $derived(frame.orientation);
	const mode = $derived(chooseMode(show.teams));
	const teams = $derived(orderTeams(show.teams, orientation));
	const single = $derived(teams.length === 1 ? teams[0] : null);
	const width = $derived(single ? SINGLE_TEAM_WIDTH : panelWidth(mode, orientation, teams.length, frame.width, bug.x));
	const legend = $derived(legendItems(teams));
	let naturalHeight = $state(0);
	const scale = $derived(fitScale({ width, height: naturalHeight }, centredSpace(orientation, frame, bug, GAP)));
	const position = $derived(
		centredPosition(orientation, frame, bug, GAP, { width: width * scale, height: naturalHeight * scale })
	);

	function stripe(team: LineupShowTeam): string {
		return layoutId === 'classic' ? team.jerseyColor : 'var(--paper)';
	}
</script>

{#snippet head(team: LineupShowTeam, withChips: boolean)}
	<div class="head" style:--stripe={stripe(team)}>
		<span class="team-name">{team.teamName}</span>
		{#if withChips}
			{#each team.liberos.slice(0, 2) as slot, i (i)}
				<span class="chip">
					<span class="chip-label k-mono">LIBERO</span>
					{#if slot.number !== null}<span class="chip-number k-mono">{slot.number}</span>{/if}
					<span class="chip-name">{slot.shortName ?? ''}</span>
				</span>
			{/each}
		{/if}
	</div>
{/snippet}

{#snippet cell(slot: LineupDisplaySlot | undefined, column: number, row: number, libero: boolean)}
	{@const kind = cellKind(slot)}
	{@const name = cellName(slot)}
	<div class="cell {kind}" class:libero style:grid-column={column} style:grid-row={row}>
		{#if libero}<span class="cell-label k-mono">LIBERO</span>{/if}
		{#if kind !== 'empty'}
			<div class="top">
				<span class="number k-mono">{slot?.number ?? ''}</span>
				{#if slot?.captain}<span class="badge k-mono">C</span>{/if}
			</div>
			{#if name}<div class="name" style:font-size="{cellNameSize(name, cellNameWidth(orientation, libero, width))}px">{name}</div>{/if}
		{/if}
	</div>
{/snippet}

{#snippet half(team: LineupShowTeam)}
	<div class="half {team.team} {orientation}">
		{@render head(team, orientation === 'portrait')}
		<div class="grid {orientation}">
			{#each courtPlacement(team.team, orientation) as place (place.index)}
				{@render cell(team.starters[place.index], place.column, place.row, false)}
			{/each}
			{#if orientation === 'landscape'}
				{#each team.liberos.slice(0, 2) as slot, i (i)}
					{@render cell(slot, liberoColumn(team.team), liberoRows(team.liberos.length)[i] + 1, true)}
				{/each}
			{/if}
		</div>
	</div>
{/snippet}

{#snippet listColumn(team: LineupShowTeam)}
	<div class="list-team">
		{@render head(team, false)}
		{#each listRows(team) as slot, i (i)}
			{@render listRow(slot, false)}
		{/each}
		{#each team.liberos.slice(0, 2) as slot, i (i)}
			{@render listRow(slot, true)}
		{/each}
	</div>
{/snippet}

{#snippet listRow(slot: LineupDisplaySlot, libero: boolean)}
	{@const name = displayName(slot)}
	<div class="row" class:libero>
		<span class="row-number k-mono">{slot.number ?? ''}</span>
		<span class="row-name" style:font-size="{listNameSize(name)}px">{name}</span>
		{#if libero}<span class="badge k-mono">L</span>{:else if slot.captain}<span class="badge k-mono">C</span>{/if}
	</div>
{/snippet}

{#if teams.length > 0}
	<!-- Veil over the video so the lineup is what the eye lands on. -->
	<div class="veil"></div>
	<div
		class="clip"
		style:left="{position.left}px"
		style:top="{position.top}px"
		style:width="{width}px"
		style:transform="scale({scale})"
	>
		{#if single}
			<div class="panel single" bind:clientHeight={naturalHeight}>
				<SingleTeam team={single} setNumber={show.setNumber} stripe={stripe(single)} />
			</div>
		{:else}
			<div class="panel" bind:clientHeight={naturalHeight}>
				<div class="title">
					<span class="title-text">STARTING SIX</span>
					<span class="title-set k-mono">SET {show.setNumber}</span>
				</div>
				{#if mode === 'court'}
					<div class="board {orientation}">
						{#each teams as team (team.team)}
							{@render half(team)}
						{/each}
						<div class="net {orientation}"></div>
					</div>
				{:else}
					<div class="lists">
						{#each teams as team (team.team)}
							{@render listColumn(team)}
						{/each}
					</div>
				{/if}
				{#if legend.length > 0}
					<div class="legend">
						{#if legend.includes('captain')}
							<span class="legend-item"><span class="badge k-mono">C</span>CAPTAIN</span>
						{/if}
						{#if legend.includes('libero')}
							<span class="legend-item"><span class="swatch"></span>LIBERO</span>
						{/if}
					</div>
				{/if}
			</div>
		{/if}
	</div>
{/if}

<style>
	.clip {
		position: absolute;
		overflow: hidden;
		transform-origin: 0 0;
		color: var(--paper);
		font-family: var(--font-sans);
	}

	.veil {
		position: absolute;
		inset: 0;
		background: rgba(217, 217, 217, 0.5);
		animation: ob1-in var(--dur-mid) var(--ease-snap);
	}

	.panel {
		background: var(--ink);
		animation: ob1-in var(--dur-mid) var(--ease-snap);
	}

	.panel.single {
		background: none;
	}

	@keyframes ob1-in {
		from {
			opacity: 0;
		}

		to {
			opacity: 1;
		}
	}

	.title {
		display: flex;
		align-items: center;
		justify-content: space-between;
		height: 64px;
		padding: 0 24px;
	}

	.title-text {
		font-size: 28px;
		font-weight: var(--type-wght-display);
		letter-spacing: 0.08em;
	}

	.title-set {
		font-size: 26px;
		color: var(--grey-300);
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px 16px;
		min-height: 64px;
		padding: 6px 24px;
		border-left: 8px solid var(--stripe);
		background: var(--grey-850);
		font-size: 28px;
		font-weight: var(--type-wght-display);
		text-transform: uppercase;
	}

	.team-name {
		margin-right: auto;
		white-space: nowrap;
	}

	.chip {
		display: flex;
		align-items: baseline;
		gap: 10px;
		padding: 6px 12px;
		background: var(--cool);
		font-size: 28px;
	}

	.chip-label {
		font-size: 20px;
		font-weight: var(--type-wght-regular);
		letter-spacing: 0.08em;
	}

	.chip-number {
		font-size: 36px;
		font-weight: var(--type-wght-bold);
	}

	.board {
		display: flex;
	}

	.board.portrait {
		flex-direction: column;
	}

	.half {
		display: flex;
		flex-direction: column;
	}

	.half.guest.landscape,
	.half.home.portrait {
		order: 2;
	}

	.half.home.portrait .head {
		order: 2;
	}

	.net {
		order: 1;
	}

	.net.landscape {
		flex: none;
		width: 12px;
		margin: 64px 10px 0;
		background: var(--grey-300);
	}

	.net.portrait {
		height: 12px;
		margin: 0 14px;
		background: var(--grey-300);
	}

	.grid {
		display: grid;
		gap: 4px;
		padding: 8px 0;
	}

	.grid.landscape {
		grid-template-columns: 232px 276px 276px;
		grid-auto-rows: 184px;
	}

	.half.guest .grid.landscape {
		grid-template-columns: 276px 276px 232px;
	}

	.grid.portrait {
		grid-template-columns: repeat(3, 1fr);
		grid-auto-rows: 170px;
		padding: 8px 14px;
	}

	.cell {
		position: relative;
		display: flex;
		flex-direction: column;
		padding: var(--pad-top, 44px) 16px 0;
		border: 1px solid var(--grey-800);
		background: var(--ink);
		overflow: hidden;
	}

	.grid.portrait .cell {
		--pad-top: 20px;
	}

	.cell.libero {
		border-color: var(--cool);
		background: var(--cool);
	}

	.half.home .cell.libero {
		margin-right: 12px;
	}

	.half.guest .cell.libero {
		margin-left: 12px;
	}

	.cell-label {
		position: absolute;
		top: 12px;
		left: 16px;
		font-size: 22px;
		letter-spacing: 0.08em;
	}

	.top {
		display: flex;
		align-items: center;
		gap: 12px;
		height: 56px;
	}

	.number {
		font-size: 56px;
		font-weight: var(--type-wght-bold);
		line-height: 56px;
	}

	.cell.numberOnly {
		justify-content: center;
		padding-top: 0;
	}

	.cell.numberOnly .number {
		font-size: 72px;
		line-height: 72px;
	}

	.cell.numberOnly .top {
		height: 72px;
	}

	.name {
		margin-top: 10px;
		font-weight: var(--type-wght-display);
		line-height: 1.15;
		text-transform: uppercase;
		overflow-wrap: anywhere;
	}

	.badge {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 34px;
		height: 34px;
		padding: 0 6px;
		background: var(--paper);
		color: var(--ink);
		font-size: 24px;
		font-weight: var(--type-wght-bold);
	}

	.lists {
		display: flex;
	}

	.list-team {
		flex: 1;
		min-width: 0;
	}

	.list-team + .list-team {
		border-left: 2px solid var(--grey-700);
	}

	.row {
		display: flex;
		align-items: center;
		gap: 16px;
		height: 64px;
		padding: 0 20px;
		border-top: 1px solid var(--grey-700);
	}

	.row.libero {
		background: var(--cool);
	}

	.row-number {
		width: 56px;
		font-size: 38px;
		font-weight: var(--type-wght-bold);
		text-align: right;
	}

	.row-name {
		flex: 1;
		min-width: 0;
		font-weight: var(--type-wght-bold);
		text-transform: uppercase;
		white-space: nowrap;
	}

	.legend {
		display: flex;
		align-items: center;
		gap: 32px;
		height: 56px;
		padding: 0 24px;
		color: var(--grey-300);
		font-size: 22px;
		font-weight: var(--type-wght-medium);
		letter-spacing: 0.08em;
	}

	.legend-item {
		display: flex;
		align-items: center;
		gap: 12px;
	}

	.legend .badge {
		min-width: 28px;
		height: 28px;
		font-size: 20px;
	}

	.swatch {
		width: 22px;
		height: 22px;
		background: var(--cool);
	}
</style>
