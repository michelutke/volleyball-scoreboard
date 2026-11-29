import { describe, it, expect } from 'vitest';
import {
	carryOver,
	courtCells,
	emptyLineup,
	findDuplicateNumbers,
	hideDelayMs,
	isSlotFilled,
	lastNameOf,
	lineupFor,
	lineupVersion,
	planCarry,
	normalizeLineupInput,
	overlayName,
	resolveFromRoster,
	rotateStarters,
	swapStarters,
	toLineupMatchInfo,
	toPreMatchInfo,
	toRosterPlayers,
	validateLineup
} from './lineup.js';
import { SAMPLE_LINEUPS_SET1, SAMPLE_ROSTERS, SAMPLE_SHOW_PAYLOAD } from './lineup-sample.js';
import type { LineupInput, LineupSlot, MatchState } from './types.js';

const HOME = SAMPLE_LINEUPS_SET1[0];
const numbers = (slots: LineupSlot[]): (number | null)[] => slots.map((s) => s.number);

function input(starters: (number | null)[], liberos: number[] = []): LineupInput {
	return {
		hasPositions: true,
		starters: starters.map((number) => ({ number, name: null })),
		liberos: liberos.map((number) => ({ number, name: null }))
	};
}

describe('lineupFor', () => {
	it('returns an empty lineup with six empty starters when nothing is stored', () => {
		const lineup = lineupFor([], 2, 'guest');
		expect(lineup).toMatchObject({ setNumber: 2, team: 'guest', status: 'empty', updatedAt: null });
		expect(lineup.starters).toHaveLength(6);
		expect(lineup.starters.every((s) => !isSlotFilled(s))).toBe(true);
		expect(emptyLineup(1, 'home').liberos).toEqual([]);
	});

	it('returns the stored lineup of that set and team', () => {
		expect(lineupFor(SAMPLE_LINEUPS_SET1, 1, 'guest').starters[0].number).toBe(4);
	});
});

describe('rotateStarters', () => {
	const starters = HOME.starters;

	it('is the identity for n 0 and n 6', () => {
		expect(numbers(rotateStarters(starters, 0))).toEqual([9, 3, 7, 5, 8, 11]);
		expect(numbers(rotateStarters(starters, 6))).toEqual([9, 3, 7, 5, 8, 11]);
	});

	it('moves II to I for n 1', () => {
		expect(numbers(rotateStarters(starters, 1))).toEqual([3, 7, 5, 8, 11, 9]);
	});

	it('gives I 7 for n 2', () => {
		expect(numbers(rotateStarters(starters, 2))).toEqual([7, 5, 8, 11, 9, 3]);
	});

	it('rotates back with a negative step', () => {
		expect(numbers(rotateStarters(rotateStarters(starters, 1), -1))).toEqual([9, 3, 7, 5, 8, 11]);
	});

	it('does not mutate the original array', () => {
		const copy = structuredClone(starters);
		rotateStarters(starters, 3);
		expect(starters).toEqual(copy);
	});
});

describe('swapStarters', () => {
	it('swaps two positions without mutating', () => {
		const swapped = swapStarters(HOME.starters, 0, 5);
		expect(numbers(swapped)).toEqual([11, 3, 7, 5, 8, 9]);
		expect(numbers(HOME.starters)).toEqual([9, 3, 7, 5, 8, 11]);
	});
});

describe('carryOver', () => {
	it('copies the lineup as carried into the target set', () => {
		const carried = carryOver(HOME, 2, 0);
		expect(carried).toMatchObject({ setNumber: 2, team: 'home', status: 'carried', hasPositions: true });
		expect(numbers(carried.starters)).toEqual([9, 3, 7, 5, 8, 11]);
		expect(carried.liberos).toEqual(HOME.liberos);
	});

	it('applies the rotation and keeps liberos and captain flag', () => {
		const carried = carryOver(HOME, 2, 1);
		expect(numbers(carried.starters)).toEqual([3, 7, 5, 8, 11, 9]);
		expect(carried.starters[0].captain).toBe(true);
		expect(carried.liberos[0].number).toBe(12);
	});
});

