import { describe, it, expect } from 'vitest';
import { SAMPLE_LINEUPS_SET1, SAMPLE_ROSTERS } from '$lib/lineup-sample.js';
import { courtCells, emptyLineup, validateLineup } from '$lib/lineup.js';
import type { Lineup, RosterPlayer } from '$lib/types.js';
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
	slotFromNumber,
	slotFromPlayer,
	slotWithNumber,
	starterCellView,
	targetAfterPick,
	toCourtDraft,
	toCourtInput,
	toggleCaptain,
	toggleTarget,
	type CourtDraft,
	type Target
} from './court-tap.js';

const HOME = SAMPLE_LINEUPS_SET1[0];
const GUEST = SAMPLE_LINEUPS_SET1[1];
const ROSTER = SAMPLE_ROSTERS.home.players;

function player(number: number): RosterPlayer {
	const found = ROSTER.find((p) => p.number === number);
	if (!found) throw new Error(`no player ${number}`);
	return found;
}

function emptyDraft(): CourtDraft {
	return toCourtDraft(emptyLineup(1, 'home'));
}

function fillInOrder(numbers: number[]): CourtDraft {
	let draft = emptyDraft();
	let target: Target | null = { kind: 'starter', index: 0 };
	for (const number of numbers) {
		if (target === null) break;
		const next = placeSlot(draft, target, slotFromPlayer(player(number)));
		target = targetAfterPick(draft, next, target);
		draft = next;
	}
	return draft;
}

describe('toCourtDraft and toCourtInput', () => {
	it('keeps the sample lineup at the same indexes and saves positions', () => {
		const input = toCourtInput(toCourtDraft(HOME));
		expect(input.hasPositions).toBe(true);
		expect(input.starters).toEqual(HOME.starters);
		expect(input.liberos).toEqual(HOME.liberos);
	});

	it('gives six empty starters and two empty libero cells for an empty lineup', () => {
		const draft = emptyDraft();
		expect(draft.starters).toHaveLength(6);
		expect(draft.liberos).toHaveLength(2);
		expect(toCourtInput(draft).liberos).toEqual([]);
	});

	it('shows a stored lineup without positions in entry order and saves it with positions', () => {
		const list: Lineup = { ...HOME, hasPositions: false };
		const input = toCourtInput(toCourtDraft(list));
		expect(input.hasPositions).toBe(true);
		expect(input.starters.map((s) => s.number)).toEqual([9, 3, 7, 5, 8, 11]);
	});

	it('does not share slot objects with the stored lineup', () => {
		const draft = toCourtDraft(HOME);
		draft.starters[0].number = 99;
		expect(HOME.starters[0].number).toBe(9);
	});

	it('drops the second libero cell when it is empty and keeps two filled liberos', () => {
		const two: Lineup = { ...HOME, liberos: [{ number: 12, name: null }, { number: 18, name: null }] };
		expect(toCourtInput(toCourtDraft(two)).liberos.map((s) => s.number)).toEqual([12, 18]);
		expect(toCourtInput(toCourtDraft(HOME)).liberos).toHaveLength(1);
	});
});

describe('court cell to index', () => {
	it('puts the cells of the bottom court on positions IV III II over V VI I', () => {
		const cells = courtCells('bottom');
		const at = (row: number, column: number) => cells.find((c) => c.row === row && c.column === column)?.index;
		expect([at(0, 0), at(0, 1), at(0, 2)]).toEqual([3, 2, 1]);
		expect([at(1, 0), at(1, 1), at(1, 2)]).toEqual([4, 5, 0]);
	});

	it('stores a pick on the tapped position, I 9 at index 0', () => {
		const cell = courtCells('bottom').find((c) => c.row === 1 && c.column === 2);
		const draft = placeSlot(emptyDraft(), { kind: 'starter', index: cell?.index ?? -1 }, slotFromPlayer(player(9)));
		expect(draft.starters[0]).toEqual({ number: 9, name: 'Alina Wüthrich' });
		expect(draft.starters.slice(1).every((s) => s.number === null)).toBe(true);
	});

	it('places into a libero cell without touching the starters', () => {
		const draft = placeSlot(emptyDraft(), { kind: 'libero', index: 1 }, slotFromPlayer(player(12)));
		expect(draft.liberos[1].number).toBe(12);
		expect(draft.liberos[0].number).toBeNull();
		expect(draft.starters.every((s) => s.number === null)).toBe(true);
	});

	it('does not keep a captain mark in a libero cell', () => {
		const draft = placeSlot(emptyDraft(), { kind: 'libero', index: 0 }, { number: 3, name: null, captain: true });
		expect(draft.liberos[0]).toEqual({ number: 3, name: null });
	});
});

