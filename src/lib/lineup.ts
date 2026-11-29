import { isSetBreak } from '$lib/components/scoreboards/state.js';
import type {
	Lineup,
	LineupDisplaySlot,
	LineupInput,
	LineupMatchInfo,
	LineupShowPayload,
	LineupSlot,
	MatchState,
	MatchStatus,
	RosterPlayer,
	Team
} from '$lib/types.js';

export const POSITION_LABELS = ['I', 'II', 'III', 'IV', 'V', 'VI'] as const;
export const MAX_LIBEROS = 2;
const STARTER_COUNT = 6;
const DEFAULT_OVERLAY_NAME_LENGTH = 12;

export type LineupIssue =
	| { code: 'incomplete'; index: number }
	| { code: 'duplicate_number'; number: number }
	| { code: 'too_many_captains' }
	| { code: 'libero_captain'; index: number }
	| { code: 'too_many_liberos' };

export type CarryPlan =
	| { ok: true; sources: Lineup[]; skipped: Team[] }
	| { ok: false; status: 400 | 404 | 409; error: string };

export interface CarryRequest {
	toSet: number;
	fromSet?: number;
	team: Team | 'both';
	rotate: number;
	overwrite: boolean;
}

export type CourtSide = 'left' | 'right' | 'bottom';

export const ISSUE_TEXT: Record<LineupIssue['code'], string> = {
	incomplete: 'Position {n} fehlt',
	duplicate_number: 'Nummer {n} doppelt',
	too_many_captains: 'Nur ein Captain erlaubt',
	libero_captain: 'Libero kann nicht Captain sein',
	too_many_liberos: 'Höchstens zwei Liberos'
};

/** A slot without number and name. */
export function emptySlot(): LineupSlot {
	return { number: null, name: null };
}

/** A lineup with six empty starters and status 'empty'. */
export function emptyLineup(setNumber: number, team: Team): Lineup {
	return {
		setNumber,
		team,
		status: 'empty',
		updatedAt: null,
		hasPositions: false,
		starters: Array.from({ length: STARTER_COUNT }, emptySlot),
		liberos: []
	};
}

/** The stored lineup of a set and team, or an empty one when none is stored. */
export function lineupFor(lineups: Lineup[], setNumber: number, team: Team): Lineup {
	return lineups.find((l) => l.setNumber === setNumber && l.team === team) ?? emptyLineup(setNumber, team);
}

/** True when the slot has a number or a name. */
export function isSlotFilled(slot: LineupSlot): boolean {
	return slot.number !== null || slot.name !== null;
}

function normalizeSlot(slot: LineupSlot): LineupSlot {
	const name = slot.name?.trim() || null;
	return slot.captain ? { number: slot.number, name, captain: true } : { number: slot.number, name };
}

/** Trims names, turns empty names into null and drops liberos without number and name. */
export function normalizeLineupInput(input: LineupInput): LineupInput {
	return {
		hasPositions: input.hasPositions,
		starters: input.starters.map(normalizeSlot),
		liberos: input.liberos.map(normalizeSlot).filter(isSlotFilled)
	};
}

/** Numbers that appear more than once across starters and liberos, ascending. */
export function findDuplicateNumbers(input: LineupInput): number[] {
	const seen = new Set<number>();
	const duplicates = new Set<number>();
	for (const slot of [...input.starters, ...input.liberos]) {
		if (slot.number === null) continue;
		if (seen.has(slot.number)) duplicates.add(slot.number);
		seen.add(slot.number);
	}
	return [...duplicates].sort((a, b) => a - b);
}

/** Rule check of a lineup. An empty result means the lineup is valid. */
export function validateLineup(input: LineupInput): LineupIssue[] {
	const issues: LineupIssue[] = [];
	input.starters.forEach((slot, index) => {
		if (!isSlotFilled(slot)) issues.push({ code: 'incomplete', index });
	});
	for (const number of findDuplicateNumbers(input)) issues.push({ code: 'duplicate_number', number });
	const captains = [...input.starters, ...input.liberos].filter((slot) => slot.captain).length;
	if (captains > 1) issues.push({ code: 'too_many_captains' });
	input.liberos.forEach((slot, index) => {
		if (isSlotFilled(slot) && slot.captain) issues.push({ code: 'libero_captain', index });
	});
	if (input.liberos.filter(isSlotFilled).length > MAX_LIBEROS) issues.push({ code: 'too_many_liberos' });
	return issues;
}