describe('validateLineup', () => {
	it('accepts the sample lineups', () => {
		expect(validateLineup(HOME)).toEqual([]);
		expect(validateLineup(SAMPLE_LINEUPS_SET1[1])).toEqual([]);
	});

	it('accepts a starter given by name without number', () => {
		const lineup = input([9, 3, 7, 5, 8, null]);
		lineup.starters[5] = { number: null, name: 'Fiona Hofer' };
		expect(validateLineup(lineup)).toEqual([]);
	});

	it('reports an empty slot with its index', () => {
		expect(validateLineup(input([9, 3, null, 5, 8, 11]))).toEqual([{ code: 'incomplete', index: 2 }]);
	});

	it('reports a number used twice', () => {
		expect(validateLineup(input([9, 9, 7, 5, 8, 11]))).toEqual([{ code: 'duplicate_number', number: 9 }]);
	});

	it('reports a libero with the number of a starter', () => {
		expect(validateLineup(input([9, 3, 7, 5, 8, 11], [9]))).toEqual([{ code: 'duplicate_number', number: 9 }]);
	});

	it('reports two captains', () => {
		const lineup = input([9, 3, 7, 5, 8, 11]);
		lineup.starters[0].captain = true;
		lineup.starters[1].captain = true;
		expect(validateLineup(lineup)).toEqual([{ code: 'too_many_captains' }]);
	});

	it('reports a libero captain', () => {
		const lineup = input([9, 3, 7, 5, 8, 11], [12]);
		lineup.liberos[0].captain = true;
		expect(validateLineup(lineup)).toEqual([{ code: 'libero_captain', index: 0 }]);
	});

	it('reports more than two liberos and ignores empty libero slots', () => {
		expect(validateLineup(input([9, 3, 7, 5, 8, 11], [12, 13, 14]))).toEqual([{ code: 'too_many_liberos' }]);
		const lineup = input([9, 3, 7, 5, 8, 11]);
		lineup.liberos.push({ number: null, name: null });
		expect(validateLineup(lineup)).toEqual([]);
	});
});

describe('findDuplicateNumbers', () => {
	it('returns nothing without duplicates', () => {
		expect(findDuplicateNumbers(input([1, 2, 3, 4, 5, 6], [7]))).toEqual([]);
	});

	it('returns a number used twice once', () => {
		expect(findDuplicateNumbers(input([1, 1, 1, 4, 5, 6], [4]))).toEqual([1, 4]);
	});

	it('ignores empty numbers', () => {
		expect(findDuplicateNumbers(input([null, null, 3, 4, 5, 6]))).toEqual([]);
	});
});

describe('normalizeLineupInput', () => {
	it('trims names, turns empty names into null and drops empty liberos', () => {
		const result = normalizeLineupInput({
			hasPositions: false,
			starters: [
				{ number: 1, name: '  Lea Brunner ' },
				{ number: 2, name: '' },
				{ number: null, name: '   ' },
				{ number: 4, name: null },
				{ number: 5, name: null, captain: true },
				{ number: 6, name: null, captain: false }
			],
			liberos: [{ number: null, name: ' ' }, { number: 12, name: null }]
		});
		expect(result.starters.map((s) => s.name)).toEqual(['Lea Brunner', null, null, null, null, null]);
		expect(result.starters[4]).toEqual({ number: 5, name: null, captain: true });
		expect(result.starters[5]).toEqual({ number: 6, name: null });
		expect(result.liberos).toEqual([{ number: 12, name: null }]);
		expect(result.hasPositions).toBe(false);
	});
});

