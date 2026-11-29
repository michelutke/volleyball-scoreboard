<script lang="ts">
	import { untrack } from 'svelte';
	import { courtCells, lineupVersion, POSITION_LABELS, resolveFromRoster, rosterFullName, validateLineup } from '$lib/lineup.js';
	import { issueText, parseNumber, toDraft, toInput, toggleCaptain, type LineupDraft } from './draft.js';
	import type { LineupInputProps } from '../../../types.js';

	let { setNumber, team, lineup, roster, saving, onSave }: LineupInputProps = $props();

	const COURT = courtCells('bottom');
	const LIBERO_LABELS = ['Libero', 'Libero 2'];

	let draft = $state<LineupDraft>(untrack(() => toDraft(lineup)));
	let touched = $state(false);
	let error = $state<string | null>(null);

	const version = $derived(lineupVersion(lineup));

	$effect(() => {
		version;
		untrack(() => {
			draft = toDraft(lineup);
			touched = false;
			error = null;
		});
	});

	const resolved = $derived(resolveFromRoster(toInput(draft, true), roster.players));
	const issues = $derived(validateLineup(resolved));

	function rosterNameOf(text: string): string | null {
		const number = parseNumber(text);
		if (number === null) return null;
		const player = roster.players.find((p) => p.number === number);
		return player ? rosterFullName(player) : null;
	}

	async function save() {
		error = null;
		const result = await onSave(resolved);
		if (!result.ok) error = result.error;
	}
</script>

{#snippet slotFields(slot: LineupDraft['starters'][number], label: string, libero: boolean, captainIndex: number | null)}
	<div class="slot" class:libero>
		<span class="slot-label k-mono">{label}</span>
		<input
			class="field k-mono"
			inputmode="numeric"
			maxlength="2"
			placeholder="Nr."
			aria-label="Nummer {label}"
			bind:value={slot.number}
			oninput={() => (touched = true)}
		/>
		{#if rosterNameOf(slot.number)}
			<span class="resolved">{rosterNameOf(slot.number)}</span>
		{:else}
			<input
				class="field"
				placeholder="Name"
				aria-label="Name {label}"
				bind:value={slot.name}
				oninput={() => (touched = true)}
			/>
		{/if}
		{#if captainIndex !== null}
			<button
				type="button"
				class="captain"
				class:active={resolved.starters[captainIndex].captain}
				aria-pressed={resolved.starters[captainIndex].captain}
				onclick={() => {
					draft = toggleCaptain(draft, captainIndex);
					touched = true;
				}}
			>
				Captain
			</button>
		{/if}
	</div>
{/snippet}

<div class="input" data-set={setNumber} data-team={team}>
	{#if roster.source === 'none' && roster.message}
		<p class="hint">{roster.message}</p>
	{/if}

	<div class="court">
		{#each COURT as cell (cell.index)}
			<div class="cell" style:grid-column={cell.column + 1} style:grid-row={cell.row + 1}>
				{@render slotFields(draft.starters[cell.index], POSITION_LABELS[cell.index], false, cell.index)}
			</div>
		{/each}
	</div>

	<div class="liberos">
		{#each draft.liberos as slot, i (i)}
			{@render slotFields(slot, LIBERO_LABELS[i], true, null)}
		{/each}
	</div>

	{#if touched && issues.length > 0}
		<ul class="issues">
			{#each issues as issue}
				<li>{issueText(issue)}</li>
			{/each}
		</ul>
	{/if}
	{#if error}
		<p class="error">{error}</p>
	{/if}

	<button type="button" class="save" disabled={issues.length > 0 || saving} onclick={save}>
		{saving ? 'Speichert' : 'Speichern'}
	</button>
</div>

<style>
	.input { display: flex; flex-direction: column; gap: 16px; }

	.court {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 8px;
	}

	.cell { min-width: 0; }

	.liberos { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }

	.slot {
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-width: 0;
		padding: 10px;
		border: 1px solid var(--k-line);
		background: var(--k-surface);
	}

	.slot.libero { border-color: var(--cool); }

	.slot-label {
		font-size: 11px;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--k-text-dim);
	}

	.slot.libero .slot-label { color: var(--cool-soft); }

	.field {
		width: 100%;
		min-width: 0;
		padding: 10px;
		border: 1px solid var(--k-line);
		border-radius: 0;
		background: var(--k-surface-alt);
		color: var(--k-text);
		font-family: var(--font-sans);
		font-size: 16px;
	}

	.field.k-mono { font-family: var(--font-mono); font-size: 20px; font-weight: var(--type-wght-bold); }
	.field:focus { outline: none; border-color: var(--color-focus); box-shadow: 0 0 0 1px var(--color-focus); }

	.resolved {
		min-height: 20px;
		font-size: 13px;
		color: var(--k-text-mute);
		overflow-wrap: anywhere;
	}

	.captain {
		padding: 6px 8px;
		border: 1px solid var(--k-line);
		border-radius: 0;
		background: transparent;
		color: var(--k-text-mute);
		font-family: var(--font-mono);
		font-size: 11px;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		cursor: pointer;
	}

	.captain.active { background: var(--k-text); border-color: var(--k-text); color: var(--k-surface); }

	.hint, .error, .issues { margin: 0; font-size: 13px; }
	.hint { color: var(--k-text-mute); }
	.error { color: var(--color-error); }
	.issues { padding-left: 18px; color: var(--color-warning); }

	.save {
		min-height: 48px;
		border: 1px solid var(--k-text);
		border-radius: 0;
		background: var(--k-text);
		color: var(--k-surface);
		font-family: var(--font-sans);
		font-size: 16px;
		font-weight: var(--type-wght-bold);
		cursor: pointer;
	}

	.save:disabled { opacity: 0.4; cursor: not-allowed; }
</style>
