import {
	MAX_LIBEROS,
	POSITION_LABELS,
	ISSUE_TEXT,
	emptySlot,
	isSlotFilled,
	overlayName,
	rosterFullName,
	type LineupIssue
} from '$lib/lineup.js';
import type { Lineup, LineupInput, LineupSlot, RosterPlayer } from '$lib/types.js';

export type TargetKind = 'starter' | 'libero';

/** The cell the next pick goes to. index is the position (0 = I) or the libero number (0 or 1). */
export interface Target {
	kind: TargetKind;
	index: number;
}

export interface CourtDraft {
	starters: LineupSlot[];
	liberos: LineupSlot[];
}

export interface CellView {
	label: string;
	number: string;
	name: string;
	filled: boolean;
	captain: boolean;
	service: boolean;
}

const STARTER_COUNT = 6;
const NUMBER_MAX_DIGITS = 2;
const EMPTY_NUMBER = '+';
const NO_NUMBER = '?';
const LIBERO_LABELS = ['Libero', 'Libero 2'];

/** Court cells for a stored lineup: six starters and two libero cells, filled or empty. */
export function toCourtDraft(lineup: Lineup): CourtDraft {
	return {
		starters: Array.from({ length: STARTER_COUNT }, (_, i) => ({ ...(lineup.starters[i] ?? emptySlot()) })),
		liberos: Array.from({ length: MAX_LIBEROS }, (_, i) => ({ ...(lineup.liberos[i] ?? emptySlot()) }))
	};
}

/** The lineup the court shows. This variant always saves positions. Empty libero cells are dropped. */
export function toCourtInput(draft: CourtDraft): LineupInput {
	return {
		hasPositions: true,
		starters: draft.starters.map((slot) => ({ ...slot })),
		liberos: draft.liberos.filter(isSlotFilled).map((slot) => ({ ...slot }))
	};
}

/** Slot for a roster player. Name is the full name, so a player without number stays identifiable. */
export function slotFromPlayer(player: RosterPlayer): LineupSlot {
	return { number: player.number, name: rosterFullName(player) };
}

/** Slot for a typed number. The name is filled when the roster knows the number. */
export function slotFromNumber(number: number, roster: RosterPlayer[]): LineupSlot {
	const player = roster.find((p) => p.number === number);
	return { number, name: player ? rosterFullName(player) : null };
}

/**
 * Slot after a number was typed into a cell. A number the roster knows picks that player. Any
 * other number is given to the player who already stands in the cell (name and captain mark
 * stay), because the roster often comes without shirt numbers.
 */
export function slotWithNumber(current: LineupSlot, number: number, roster: RosterPlayer[]): LineupSlot {
	if (roster.some((p) => p.number === number) || current.name === null) return slotFromNumber(number, roster);
	return { ...current, number };
}

/** True for a cell that holds a player by name who still has no number. */
export function needsNumber(slot: LineupSlot | null): boolean {
	return slot !== null && slot.name !== null && slot.number === null;
}

export function slotAt(draft: CourtDraft, target: Target): LineupSlot {
	return target.kind === 'starter' ? draft.starters[target.index] : draft.liberos[target.index];
}

function allSlots(draft: CourtDraft): LineupSlot[] {
	return [...draft.starters, ...draft.liberos];
}

/**
 * True when this roster player already stands in a cell of the draft. A player without a roster
 * number is found by name, also after a number was typed for her.
 */
export function isPlaced(draft: CourtDraft, player: RosterPlayer): boolean {
	const fullName = rosterFullName(player);
	return allSlots(draft).some((slot) =>
		player.number !== null ? slot.number === player.number : fullName !== null && slot.name === fullName
	);
}

/** Roster players that are not placed yet, in roster order. */
export function availablePlayers(draft: CourtDraft, roster: RosterPlayer[]): RosterPlayer[] {
	return roster.filter((player) => !isPlaced(draft, player));
}

/** Puts a slot into the target cell. A captain mark is only kept for starters. */
export function placeSlot(draft: CourtDraft, target: Target, slot: LineupSlot): CourtDraft {
	const placed = target.kind === 'starter' ? slot : { number: slot.number, name: slot.name };
	const replace = (slots: LineupSlot[]) => slots.map((s, i) => (i === target.index ? placed : s));
	return target.kind === 'starter'
		? { ...draft, starters: replace(draft.starters) }
		: { ...draft, liberos: replace(draft.liberos) };
}

/** Empties the target cell. */
export function clearSlot(draft: CourtDraft, target: Target): CourtDraft {
	return placeSlot(draft, target, emptySlot());
}