/** Clockwise rotation: the player at II moves to I, I to VI and so on. n may be any integer. */
export function rotateStarters(starters: LineupSlot[], n: number): LineupSlot[] {
	const steps = ((n % STARTER_COUNT) + STARTER_COUNT) % STARTER_COUNT;
	return starters.map((_, i) => ({ ...starters[(i + steps) % STARTER_COUNT] }));
}

/** Swaps two starter positions without touching the original array. */
export function swapStarters(starters: LineupSlot[], a: number, b: number): LineupSlot[] {
	const swapped = starters.map((slot) => ({ ...slot }));
	[swapped[a], swapped[b]] = [swapped[b], swapped[a]];
	return swapped;
}

/** Copy of a lineup for another set with status 'carried', optionally rotated. */
export function carryOver(from: Lineup, toSet: number, rotate: number): Lineup {
	return {
		...from,
		setNumber: toSet,
		status: 'carried',
		updatedAt: null,
		starters: rotateStarters(from.starters, rotate),
		liberos: from.liberos.map((slot) => ({ ...slot }))
	};
}

/**
 * Identity of what the stored lineup says. It changes when the set, the team, the status or the
 * save time changes, and only then. Use it to decide when an input must replace its draft.
 */
export function lineupVersion(lineup: Lineup): string {
	return `${lineup.setNumber}|${lineup.team}|${lineup.status}|${lineup.updatedAt ?? ''}`;
}

/** Which lineups a carry request copies, or why it is refused. Nothing is written. */
export function planCarry(existing: Lineup[], request: CarryRequest): CarryPlan {
	const fromSet = request.fromSet ?? request.toSet - 1;
	if (fromSet >= request.toSet) return { ok: false, status: 400, error: 'Invalid carry' };
	const requested: Team[] = request.team === 'both' ? ['home', 'guest'] : [request.team];
	const sources = requested.flatMap((team) => existing.filter((l) => l.setNumber === fromSet && l.team === team));
	const skipped = requested.filter((team) => !sources.some((source) => source.team === team));
	if (sources.length === 0) return { ok: false, status: 404, error: 'Nothing to carry' };
	if (request.rotate > 0 && sources.some((source) => !source.hasPositions)) {
		return { ok: false, status: 400, error: 'Rotation needs positions' };
	}
	const blocked = sources.some((source) =>
		existing.some((l) => l.setNumber === request.toSet && l.team === source.team && l.status === 'confirmed')
	);
	if (blocked && !request.overwrite) return { ok: false, status: 409, error: 'Lineup already confirmed' };
	return { ok: true, sources, skipped };
}

/** "firstName lastName", whichever exists, or null. */
export function rosterFullName(player: RosterPlayer): string | null {
	return [player.firstName, player.lastName].filter(Boolean).join(' ') || null;
}

/** Fills names and the captain flag from the roster. A typed name is never overwritten. */
export function resolveFromRoster(input: LineupInput, roster: RosterPlayer[]): LineupInput {
	const byNumber = new Map<number, RosterPlayer>();
	for (const player of roster) if (player.number !== null) byNumber.set(player.number, player);

	const resolveName = (slot: LineupSlot): LineupSlot => {
		const player = slot.number === null ? undefined : byNumber.get(slot.number);
		return slot.name === null && player ? { ...slot, name: rosterFullName(player) } : { ...slot };
	};
	const starters = input.starters.map(resolveName);
	const liberos = input.liberos.map(resolveName);

	if (!starters.some((slot) => slot.captain)) {
		const index = starters.findIndex((slot) => slot.number !== null && byNumber.get(slot.number)?.isCaptain);
		if (index >= 0) starters[index] = { ...starters[index], captain: true };
	}
	return { hasPositions: input.hasPositions, starters, liberos };
}

/** Everything after the first word: "Jana von Allmen" gives "von Allmen". */
export function lastNameOf(name: string | null): string | null {
	const words = name?.trim().split(/\s+/).filter(Boolean) ?? [];
	if (words.length === 0) return null;
	return words.length === 1 ? words[0] : words.slice(1).join(' ');
}