describe('resolveFromRoster', () => {
	const roster = SAMPLE_ROSTERS.home.players;

	it('resolves a number to the full name', () => {
		const result = resolveFromRoster(input([9, 3, 7, 5, 8, 11], [12]), roster);
		expect(result.starters[0].name).toBe('Alina Wüthrich');
		expect(result.liberos[0].name).toBe('Noemi Gerber');
	});

	it('keeps a typed name', () => {
		const lineup = input([9, 3, 7, 5, 8, 11]);
		lineup.starters[0].name = 'Ally';
		expect(resolveFromRoster(lineup, roster).starters[0].name).toBe('Ally');
	});

	it('leaves an unknown number without a name', () => {
		expect(resolveFromRoster(input([99, 3, 7, 5, 8, 11]), roster).starters[0].name).toBeNull();
	});

	it('takes the captain from the roster when no slot is captain yet', () => {
		const result = resolveFromRoster(input([9, 3, 7, 5, 8, 11]), roster);
		expect(result.starters[1].captain).toBe(true);
	});

	it('keeps an existing captain', () => {
		const lineup = input([9, 3, 7, 5, 8, 11]);
		lineup.starters[0].captain = true;
		const result = resolveFromRoster(lineup, roster);
		expect(result.starters[0].captain).toBe(true);
		expect(result.starters[1].captain).toBeUndefined();
	});
});

describe('lastNameOf and overlayName', () => {
	it('uses everything after the first word', () => {
		expect(lastNameOf('Jana von Allmen')).toBe('von Allmen');
		expect(overlayName('Jana von Allmen')).toBe('von Allmen');
	});

	it('returns a single word unchanged', () => {
		expect(lastNameOf('Meier')).toBe('Meier');
		expect(overlayName('Meier')).toBe('Meier');
	});

	it('shortens a long hyphenated name to the part before the hyphen', () => {
		expect(overlayName('Elin Schneider-Oberholzer', 12)).toBe('Schneider');
		expect(overlayName('Elin Schneider-Oberholzer', 30)).toBe('Schneider-Oberholzer');
	});

	it('does not cut a long name without hyphen', () => {
		expect(overlayName('Anna Hochstrasserweg', 12)).toBe('Hochstrasserweg');
	});

	it('returns null for null and blank names', () => {
		expect(lastNameOf(null)).toBeNull();
		expect(overlayName(null)).toBeNull();
		expect(lastNameOf('  ')).toBeNull();
		expect(overlayName('  ')).toBeNull();
	});
});

describe('toRosterPlayers', () => {
	it('returns an empty list for unexpected input', () => {
		expect(toRosterPlayers(null)).toEqual([]);
		expect(toRosterPlayers({})).toEqual([]);
		expect(toRosterPlayers({ players: null })).toEqual([]);
		expect(toRosterPlayers('x')).toEqual([]);
	});

	it('accepts numeric strings and missing names', () => {
		const result = toRosterPlayers({ players: [{ number: '7', firstName: ' ', lastName: 'Keller', isCaptain: true, image: 'x' }] });
		expect(result).toEqual([{ number: 7, firstName: null, lastName: 'Keller', isCaptain: true, position: null }]);
	});

	it('sorts by number with unnumbered players last, then by last name', () => {
		const result = toRosterPlayers({
			players: [
				{ number: null, lastName: 'Zed' },
				{ number: 9, lastName: 'B' },
				{ number: null, lastName: 'Abel' },
				{ number: 3, lastName: 'C' }
			]
		});
		expect(result.map((p) => p.lastName)).toEqual(['C', 'B', 'Abel', 'Zed']);
	});

	it('drops players without number and name', () => {
		expect(toRosterPlayers({ players: [{ number: null }, {}, null, { number: 4 }] })).toHaveLength(1);
	});

	it('reads a non numeric number as null', () => {
		expect(toRosterPlayers({ players: [{ number: 'x', lastName: 'A' }] })[0].number).toBeNull();
	});
});

describe('courtCells', () => {
	const grid = (side: 'left' | 'right' | 'bottom'): number[][] => {
		const cells = courtCells(side);
		const rows = Math.max(...cells.map((c) => c.row)) + 1;
		const columns = Math.max(...cells.map((c) => c.column)) + 1;
		return Array.from({ length: rows }, (_, row) =>
			Array.from({ length: columns }, (_, column) => cells.find((c) => c.row === row && c.column === column)!.index)
		);
	};

	it('puts home back column V VI I and front column IV III II', () => {
		expect(grid('left')).toEqual([[4, 3], [5, 2], [0, 1]]);
	});

	it('puts guest front column II III IV and back column I VI V', () => {
		expect(grid('right')).toEqual([[1, 0], [2, 5], [3, 4]]);
	});

	it('shows one team from its baseline with IV III II over V VI I', () => {
		expect(grid('bottom')).toEqual([[3, 2, 1], [4, 5, 0]]);
	});
});

