<script lang="ts">
	import type { LineupShowTeam } from '$lib/types.js';
	import { cellKind, displayName, singleTeamCells } from './layout.js';

	let { team, setNumber, stripe }: { team: LineupShowTeam; setNumber: number; stripe: string } = $props();

	const cells = $derived(singleTeamCells(team));
	const liberos = $derived(team.liberos.slice(0, 2).filter((slot) => cellKind(slot) !== 'empty'));
</script>

<div class="single">
	<div class="stripe" style:background={stripe}></div>
	<div class="content">
		<div class="title">
			<span class="title-text">Aufstellung</span>
			<span class="title-team">{team.teamName}</span>
			<span class="title-set">SET {setNumber}</span>
		</div>
		<div class="field">
			{#if team.hasPositions}
				<div class="net">Netz</div>
			{/if}
			<div class="grid">
				{#each cells as place (place.index)}
					{@const slot = team.starters[place.index]}
					{@const name = displayName(slot)}
					<div class="cell" style:grid-column={place.column} style:grid-row={place.row}>
						{#if cellKind(slot) !== 'empty'}
							<div class="number-row">
								{#if slot.number !== null}<span class="number">{slot.number}</span>{/if}
								{#if slot.captain}<span class="captain">C</span>{/if}
							</div>
							{#if name}<div class="name">{name}</div>{/if}
						{/if}
					</div>
				{/each}
			</div>
		</div>
		{#if liberos.length > 0}
			<div class="libero">
				<span class="libero-label">LIBERO</span>
				{#each liberos as slot, i (i)}
					<span class="libero-player">
						{#if slot.number !== null}<span class="number">{slot.number}</span>{/if}
						<span class="libero-name">{displayName(slot)}</span>
					</span>
				{/each}
			</div>
		{/if}
	</div>
</div>

<style>
	/* Colours and sizes are the Classic scoreboard values of the design, not brand tokens. */
	.single {
		display: flex;
		align-items: stretch;
		width: 916px;
		color: #fff;
		font-family: var(--font-sans);
		font-weight: 800;
		line-height: normal;
	}

	.stripe {
		flex: none;
		width: 10px;
	}

	.content {
		display: flex;
		flex-direction: column;
		gap: 3px;
		width: 906px;
	}

	.title {
		display: flex;
		align-items: center;
		gap: 16px;
		height: 56px;
		padding: 0 24px;
		background: #0a0a0a;
		font-size: 26px;
		white-space: nowrap;
	}

	.title-text {
		letter-spacing: 2.6px;
	}

	.title-team {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		color: rgba(255, 255, 255, 0.6);
		letter-spacing: 1.04px;
		text-transform: uppercase;
	}

	.title-set {
		color: rgba(255, 255, 255, 0.6);
		font-size: 22px;
		letter-spacing: 1.76px;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 3px;
		background: #0a0a0a;
	}

	.net {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 24px;
		background: #2a2a2a;
		color: rgba(255, 255, 255, 0.7);
		font-size: 14px;
		letter-spacing: 4.2px;
	}

	.grid {
		display: grid;
		grid-template-columns: repeat(3, 300px);
		grid-auto-rows: 156px;
		gap: 3px;
	}

	.cell {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 12px 16px;
		background: #1a1a1a;
		overflow: hidden;
	}

	.number-row {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 53px;
	}

	.number {
		font-size: 44px;
		font-variant-numeric: tabular-nums;
	}

	.captain {
		display: flex;
		align-items: center;
		justify-content: center;
		box-sizing: border-box;
		width: 28px;
		height: 28px;
		border: 2px solid #fff;
		font-size: 17px;
	}

	.name {
		font-size: 32px;
		font-weight: 700;
		line-height: 37px;
		overflow-wrap: anywhere;
	}

	.libero {
		display: flex;
		align-items: center;
		gap: 20px;
		height: 72px;
		padding: 0 24px 0 34px;
		background: #1a1a1a;
		white-space: nowrap;
		overflow: hidden;
	}

	.libero-label {
		color: rgba(255, 255, 255, 0.7);
		font-size: 16px;
		letter-spacing: 1.6px;
	}

	.libero-player {
		display: flex;
		align-items: center;
		gap: 20px;
	}

	.libero-player + .libero-player {
		margin-left: 20px;
	}

	.libero-name {
		font-size: 32px;
		font-weight: 700;
	}
</style>
