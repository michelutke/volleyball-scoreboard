<script lang="ts">
	import { untrack } from 'svelte';
	import { courtCells, lineupVersion, resolveFromRoster, validateLineup } from '$lib/lineup.js';
	import {
		availablePlayers,
		clearSlot,
		entryIsDuplicate,
		entryNumber,
		issueText,
		keypadOnly,
		liberoCellView,
		liberoNames,
		needsNumber,
		nextEmptyStarter,
		placeSlot,
		playerChipText,
		pressKey,
		sheetTitle,
		slotAt,
		slotFromNumber,
		slotFromPlayer,
		slotWithNumber,
		starterCellView,
		targetAfterPick,
		toCourtDraft,
		toCourtInput,
		toggleCaptain,
		toggleTarget,
		type CellView,
		type CourtDraft,
		type Target
	} from './court-tap.js';
	import type { RosterPlayer } from '$lib/types.js';
	import type { LineupInputProps } from '../../../types.js';

	let { setNumber, team, lineup, roster, saving, onSave }: LineupInputProps = $props();

	const COURT = courtCells('bottom');
	const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'delete', '0', 'set'];

	let draft = $state<CourtDraft>(untrack(() => toCourtDraft(lineup)));
	let target = $state<Target | null>(null);
	let padOpen = $state(false);
	let entry = $state('');
	// Set after a player without number was picked into an empty cell: the next step is her number.
	let advanceAfterNumber = $state(false);
	let touched = $state(false);
	let error = $state<string | null>(null);

	const version = $derived(lineupVersion(lineup));

	$effect(() => {
		version;
		untrack(() => {
			draft = toCourtDraft(lineup);
			target = null;
			padOpen = false;
			entry = '';
			advanceAfterNumber = false;
			touched = false;
			error = null;
		});
	});

	const shown = $derived(
		resolveFromRoster({ hasPositions: true, starters: draft.starters, liberos: draft.liberos }, roster.players)
	);
	const input = $derived(toCourtInput({ starters: shown.starters, liberos: shown.liberos }));
	const issues = $derived(validateLineup(input));
	const players = $derived(availablePlayers(draft, roster.players));
	const showPad = $derived(padOpen || keypadOnly(draft, roster.players));
	const duplicate = $derived(target !== null && entryIsDuplicate(draft, target, entry));
	const targetSlot = $derived(
		target === null ? null : target.kind === 'starter' ? shown.starters[target.index] : shown.liberos[target.index]
	);
	const targetFilled = $derived(targetSlot !== null && (targetSlot.number !== null || targetSlot.name !== null));
	const numbering = $derived(showPad && needsNumber(targetSlot));

	function tapCell(tapped: Target) {
		target = toggleTarget(target, tapped);
		// A named player without a number: the keypad comes first, the roster is one tap away.
		padOpen = target !== null && needsNumber(slotAt(draft, target));
		entry = '';
		advanceAfterNumber = false;
	}

	function place(slot: ReturnType<typeof slotFromPlayer>) {
		if (target === null) return;
		const next = placeSlot(draft, target, slot);
		const following = targetAfterPick(draft, next, target);
		draft = next;
		target = following;
		padOpen = false;
		entry = '';
		advanceAfterNumber = false;
		touched = true;
	}

	/** A player without a roster number stays selected and the keypad opens for her number. */
	function pickPlayer(player: RosterPlayer) {
		if (target === null) return;
		if (player.number !== null) {
			place(slotFromPlayer(player));
			return;
		}
		advanceAfterNumber = target.kind === 'starter' && !targetFilled;
		draft = placeSlot(draft, target, slotFromPlayer(player));
		padOpen = true;
		entry = '';
		touched = true;
	}

	/** Leaves the cell after the number step: on to the next empty cell, or the sheet closes. */
	function leaveNumberStep(next: CourtDraft, from: Target) {
		target = advanceAfterNumber ? nextEmptyStarter(next, from.index) : null;
		padOpen = false;
		entry = '';
		advanceAfterNumber = false;
	}

	function pressPad(key: string) {
		if (key !== 'set') {
			entry = pressKey(entry, key);
			return;
		}
		const number = entryNumber(entry);
		if (number === null || duplicate || target === null) return;
		if (!needsNumber(slotAt(draft, target)) && !targetFilled) {
			place(slotFromNumber(number, roster.players));
			return;
		}
		const next = placeSlot(draft, target, slotWithNumber(slotAt(draft, target), number, roster.players));
		draft = next;
		touched = true;
		leaveNumberStep(next, target);
	}

	function clearTarget() {
		if (target === null) return;
		draft = clearSlot(draft, target);
		entry = '';
		touched = true;
	}

	function flipCaptain() {
		if (target === null || target.kind !== 'starter') return;
		draft = toggleCaptain(draft, target.index);
		touched = true;
	}

	async function save() {
		error = null;
		const result = await onSave(input);
		if (!result.ok) error = result.error;
	}

	function cellLabel(view: CellView): string {
		return [view.label, view.filled ? view.number : 'leer', view.name].filter(Boolean).join(', ');
	}

	function isSelected(kind: Target['kind'], index: number): boolean {
		return target !== null && target.kind === kind && target.index === index;
	}
