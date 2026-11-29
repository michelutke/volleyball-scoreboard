<script lang="ts">
	import type { LineupOverlayProps } from '../../../types.js';

	let { show, bug }: LineupOverlayProps = $props();

	const GAP = 16;
</script>

<div class="panel" style:left="{bug.x}px" style:top="{bug.y + bug.height + GAP}px">
	<div class="title k-mono">
		<span>STARTING SIX</span>
		<span>SET {show.setNumber}</span>
	</div>
	<div class="teams">
		{#each show.teams as team (team.team)}
			<div class="team">
				<div class="team-name" style:border-left-color={team.jerseyColor}>{team.teamName}</div>
				{#each team.starters as slot, i (i)}
					<div class="row">
						<span class="number k-mono">{slot.number ?? ''}</span>
						<span class="name">{slot.shortName ?? ''}</span>
						{#if slot.captain}<span class="mark k-mono">C</span>{/if}
					</div>
				{/each}
				{#each team.liberos as slot, i (i)}
					<div class="row libero">
						<span class="number k-mono">{slot.number ?? ''}</span>
						<span class="name">{slot.shortName ?? ''}</span>
						<span class="mark k-mono">L</span>
					</div>
				{/each}
			</div>
		{/each}
	</div>
</div>

<style>
	.panel {
		position: absolute;
		display: flex;
		flex-direction: column;
		color: var(--paper);
		font-family: var(--font-sans);
	}

	.title {
		display: flex;
		justify-content: space-between;
		gap: 32px;
		padding: 10px 20px;
		background: var(--paper);
		color: var(--ink);
		font-size: 26px;
		font-weight: var(--type-wght-bold);
		letter-spacing: 0.08em;
	}

	.teams { display: flex; align-items: flex-start; gap: 0; }

	.team { width: 400px; background: var(--ink); }
	.team + .team { border-left: 2px solid var(--grey-700); }

	.team-name {
		padding: 12px 20px;
		border-left: 8px solid var(--paper);
		background: var(--grey-700);
		font-size: 28px;
		font-weight: var(--type-wght-display);
		letter-spacing: 0.02em;
		text-transform: uppercase;
		white-space: nowrap;
	}

	.row {
		display: flex;
		align-items: center;
		gap: 16px;
		padding: 6px 20px;
		min-height: 48px;
		border-top: 1px solid var(--grey-700);
	}

	.row.libero { background: var(--cool); }

	.number {
		width: 56px;
		font-size: 34px;
		font-weight: var(--type-wght-bold);
		text-align: right;
	}

	.name {
		flex: 1;
		font-size: 28px;
		font-weight: var(--type-wght-medium);
		white-space: nowrap;
	}

	.mark {
		padding: 0 8px;
		border: 2px solid var(--paper);
		font-size: 22px;
		font-weight: var(--type-wght-bold);
	}
</style>
