import { MAX_LIBEROS, POSITION_LABELS, ISSUE_TEXT, type LineupIssue } from '$lib/lineup.js';
import type { Lineup, LineupInput, LineupSlot } from '$lib/types.js';

export interface DraftSlot {
	number: string;
	name: string;
	captain: boolean;
}

export interface LineupDraft {
	starters: DraftSlot[];
	liberos: DraftSlot[];
}

const STARTER_COUNT = 6;
const NUMBER_PATTERN = /^\d{1,2}$/;

function emptyDraftSlot(): DraftSlot {
	return { number: '', name: '', captain: false };
}

function toDraftSlot(slot: LineupSlot | undefined): DraftSlot {
	if (!slot) return emptyDraftSlot();
	return { number: slot.number === null ? '' : String(slot.number), name: slot.name ?? '', captain: slot.captain === true };
}

/** Text fields for a stored lineup: six starters and room for two liberos. */
export function toDraft(lineup: Lineup): LineupDraft {
	return {
		starters: Array.from({ length: STARTER_COUNT }, (_, i) => toDraftSlot(lineup.starters[i])),
		liberos: Array.from({ length: MAX_LIBEROS }, (_, i) => toDraftSlot(lineup.liberos[i]))
	};
}

/** Number typed into a field, or null when empty or not a one or two digit number. */
export function parseNumber(text: string): number | null {
	const trimmed = text.trim();
	return NUMBER_PATTERN.test(trimmed) ? parseInt(trimmed, 10) : null;
}

function toSlot(slot: DraftSlot): LineupSlot {
	const name = slot.name.trim() || null;
	return slot.captain ? { number: parseNumber(slot.number), name, captain: true } : { number: parseNumber(slot.number), name };
}

/** The lineup the text fields describe. Empty libero fields are left out by normalizeLineupInput. */
export function toInput(draft: LineupDraft, hasPositions: boolean): LineupInput {
	return { hasPositions, starters: draft.starters.map(toSlot), liberos: draft.liberos.map(toSlot) };
}

/** Marks one starter as captain, or nobody when it already was. */
export function toggleCaptain(draft: LineupDraft, index: number): LineupDraft {
	const makeCaptain = !draft.starters[index].captain;
	return {
		...draft,
		starters: draft.starters.map((slot, i) => ({ ...slot, captain: makeCaptain && i === index }))
	};
}

/** German text of an issue. The position label is used for a missing starter. */
export function issueText(issue: LineupIssue): string {
	const text = ISSUE_TEXT[issue.code];
	if (issue.code === 'incomplete') return text.replace('{n}', POSITION_LABELS[issue.index]);
	if (issue.code === 'duplicate_number') return text.replace('{n}', String(issue.number));
	return text;
}
