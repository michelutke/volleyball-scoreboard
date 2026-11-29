import { describe, expect, it } from 'vitest';
import { SAMPLE_SHOW_PAYLOAD } from '$lib/lineup-sample.js';
import { toDisplaySlot } from '$lib/lineup.js';
import type { LineupDisplaySlot, LineupShowTeam } from '$lib/types.js';
import {
	availableSpace,
	cellKind,
	cellName,
	cellNameSize,
	cellNameWidth,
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
import { variant } from './index.js';

const [home, guest] = SAMPLE_SHOW_PAYLOAD.teams;

function slot(number: number | null, name: string | null, captain = false): LineupDisplaySlot {
	return { number, name, shortName: name, captain };
}

function numbersAt(team: LineupShowTeam, cells: { index: number; column: number; row: number }[], column: number): (number | null)[] {
	return cells
		.filter((cell) => cell.column === column)
		.sort((a, b) => a.row - b.row)
		.map((cell) => team.starters[cell.index].number);
}

describe('ob1 variant', () => {
	it('registers with the id equal to its folder name', () => {
		expect(variant.id).toBe('ob1');
	});
});

describe('chooseMode', () => {
	it('uses the court when every shown team has positions', () => {
		expect(chooseMode([home, guest])).toBe('court');
		expect(chooseMode([home])).toBe('court');
	});

	it('falls back to the list when any shown team has no positions', () => {
		expect(chooseMode([home, { ...guest, hasPositions: false }])).toBe('list');
		expect(chooseMode([{ ...home, hasPositions: false }])).toBe('list');
	});

	it('uses the list for no teams', () => {
		expect(chooseMode([])).toBe('list');
	});
});

describe('orderTeams', () => {
	it('puts home first in landscape and guest first in portrait', () => {
		expect(orderTeams([guest, home], 'landscape').map((t) => t.team)).toEqual(['home', 'guest']);
		expect(orderTeams([home, guest], 'portrait').map((t) => t.team)).toEqual(['guest', 'home']);
	});

	it('keeps a single team', () => {
		expect(orderTeams([guest], 'portrait').map((t) => t.team)).toEqual(['guest']);
	});
});

describe('courtPlacement landscape', () => {
	it('places home back column V VI I and front column IV III II with the sample numbers', () => {
		const cells = courtPlacement('home', 'landscape');
		expect(numbersAt(home, cells, 2)).toEqual([8, 11, 9]);
		expect(numbersAt(home, cells, 3)).toEqual([5, 7, 3]);
	});

	it('places guest front column II III IV and back column I VI V with the sample numbers', () => {
		const cells = courtPlacement('guest', 'landscape');
		expect(numbersAt(guest, cells, 1)).toEqual([10, 2, 13]);
		expect(numbersAt(guest, cells, 2)).toEqual([4, 21, 6]);
	});

	it('gives every index 0 to 5 exactly one cell inside rows 1 to 3', () => {
		for (const team of ['home', 'guest'] as const) {
			const cells = courtPlacement(team, 'landscape');
			expect(cells.map((c) => c.index).sort()).toEqual([0, 1, 2, 3, 4, 5]);
			expect(cells.every((c) => c.row >= 1 && c.row <= 3)).toBe(true);
		}
	});

	it('keeps the libero column free of starters', () => {
		expect(courtPlacement('home', 'landscape').some((c) => c.column === liberoColumn('home'))).toBe(false);
		expect(courtPlacement('guest', 'landscape').some((c) => c.column === liberoColumn('guest'))).toBe(false);
	});
});

describe('courtPlacement portrait', () => {
	it('places home rows IV III II over V VI I', () => {
		const cells = courtPlacement('home', 'portrait');
		const row = (r: number) => cells.filter((c) => c.row === r).sort((a, b) => a.column - b.column).map((c) => home.starters[c.index].number);
		expect(row(1)).toEqual([5, 7, 3]);
		expect(row(2)).toEqual([8, 11, 9]);
	});

	it('places guest rows I VI V over II III IV, the home half turned by 180 degrees', () => {
		const cells = courtPlacement('guest', 'portrait');
		const row = (r: number) => cells.filter((c) => c.row === r).sort((a, b) => a.column - b.column).map((c) => guest.starters[c.index].number);
		expect(row(1)).toEqual([4, 21, 6]);
		expect(row(2)).toEqual([10, 2, 13]);
	});

	it('gives every index exactly one cell in a 2 by 3 grid', () => {
		for (const team of ['home', 'guest'] as const) {
			const cells = courtPlacement(team, 'portrait');
			expect(cells.map((c) => c.index).sort()).toEqual([0, 1, 2, 3, 4, 5]);
			expect(new Set(cells.map((c) => `${c.column}/${c.row}`)).size).toBe(6);
			expect(cells.every((c) => c.column >= 1 && c.column <= 3 && c.row >= 1 && c.row <= 2)).toBe(true);
		}
	});
});

describe('liberoRows', () => {
	it('puts one libero in the middle row and two on the upper rows', () => {
		expect(liberoRows(0)).toEqual([]);
		expect(liberoRows(1)).toEqual([1]);
		expect(liberoRows(2)).toEqual([0, 1]);
	});

	it('does not run out of rows for more than two liberos', () => {
		expect(liberoRows(3)).toEqual([0, 1]);
	});

	it('puts home liberos on the left and guest liberos on the right', () => {
		expect(liberoColumn('home')).toBe(1);
		expect(liberoColumn('guest')).toBe(3);
	});
});

describe('cellKind and displayName', () => {
	it('tells full, number only, name only and empty cells apart', () => {
		expect(cellKind(slot(9, 'Alina Wüthrich'))).toBe('full');
		expect(cellKind(slot(4, null))).toBe('numberOnly');
		expect(cellKind(slot(null, 'Fiona Hofer'))).toBe('nameOnly');
		expect(cellKind(slot(null, '  '))).toBe('empty');
		expect(cellKind(undefined)).toBe('empty');
	});

	it('prints the full last name, not the shortened one', () => {
		expect(displayName(slot(11, 'Elin Schneider-Oberholzer'))).toBe('Schneider-Oberholzer');
		expect(displayName(slot(7, 'Jana von Allmen'))).toBe('von Allmen');
		expect(displayName(slot(4, null))).toBe('');
	});
});

describe('cellName', () => {
	it('prints the short overlay name in a cell', () => {
		expect(cellName(toDisplaySlot({ number: 11, name: 'Elin Schneider-Oberholzer' }))).toBe('Schneider');
		expect(cellName(toDisplaySlot({ number: 7, name: 'Jana von Allmen' }))).toBe('von Allmen');
		expect(cellName(undefined)).toBe('');
	});
});

describe('name sizes', () => {
	const starterWidth = cellNameWidth('landscape', false, 1616);
	const liberoWidth = cellNameWidth('landscape', true, 1616);

	it('computes the room in a cell from the grid', () => {
		expect(starterWidth).toBe(242);
		expect(liberoWidth).toBe(186);
		expect(cellNameWidth('portrait', false, 952)).toBe(271);
	});

	it('keeps 28 px for ordinary names and shrinks long words, never below 22 px', () => {
		expect(cellNameSize('AESCHLIMANN')).toBe(28);
		expect(cellNameSize('Wolfensberger')).toBe(22);
		expect(cellNameSize('Hochuli-Wolfensbergerer')).toBeGreaterThanOrEqual(22);
	});

	it('shrinks for the narrower libero cell so no word is cut', () => {
		expect(cellNameSize('Aeschlimann', liberoWidth)).toBeLessThan(cellNameSize('Aeschlimann', starterWidth));
		expect(cellNameSize('Meier', liberoWidth)).toBe(28);
	});

	it('keeps a hyphenated name on two lines at most', () => {
		const name = 'Gerber-Langenegger';
		const size = cellNameSize(name, starterWidth);
		const charsPerLine = starterWidth / (size * 0.78);
		expect(Math.ceil((name.length + 1) / charsPerLine)).toBeLessThanOrEqual(2);
	});

	it('shrinks list names by total length because rows cannot wrap', () => {
		expect(listNameSize('Meier')).toBe(28);
		expect(listNameSize('Schneider-Oberholzer')).toBe(24);
		expect(listNameSize('Hochuli-Wolfensbergerer')).toBe(22);
	});
});

describe('listRows', () => {
	it('keeps entry order and drops slots without number and name', () => {
		const team: LineupShowTeam = {
			...home,
			hasPositions: false,
			starters: [slot(9, 'A B'), slot(null, null), slot(null, 'Fiona Hofer'), slot(7, null), slot(3, 'C D'), slot(5, 'E F')]
		};
		expect(listRows(team).map((s) => s.number)).toEqual([9, null, 7, 3, 5]);
	});
});

describe('panelWidth', () => {
	it('uses the Figma width of 1616 for two teams and one half plus the net (824) for one in landscape', () => {
		expect(panelWidth('court', 'landscape', 2, 1920, 96)).toBe(1616);
		expect(panelWidth('court', 'landscape', 1, 1920, 96)).toBe(824);
	});

	it('spans the frame between two bug margins in portrait', () => {
		expect(panelWidth('court', 'portrait', 2, 1080, 64)).toBe(952);
		expect(panelWidth('court', 'portrait', 1, 1080, 0)).toBe(952);
	});

	it('gives the list 520 px per team', () => {
		expect(panelWidth('list', 'landscape', 2, 1920, 96)).toBe(1040);
		expect(panelWidth('list', 'portrait', 1, 1080, 64)).toBe(520);
	});
});

describe('availableSpace and fitScale', () => {
	const landscape = { width: 1920, height: 1080 };
	const portrait = { width: 1080, height: 1920 };

	it('leaves room below the Classic bug in landscape', () => {
		const space = availableSpace('landscape', landscape, { x: 96, y: 54, height: 131 }, 3);
		expect(space).toEqual({ width: 1728, height: 1026 - 188 });
		expect(fitScale({ width: 1616, height: 760 }, space)).toBe(1);
	});

	it('keeps the bottom 480 px of the portrait frame free', () => {
		const space = availableSpace('portrait', portrait, { x: 64, y: 240, height: 131 }, 3);
		expect(space.height).toBe(1440 - 374);
		expect(fitScale({ width: 952, height: 1000 }, space)).toBe(1);
	});

	it('ends one team in landscape before the centre third and keeps the names at 22 px or more', () => {
		const space = availableSpace('landscape', landscape, { x: 96, y: 54, height: 131 }, 3, 824);
		expect(space.width).toBe(672);
		const scale = fitScale({ width: 824, height: 700 }, space);
		expect(96 + 824 * scale).toBeLessThanOrEqual(1920 * 0.4);
		expect(28 * scale).toBeGreaterThanOrEqual(22);
	});

	it('does not squeeze two teams below a readable size, they stay a pause overlay', () => {
		const space = availableSpace('landscape', landscape, { x: 96, y: 54, height: 131 }, 3, 1616);
		expect(space.width).toBe(1728);
		expect(fitScale({ width: 1616, height: 760 }, space)).toBe(1);
	});

	it('shrinks the panel when the bug is lower, for example with the pause drawer open', () => {
		const space = availableSpace('landscape', landscape, { x: 96, y: 54, height: 330 }, 3);
		const scale = fitScale({ width: 1616, height: 760 }, space);
		expect(scale).toBeLessThan(1);
		expect(760 * scale).toBeLessThanOrEqual(space.height);
	});

	it('shrinks the panel when the bug sits far to the right', () => {
		const space = availableSpace('landscape', landscape, { x: 600, y: 54, height: 131 }, 3);
		expect(fitScale({ width: 1616, height: 760 }, space)).toBeCloseTo(space.width / 1616);
	});

	it('does not scale before the panel was measured', () => {
		expect(fitScale({ width: 1616, height: 0 }, { width: 100, height: 100 })).toBe(1);
	});
});

describe('legendItems', () => {
	it('lists captain and libero when the shown teams have them', () => {
		expect(legendItems([home, guest])).toEqual(['captain', 'libero']);
	});

	it('leaves out entries that do not apply', () => {
		expect(legendItems([{ ...guest, liberos: [] }])).toEqual([]);
		expect(legendItems([{ ...home, liberos: [] }])).toEqual(['captain']);
	});
});

describe('worst cases', () => {
	const worst: LineupShowTeam = {
		...home,
		starters: [slot(9, 'Alina Wüthrich'), slot(null, 'Fiona Hofer'), slot(7, 'Jana von Allmen'), slot(5, 'Sara Zürcher'), slot(8, 'Mia Kaufmann'), slot(11, 'Elin Schneider-Oberholzer')],
		liberos: [slot(12, 'Noemi Gerber'), slot(1, 'Lea Brunner')]
	};

	it('keeps a player without number in his cell and sizes the long name', () => {
		const cells = courtPlacement('home', 'landscape');
		const cell = cells.find((c) => c.index === 1);
		expect(cell).toEqual({ index: 1, column: 3, row: 3 });
		expect(cellKind(worst.starters[1])).toBe('nameOnly');
		expect(cellNameSize(displayName(worst.starters[5]))).toBe(28);
	});

	it('places two liberos beside the half without touching the starters', () => {
		expect(liberoRows(worst.liberos.length)).toEqual([0, 1]);
	});

	it('renders a lineup without positions as a list even next to a court team', () => {
		expect(chooseMode([worst, { ...guest, hasPositions: false }])).toBe('list');
	});
});