/** Marks one starter as captain, or nobody when it already was. */
export function toggleCaptain(draft: CourtDraft, index: number): CourtDraft {
	const makeCaptain = !draft.starters[index].captain;
	return {
		...draft,
		starters: draft.starters.map((slot, i) => {
			const plain = { number: slot.number, name: slot.name };
			return makeCaptain && i === index ? { ...plain, captain: true } : plain;
		})
	};
}

/** First empty starter cell after the given position in position order I to VI, or null. */
export function nextEmptyStarter(draft: CourtDraft, after: number): Target | null {
	for (let index = after + 1; index < STARTER_COUNT; index++) {
		if (!isSlotFilled(draft.starters[index])) return { kind: 'starter', index };
	}
	return null;
}

/**
 * Where the selection goes after a pick. A pick into an empty starter cell moves on to the next
 * empty starter cell. Anything else (replacing a player, a libero) closes the sheet.
 */
export function targetAfterPick(before: CourtDraft, after: CourtDraft, target: Target): Target | null {
	const wasEmpty = !isSlotFilled(slotAt(before, target));
	return target.kind === 'starter' && wasEmpty ? nextEmptyStarter(after, target.index) : null;
}

/** Same cell tapped again closes the sheet, another cell moves the selection. */
export function toggleTarget(current: Target | null, tapped: Target): Target | null {
	return current && current.kind === tapped.kind && current.index === tapped.index ? null : tapped;
}

/** Heading of the pick sheet: "Position VI: wer?", or "Position VI: Nummer für Kaufmann". */
export function sheetTitle(target: Target, numberFor: LineupSlot | null = null): string {
	const label = target.kind === 'starter' ? `Position ${POSITION_LABELS[target.index]}` : LIBERO_LABELS[target.index];
	const name = numberFor ? overlayName(numberFor.name) : null;
	return name ? `${label}: Nummer für ${name}` : `${label}: wer?`;
}

/** What one starter cell shows. A missing number shows a question mark, an empty cell a plus. */
export function starterCellView(slot: LineupSlot, index: number): CellView {
	const filled = isSlotFilled(slot);
	return {
		label: POSITION_LABELS[index],
		number: slot.number !== null ? String(slot.number) : filled ? NO_NUMBER : EMPTY_NUMBER,
		name: filled ? (overlayName(slot.name) ?? '') : 'wählen',
		filled,
		captain: slot.captain === true,
		service: index === 0
	};
}

/** What one libero cell shows. */
export function liberoCellView(slot: LineupSlot, index: number): CellView {
	const filled = isSlotFilled(slot);
	return {
		label: LIBERO_LABELS[index],
		number: slot.number !== null ? String(slot.number) : filled ? NO_NUMBER : EMPTY_NUMBER,
		name: filled ? (overlayName(slot.name) ?? '') : '',
		filled,
		captain: false,
		service: false
	};
}

/** Short names of the filled liberos for the line beside the libero cells. */
export function liberoNames(draft: CourtDraft): string {
	return draft.liberos
		.map((slot) => overlayName(slot.name))
		.filter((name): name is string => name !== null)
		.join(', ');
}

/** Chip text of a roster player: "14 Stucki", or only the name without a number. */
export function playerChipText(player: RosterPlayer): string {
	const name = overlayName(rosterFullName(player)) ?? '';
	return player.number === null ? name : `${player.number} ${name}`.trim();
}

/** Keypad state machine: digits append up to two, 'delete' removes the last, anything else is ignored. */
export function pressKey(entry: string, key: string): string {
	if (key === 'delete') return entry.slice(0, -1);
	if (!/^\d$/.test(key)) return entry;
	return entry.length >= NUMBER_MAX_DIGITS ? entry : entry + key;
}

/** The typed number, or null while nothing is typed. */
export function entryNumber(entry: string): number | null {
	return entry === '' ? null : parseInt(entry, 10);
}

/** True when the typed number already stands in another cell. The target's own number is fine. */
export function entryIsDuplicate(draft: CourtDraft, target: Target, entry: string): boolean {
	const number = entryNumber(entry);
	if (number === null) return false;
	const own = slotAt(draft, target).number;
	return number !== own && allSlots(draft).some((slot) => slot.number === number);
}

/** Whether the keypad is the only way to pick: no roster player is left to choose. */
export function keypadOnly(draft: CourtDraft, roster: RosterPlayer[]): boolean {
	return availablePlayers(draft, roster).length === 0;
}

/** German text of an issue. The position label is used for a missing starter. */
export function issueText(issue: LineupIssue): string {
	const text = ISSUE_TEXT[issue.code];
	if (issue.code === 'incomplete') return text.replace('{n}', POSITION_LABELS[issue.index]);
	if (issue.code === 'duplicate_number') return text.replace('{n}', String(issue.number));
	return text;
}