describe('tap order', () => {
	it('fills I to VI in position order and closes the sheet after the last one', () => {
		const numbers = [9, 3, 7, 5, 8, 11];
		let draft = emptyDraft();
		let target: Target | null = { kind: 'starter', index: 0 };
		const targets: (Target | null)[] = [];
		for (const number of numbers) {
			const next = placeSlot(draft, target as Target, slotFromPlayer(player(number)));
			target = targetAfterPick(draft, next, target as Target);
			targets.push(target);
			draft = next;
		}
		expect(draft.starters.map((s) => s.number)).toEqual(numbers);
		expect(targets.map((t) => t?.index ?? null)).toEqual([1, 2, 3, 4, 5, null]);
		expect(validateLineup(toCourtInput(draft))).toEqual([]);
	});

	it('skips cells that are already filled', () => {
		let draft = emptyDraft();
		draft = placeSlot(draft, { kind: 'starter', index: 1 }, slotFromPlayer(player(3)));
		expect(nextEmptyStarter(draft, 0)).toEqual({ kind: 'starter', index: 2 });
		expect(nextEmptyStarter(draft, 5)).toBeNull();
	});

	it('closes the sheet after replacing a player and after a libero pick', () => {
		const before = toCourtDraft(HOME);
		const replaced = placeSlot(before, { kind: 'starter', index: 2 }, slotFromPlayer(player(14)));
		expect(targetAfterPick(before, replaced, { kind: 'starter', index: 2 })).toBeNull();
		const empty = emptyDraft();
		const libero = placeSlot(empty, { kind: 'libero', index: 0 }, slotFromPlayer(player(12)));
		expect(targetAfterPick(empty, libero, { kind: 'libero', index: 0 })).toBeNull();
	});

	it('closes on a second tap of the same cell and moves on a tap of another cell', () => {
		const first: Target = { kind: 'starter', index: 0 };
		expect(toggleTarget(null, first)).toEqual(first);
		expect(toggleTarget(first, first)).toBeNull();
		expect(toggleTarget(first, { kind: 'starter', index: 1 })).toEqual({ kind: 'starter', index: 1 });
		expect(toggleTarget(first, { kind: 'libero', index: 0 })).toEqual({ kind: 'libero', index: 0 });
	});

	it('names the cell in the sheet title', () => {
		expect(sheetTitle({ kind: 'starter', index: 5 })).toBe('Position VI: wer?');
		expect(sheetTitle({ kind: 'starter', index: 0 })).toBe('Position I: wer?');
		expect(sheetTitle({ kind: 'libero', index: 0 })).toBe('Libero: wer?');
		expect(sheetTitle({ kind: 'libero', index: 1 })).toBe('Libero 2: wer?');
	});
});

describe('availablePlayers', () => {
	it('hides a picked player and every other placed player', () => {
		const draft = fillInOrder([9, 3]);
		const numbers = availablePlayers(draft, ROSTER).map((p) => p.number);
		expect(numbers).not.toContain(9);
		expect(numbers).not.toContain(3);
		expect(numbers).toContain(14);
		expect(numbers).toHaveLength(ROSTER.length - 2);
	});

	it('lists the whole roster for an empty draft and keeps roster order', () => {
		expect(availablePlayers(emptyDraft(), ROSTER)).toEqual(ROSTER);
	});

	it('hides the sample players of the stored lineup, liberos included', () => {
		const numbers = availablePlayers(toCourtDraft(HOME), ROSTER).map((p) => p.number);
		expect(numbers).toEqual([1, 14, 15, 17, null]);
	});

	it('brings a player back when the cell is cleared', () => {
		const draft = clearSlot(fillInOrder([9]), { kind: 'starter', index: 0 });
		expect(availablePlayers(draft, ROSTER).map((p) => p.number)).toContain(9);
	});

	it('handles a player without a number by name', () => {
		const fiona = ROSTER.find((p) => p.number === null) as RosterPlayer;
		const draft = placeSlot(emptyDraft(), { kind: 'starter', index: 3 }, slotFromPlayer(fiona));
		expect(draft.starters[3]).toEqual({ number: null, name: 'Fiona Hofer' });
		expect(availablePlayers(draft, ROSTER)).not.toContain(fiona);
		expect(availablePlayers(emptyDraft(), ROSTER)).toContain(fiona);
		expect(validateLineup(toCourtInput(draft)).some((i) => i.code === 'incomplete' && i.index === 3)).toBe(false);
	});
});