/** Short name for overlays. Hyphenated names shrink to the part before the hyphen, never an ellipsis. */
export function overlayName(name: string | null, maxLength: number = DEFAULT_OVERLAY_NAME_LENGTH): string | null {
	const lastName = lastNameOf(name);
	if (lastName === null || lastName.length <= maxLength) return lastName;
	const beforeHyphen = lastName.split('-')[0];
	return lastName.includes('-') && beforeHyphen.length <= maxLength ? beforeHyphen : lastName;
}

/** Slot as shown in the overlay. */
export function toDisplaySlot(slot: LineupSlot): LineupDisplaySlot {
	return { number: slot.number, name: slot.name, shortName: overlayName(slot.name), captain: slot.captain === true };
}

function toTrimmedString(value: unknown): string | null {
	return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function toJerseyNumber(value: unknown): number | null {
	if (typeof value === 'number') return Number.isInteger(value) ? value : null;
	if (typeof value === 'string' && /^\s*\d+\s*$/.test(value)) return parseInt(value, 10);
	return null;
}

function toRosterPlayer(raw: unknown): RosterPlayer | null {
	if (typeof raw !== 'object' || raw === null) return null;
	const record = raw as Record<string, unknown>;
	const player: RosterPlayer = {
		number: toJerseyNumber(record.number),
		firstName: toTrimmedString(record.firstName),
		lastName: toTrimmedString(record.lastName),
		isCaptain: record.isCaptain === true,
		position: toTrimmedString(record.position)
	};
	return player.number === null && !player.firstName && !player.lastName ? null : player;
}

function compareRosterPlayers(a: RosterPlayer, b: RosterPlayer): number {
	if (a.number !== b.number) {
		if (a.number === null) return 1;
		if (b.number === null) return -1;
		return a.number - b.number;
	}
	return (a.lastName ?? '').localeCompare(b.lastName ?? '');
}

/** Roster players from the Swiss Volley team response. Anything unexpected gives []. */
export function toRosterPlayers(raw: unknown): RosterPlayer[] {
	const players = (raw as { players?: unknown } | null)?.players;
	if (!Array.isArray(players)) return [];
	return players
		.map(toRosterPlayer)
		.filter((player): player is RosterPlayer => player !== null)
		.sort(compareRosterPlayers);
}

/** Cells of a court half. index is the position (0 = I), column and row start at 0 top left. */
export function courtCells(side: CourtSide): { index: number; column: number; row: number }[] {
	const columns: Record<CourtSide, number[][]> = {
		left: [[4, 5, 0], [3, 2, 1]],
		right: [[1, 2, 3], [0, 5, 4]],
		bottom: [[3, 2, 1], [4, 5, 0]]
	};
	return columns[side].flatMap((line, a) =>
		line.map((index, b) => (side === 'bottom' ? { index, column: b, row: a } : { index, column: a, row: b }))
	);
}

/** Props for the LineupCard from a started match. */
export function toLineupMatchInfo(state: MatchState): LineupMatchInfo {
	return {
		matchId: state.matchId,
		homeTeamName: state.homeTeamName,
		guestTeamName: state.guestTeamName,
		homeJerseyColor: state.homeJerseyColor,
		guestJerseyColor: state.guestJerseyColor,
		status: state.status,
		currentSet: state.currentSet,
		inSetBreak: isSetBreak(state)
	};
}

/** Props for the LineupCard of a match that has no score row yet. */
export function toPreMatchInfo(match: {
	id: number;
	homeTeamName: string;
	guestTeamName: string;
	homeJerseyColor: string;
	guestJerseyColor: string;
	status: MatchStatus;
}): LineupMatchInfo {
	return {
		matchId: match.id,
		homeTeamName: match.homeTeamName,
		guestTeamName: match.guestTeamName,
		homeJerseyColor: match.homeJerseyColor,
		guestJerseyColor: match.guestJerseyColor,
		status: match.status,
		currentSet: 1,
		inSetBreak: false
	};
}

/** Milliseconds until the overlay must hide itself, or null when nothing is shown. */
export function hideDelayMs(payload: LineupShowPayload | null): number | null {
	return payload && payload.remainingMs > 0 ? payload.remainingMs : null;
}