</script>

<div class="input" data-set={setNumber} data-team={team}>
	{#if roster.source === 'none' && roster.message}
		<p class="hint">{roster.message}</p>
	{/if}

	<div class="half">
		<div class="net k-mono">Netz</div>
		<div class="court">
			{#each COURT as cell (cell.index)}
				{@const view = starterCellView(shown.starters[cell.index], cell.index)}
				<button
					type="button"
					class="cell"
					class:selected={isSelected('starter', cell.index)}
					class:empty={!view.filled}
					style:grid-column={cell.column + 1}
					style:grid-row={cell.row + 1}
					aria-pressed={isSelected('starter', cell.index)}
					aria-label={cellLabel(view)}
					onclick={() => tapCell({ kind: 'starter', index: cell.index })}
				>
					<span class="cell-head k-mono">
						<span>{view.label}</span>
						<span class="tags">
							{#if view.captain}<span class="tag">C</span>{/if}
							{#if view.service}<span class="tag service">Service</span>{/if}
						</span>
					</span>
					<span class="cell-number k-mono">{view.number}</span>
					<span class="cell-name">{view.name}</span>
				</button>
			{/each}
		</div>
	</div>

	<div class="liberos">
		<span class="libero-title k-mono">Libero</span>
		{#each shown.liberos as slot, i (i)}
			{@const view = liberoCellView(slot, i)}
			<button
				type="button"
				class="libero-cell k-mono"
				class:selected={isSelected('libero', i)}
				class:filled={view.filled}
				aria-pressed={isSelected('libero', i)}
				aria-label={cellLabel(view)}
				onclick={() => tapCell({ kind: 'libero', index: i })}
			>
				{view.number}
			</button>
		{/each}
		<span class="libero-names">{liberoNames(shown)}</span>
	</div>

	<div class="sheet" aria-live="polite">
		{#if target === null}
			<p class="sheet-hint">Feld antippen, dann Spielerin wählen.</p>
		{:else}
			<div class="sheet-head">
				<p class="sheet-title">{sheetTitle(target, numbering ? targetSlot : null)}</p>
				<button type="button" class="small" onclick={() => (target = null)}>Schliessen</button>
			</div>

			{#if showPad}
				<div class="entry">
					<span class="entry-number k-mono">{entry === '' ? 'Nr.' : entry}</span>
					{#if duplicate}
						<span class="entry-issue">Nummer {entryNumber(entry)} doppelt</span>
					{/if}
				</div>
				<div class="pad">
					{#each KEYS as key (key)}
						<button
							type="button"
							class="key k-mono"
							class:primary={key === 'set'}
							disabled={key === 'set' && (entry === '' || duplicate)}
							aria-label={key === 'delete' ? 'Löschen' : key === 'set' ? 'Setzen' : key}
							onclick={() => pressPad(key)}
						>
							{key === 'delete' ? 'Löschen' : key === 'set' ? 'Setzen' : key}
						</button>
					{/each}
				</div>
			{:else}
				<div class="chips">
					{#each players as player (`${player.number}-${player.lastName}-${player.firstName}`)}
						<button type="button" class="chip" onclick={() => pickPlayer(player)}>
							{playerChipText(player)}
						</button>
					{/each}
				</div>
				<p class="sheet-note">Bereits gesetzte Spielerinnen sind ausgeblendet.</p>
			{/if}

			<div class="sheet-actions">
				{#if numbering && target}
					{@const from = target}
					<button type="button" class="small" onclick={() => leaveNumberStep(draft, from)}>Ohne Nummer weiter</button>
				{/if}
				{#if roster.players.length > 0 && !keypadOnly(draft, roster.players)}
					<button type="button" class="small" onclick={() => (padOpen = !padOpen)}>
						{padOpen ? 'Kader zeigen' : 'Nummer tippen'}
					</button>
				{/if}
				{#if target.kind === 'starter' && targetFilled}
					<button
						type="button"
						class="small"
						aria-pressed={targetSlot?.captain === true}
						class:active={targetSlot?.captain === true}
						onclick={flipCaptain}
					>
						Captain
					</button>
				{/if}
				{#if targetFilled}
					<button type="button" class="small" onclick={clearTarget}>Leeren</button>
				{/if}
			</div>
		{/if}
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

	.half { display: flex; flex-direction: column; gap: 4px; }

	.net {
		padding: 4px 0;
		background: var(--k-surface-raised);
		color: var(--k-text-mute);
		font-size: 11px;
		letter-spacing: 0.12em;
		text-align: center;
		text-transform: uppercase;
	}

	.court {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		grid-auto-rows: minmax(84px, auto);
		gap: 4px;
	}

	.cell {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
		min-height: 84px;
		padding: 8px;
		border: 1px solid var(--k-line);
		border-radius: 0;
		background: var(--k-surface-alt);
		color: var(--k-text);
		font-family: var(--font-sans);
		text-align: left;
		cursor: pointer;
	}

	.cell.selected { background: var(--k-text); border-color: var(--k-text); color: var(--k-surface); }

	.cell-head {
		display: flex;
		justify-content: space-between;
		gap: 4px;
		font-size: 11px;
		color: var(--k-text-dim);
	}

	.cell.selected .cell-head { color: var(--k-text-dim); }
	.cell.selected .cell-number, .cell.selected .cell-name { color: var(--k-surface); }

	.tags { display: flex; gap: 6px; }
	.tag { font-weight: var(--type-wght-bold); letter-spacing: 0.06em; text-transform: uppercase; }
	.tag.service { color: var(--pulse); }

	.cell-number { font-size: 28px; font-weight: var(--type-wght-bold); line-height: 1.1; }
	.cell.empty .cell-number { color: var(--k-text-dim); }
	.cell-name { font-size: 12px; line-height: 1.2; overflow-wrap: anywhere; }
	.cell.empty .cell-name { color: var(--k-text-dim); }
	.cell.selected.empty .cell-number, .cell.selected.empty .cell-name { color: var(--k-surface); }

	.liberos { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }

	.libero-title {
		color: var(--cool-soft);
		font-size: 11px;
		font-weight: var(--type-wght-bold);
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}

	.libero-cell {
		min-width: 56px;
		min-height: 44px;
		padding: 0 8px;
		border: 1px solid var(--k-line);
		border-radius: 0;
		background: var(--k-surface-alt);
		color: var(--k-text-dim);
		font-size: 20px;
		font-weight: var(--type-wght-bold);
		cursor: pointer;
	}

	.libero-cell.filled { background: var(--cool); border-color: var(--cool); color: var(--paper); }
	.libero-cell.selected { border-color: var(--k-text); box-shadow: 0 0 0 2px var(--k-text); }

	.libero-names { min-width: 0; font-size: 13px; color: var(--k-text-mute); overflow-wrap: anywhere; }

	.sheet {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 12px;
		border: 1px solid var(--k-line);
		background: var(--k-surface);
	}

	.sheet-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
	.sheet-title { margin: 0; font-size: 15px; font-weight: var(--type-wght-bold); }
	.sheet-hint, .sheet-note { margin: 0; font-size: 13px; color: var(--k-text-dim); }

	.chips { display: flex; flex-wrap: wrap; gap: 6px; }

	.chip, .small, .key {
		min-width: 44px;
		min-height: 44px;
		padding: 0 12px;
		border: 1px solid var(--k-line);
		border-radius: 0;
		background: var(--k-surface-alt);
		color: var(--k-text);
		font-family: var(--font-sans);
		font-size: 15px;
		cursor: pointer;
	}

	.small { font-size: 14px; color: var(--k-text-mute); }
	.small.active { background: var(--k-text); border-color: var(--k-text); color: var(--k-surface); }

	.entry { display: flex; align-items: baseline; gap: 12px; min-height: 36px; }
	.entry-number { font-size: 28px; font-weight: var(--type-wght-bold); }
	.entry-issue { font-size: 13px; color: var(--color-warning); }

	.pad { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
	.key { font-size: 18px; font-weight: var(--type-wght-bold); }
	.key.primary { background: var(--k-text); border-color: var(--k-text); color: var(--k-surface); }
	.key:disabled { opacity: 0.4; cursor: not-allowed; }

	.sheet-actions { display: flex; flex-wrap: wrap; gap: 6px; }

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