describe('works with roster none', () => {
	it('offers only the keypad', () => {
		expect(keypadOnly(emptyDraft(), [])).toBe(true);
		expect(keypadOnly(emptyDraft(), ROSTER)).toBe(false);
	});

	it('offers the keypad once every roster player is placed', () => {
		const few: RosterPlayer[] = ROSTER.filter((p) => [9, 3].includes(p.number ?? -1));
		expect(keypadOnly(fillInOrder([9, 3]), few)).toBe(true);
	});

	it('stores a typed number without a name when the roster does not know it', () => {
		expect(slotFromNumber(4, [])).toEqual({ number: 4, name: null });
		const draft = placeSlot(emptyDraft(), { kind: 'starter', index: 0 }, slotFromNumber(4, []));
		expect(draft.starters[0]).toEqual({ number: 4, name: null });
	});

	it('resolves a typed number to the roster name', () => {
		expect(slotFromNumber(3, ROSTER)).toEqual({ number: 3, name: 'Nina Aeschlimann' });
	});

	it('saves a numbers only guest lineup as valid', () => {
		let draft = emptyDraft();
		GUEST.starters.forEach((slot, index) => {
			draft = placeSlot(draft, { kind: 'starter', index }, slotFromNumber(slot.number as number, []));
		});
		draft = placeSlot(draft, { kind: 'libero', index: 0 }, slotFromNumber(18, []));
		expect(validateLineup(toCourtInput(draft))).toEqual([]);
		expect(toCourtInput(draft).starters.map((s) => s.number)).toEqual([4, 10, 2, 13, 6, 21]);
	});
});

describe('keypad state machine', () => {
	it('appends digits up to two and ignores a third', () => {
		let entry = '';
		for (const key of ['1', '1', '5']) entry = pressKey(entry, key);
		expect(entry).toBe('11');
	});

	it('deletes the last digit and stays empty when empty', () => {
		expect(pressKey('11', 'delete')).toBe('1');
		expect(pressKey('', 'delete')).toBe('');
	});

	it('ignores keys that are not digits', () => {
		expect(pressKey('1', 'set')).toBe('1');
		expect(pressKey('1', 'x')).toBe('1');
	});

	it('reads the typed number', () => {
		expect(entryNumber('')).toBeNull();
		expect(entryNumber('0')).toBe(0);
		expect(entryNumber('21')).toBe(21);
	});

	it('flags a number that stands in another cell but not the own number', () => {
		const draft = toCourtDraft(HOME);
		const onIII: Target = { kind: 'starter', index: 2 };
		expect(entryIsDuplicate(draft, onIII, '9')).toBe(true);
		expect(entryIsDuplicate(draft, onIII, '7')).toBe(false);
		expect(entryIsDuplicate(draft, onIII, '12')).toBe(true);
		expect(entryIsDuplicate(draft, onIII, '')).toBe(false);
		expect(entryIsDuplicate(draft, onIII, '99')).toBe(false);
	});
});

describe('toggleCaptain and clearSlot', () => {
	it('moves the captain mark and clears it on a second toggle', () => {
		const draft = toCourtDraft(HOME);
		const moved = toggleCaptain(draft, 0);
		expect(moved.starters.map((s) => s.captain === true)).toEqual([true, false, false, false, false, false]);
		expect(toggleCaptain(moved, 0).starters.some((s) => s.captain)).toBe(false);
	});

	it('clears a cell to an empty slot', () => {
		const cleared = clearSlot(toCourtDraft(HOME), { kind: 'libero', index: 0 });
		expect(cleared.liberos[0]).toEqual({ number: null, name: null });
	});
});

describe('layout decisions for the worst cases', () => {
	it('shortens the long name to the part before the hyphen', () => {
		const view = starterCellView({ number: 11, name: 'Elin Schneider-Oberholzer' }, 5);
		expect(view).toMatchObject({ label: 'VI', number: '11', name: 'Schneider', filled: true });
	});

	it('shows a question mark for a player without a number and the last name', () => {
		const view = starterCellView({ number: null, name: 'Fiona Hofer' }, 1);
		expect(view).toMatchObject({ number: '?', name: 'Hofer', filled: true });
	});

	it('shows a plus and wählen for an empty cell and marks only position I as service', () => {
		expect(starterCellView({ number: null, name: null }, 2)).toMatchObject({ number: '+', name: 'wählen', filled: false, service: false });
		expect(starterCellView({ number: 9, name: null }, 0)).toMatchObject({ service: true, name: '' });
	});

	it('shows numbers only teams without a name line', () => {
		const numbersOnly = [4, 10, 2, 13, 6, 21].map((n, i) => starterCellView({ number: n, name: null }, i));
		expect(numbersOnly.map((v) => v.number)).toEqual(['4', '10', '2', '13', '6', '21']);
		expect(numbersOnly.every((v) => v.name === '')).toBe(true);
	});

	it('marks the captain on the cell', () => {
		expect(starterCellView(HOME.starters[1], 1).captain).toBe(true);
		expect(starterCellView(HOME.starters[0], 0).captain).toBe(false);
	});

	it('shows two liberos with their short names', () => {
		const draft = placeSlot(
			placeSlot(emptyDraft(), { kind: 'libero', index: 0 }, { number: 12, name: 'Noemi Gerber' }),
			{ kind: 'libero', index: 1 },
			{ number: 18, name: 'Suter' }
		);
		expect(liberoCellView(draft.liberos[0], 0)).toMatchObject({ label: 'Libero', number: '12', name: 'Gerber' });
		expect(liberoCellView(draft.liberos[1], 1)).toMatchObject({ label: 'Libero 2', number: '18' });
		expect(liberoNames(draft)).toBe('Gerber, Suter');
		expect(toCourtInput(draft).liberos).toHaveLength(2);
	});

	it('shows an empty libero cell as a plus and lists no names', () => {
		expect(liberoCellView({ number: null, name: null }, 1)).toMatchObject({ number: '+', filled: false });
		expect(liberoNames(emptyDraft())).toBe('');
	});

	it('writes the chip text with number and short name, or the name only', () => {
		expect(playerChipText(player(14))).toBe('14 Stucki');
		expect(playerChipText(player(11))).toBe('11 Schneider');
		expect(playerChipText(ROSTER.find((p) => p.number === null) as RosterPlayer)).toBe('Hofer');
	});
});