describe('toLineupMatchInfo', () => {
	it('flags a set break', () => {
		const state = {
			matchId: 5,
			homeTeamName: 'A',
			guestTeamName: 'B',
			homeJerseyColor: '#111111',
			guestJerseyColor: '#222222',
			status: 'live',
			currentSet: 2,
			homePoints: 0,
			guestPoints: 0,
			setScores: [{ home: 25, guest: 21 }]
		} as MatchState;
		expect(toLineupMatchInfo(state)).toEqual({
			matchId: 5,
			homeTeamName: 'A',
			guestTeamName: 'B',
			homeJerseyColor: '#111111',
			guestJerseyColor: '#222222',
			status: 'live',
			currentSet: 2,
			inSetBreak: true
		});
		expect(toLineupMatchInfo({ ...state, homePoints: 3 }).inSetBreak).toBe(false);
	});
});

describe('toPreMatchInfo', () => {
	it('starts in set 1 outside a set break', () => {
		expect(
			toPreMatchInfo({ id: 3, homeTeamName: 'A', guestTeamName: 'B', homeJerseyColor: '#111111', guestJerseyColor: '#222222', status: 'upcoming' })
		).toEqual({
			matchId: 3,
			homeTeamName: 'A',
			guestTeamName: 'B',
			homeJerseyColor: '#111111',
			guestJerseyColor: '#222222',
			status: 'upcoming',
			currentSet: 1,
			inSetBreak: false
		});
	});
});

describe('hideDelayMs', () => {
	it('returns the remaining time of a shown payload', () => {
		expect(hideDelayMs({ ...SAMPLE_SHOW_PAYLOAD, remainingMs: 14_000 })).toBe(14_000);
	});

	it('returns null when hidden or already over', () => {
		expect(hideDelayMs(null)).toBeNull();
		expect(hideDelayMs({ ...SAMPLE_SHOW_PAYLOAD, remainingMs: 0 })).toBeNull();
		expect(hideDelayMs({ ...SAMPLE_SHOW_PAYLOAD, remainingMs: -5 })).toBeNull();
	});
});

describe('lineupVersion', () => {
	it('stays the same for an unrelated refresh, even when an empty lineup is rebuilt', () => {
		const stored = structuredClone(SAMPLE_LINEUPS_SET1);
		const before = lineupVersion(lineupFor(SAMPLE_LINEUPS_SET1, 1, 'home'));
		expect(lineupVersion(lineupFor([...stored, { ...stored[1], setNumber: 2 }], 1, 'home'))).toBe(before);
		expect(lineupVersion(lineupFor([], 2, 'home'))).toBe(lineupVersion(lineupFor(stored, 2, 'home')));
	});

	it('changes when the status or the save time changes', () => {
		const lineup = SAMPLE_LINEUPS_SET1[0];
		expect(lineupVersion({ ...lineup, status: 'carried' })).not.toBe(lineupVersion(lineup));
		expect(lineupVersion({ ...lineup, updatedAt: '2026-01-01T11:00:00.000Z' })).not.toBe(lineupVersion(lineup));
	});
});

describe('planCarry', () => {
	const request = { toSet: 2, team: 'home' as const, rotate: 0, overwrite: false };

	it('rejects a source set that is not before the target set', () => {
		expect(planCarry(SAMPLE_LINEUPS_SET1, { ...request, fromSet: 2 })).toMatchObject({ ok: false, status: 400 });
		expect(planCarry(SAMPLE_LINEUPS_SET1, { ...request, toSet: 2, fromSet: 3 })).toMatchObject({ ok: false, status: 400 });
	});

	it('uses the previous set by default', () => {
		expect(planCarry(SAMPLE_LINEUPS_SET1, request)).toMatchObject({ ok: true, skipped: [] });
	});
});