describe('issueText', () => {
	it('names the missing position and the doubled number in German', () => {
		expect(issueText({ code: 'incomplete', index: 2 })).toBe('Position III fehlt');
		expect(issueText({ code: 'duplicate_number', number: 9 })).toBe('Nummer 9 doppelt');
		expect(issueText({ code: 'too_many_captains' })).toBe('Nur ein Captain erlaubt');
	});
});

describe('roster without shirt numbers', () => {
	// What Swiss Volley delivers: names only.
	const NAMES_ONLY: RosterPlayer[] = ROSTER.map((p) => ({ ...p, number: null, isCaptain: false }));
	const kaufmann = NAMES_ONLY.find((p) => p.lastName === 'Kaufmann')!;
	const cell: Target = { kind: 'starter', index: 0 };

	it('asks for a number after a player was picked by name', () => {
		const draft = placeSlot(emptyDraft(), cell, slotFromPlayer(kaufmann));
		expect(draft.starters[0]).toEqual({ number: null, name: 'Mia Kaufmann' });
		expect(needsNumber(draft.starters[0])).toBe(true);
		expect(sheetTitle(cell, draft.starters[0])).toBe('Position I: Nummer für Kaufmann');
	});

	it('gives the typed number to the picked player and keeps her name', () => {
		const picked = slotFromPlayer(kaufmann);
		expect(slotWithNumber(picked, 8, NAMES_ONLY)).toEqual({ number: 8, name: 'Mia Kaufmann' });
		expect(needsNumber(slotWithNumber(picked, 8, NAMES_ONLY))).toBe(false);
	});

	it('keeps the captain mark when the number is typed or corrected', () => {
		const captain = { number: null, name: 'Mia Kaufmann', captain: true };
		expect(slotWithNumber(captain, 8, NAMES_ONLY)).toEqual({ number: 8, name: 'Mia Kaufmann', captain: true });
		expect(slotWithNumber({ ...captain, number: 8 }, 18, NAMES_ONLY).number).toBe(18);
	});

	it('keeps the player hidden from the list after she got a number', () => {
		const numbered = placeSlot(emptyDraft(), cell, slotWithNumber(slotFromPlayer(kaufmann), 8, NAMES_ONLY));
		expect(availablePlayers(numbered, NAMES_ONLY).some((p) => p.lastName === 'Kaufmann')).toBe(false);
		expect(availablePlayers(numbered, NAMES_ONLY)).toHaveLength(NAMES_ONLY.length - 1);
	});

	it('picks the roster player when the roster knows the typed number', () => {
		expect(slotWithNumber({ number: null, name: 'Mia Kaufmann' }, 9, ROSTER)).toEqual(slotFromNumber(9, ROSTER));
	});

	it('stores a plain number in a cell without a name', () => {
		expect(slotWithNumber({ number: null, name: null }, 4, NAMES_ONLY)).toEqual({ number: 4, name: null });
		expect(needsNumber({ number: null, name: null })).toBe(false);
		expect(needsNumber(null)).toBe(false);
	});

	it('saves six players picked by name with typed numbers as valid', () => {
		let draft = emptyDraft();
		NAMES_ONLY.slice(0, 6).forEach((p, index) => {
			draft = placeSlot(draft, { kind: 'starter', index }, slotWithNumber(slotFromPlayer(p), index + 1, NAMES_ONLY));
		});
		expect(validateLineup(toCourtInput(draft))).toEqual([]);
		expect(toCourtInput(draft).starters.every((slot) => slot.number !== null && slot.name !== null)).toBe(true);
	});
});
