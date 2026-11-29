import { courtCells, lastNameOf } from '$lib/lineup.js';
import type { LineupDisplaySlot, LineupShowTeam, Team } from '$lib/types.js';

export type Orientation = 'landscape' | 'portrait';
export type PanelMode = 'court' | 'list';
export type CellKind = 'full' | 'numberOnly' | 'nameOnly' | 'empty';

export interface GridCell {
	index: number;
	column: number;
	row: number;
}

export interface Space {
	width: number;
	height: number;
}

const HALF_WIDTH_LANDSCAPE = 792;
const NET_WIDTH_LANDSCAPE = 32;
const LIST_WIDTH_PER_TEAM = 520;
const MIN_SIDE_MARGIN = 64;
const SAFE_LANDSCAPE = { x: 0.05, y: 0.05 };
const SAFE_PORTRAIT_BOTTOM = 480;
const LIBERO_ROWS: number[][] = [[], [1], [0, 1]];
const NAME_SIZES = [28, 26, 24];
const NAME_CHAR_EM = 0.78;
const MAX_NAME_LINES = 2;
const STARTER_CELL_WIDTH = 276;
const LIBERO_CELL_WIDTH = 232;
const LIBERO_CELL_MARGIN = 12;
const PORTRAIT_GRID_PADDING = 14;
const GRID_GAP = 4;
const CELL_INSET = 34;
const MAX_CENTRE_END = 0.4;
const MIN_READABLE_SCALE = 22 / 28;
const NAME_SIZE_MIN = 22;
const LIST_NAME_SIZES = [
	{ maxLength: 13, size: 28 },
	{ maxLength: 16, size: 26 },
	{ maxLength: 20, size: 24 }
];

/** Court when every shown team has positions, otherwise a list (a court needs all six positions). */
export function chooseMode(teams: LineupShowTeam[]): PanelMode {
	return teams.length > 0 && teams.every((team) => team.hasPositions) ? 'court' : 'list';
}

/** Landscape shows home left of guest. Portrait shows guest on top, home at the bottom (closer to the camera). */
export function orderTeams(teams: LineupShowTeam[], orientation: Orientation): LineupShowTeam[] {
	const home = teams.filter((team) => team.team === 'home');
	const guest = teams.filter((team) => team.team === 'guest');
	return orientation === 'landscape' ? [...home, ...guest] : [...guest, ...home];
}

/**
 * Cells of one court half in a 1-based grid. Landscape: 3 rows, the home grid has the libero column
 * first (cells in columns 2 and 3), the guest grid the libero column last (cells in columns 1 and 2).
 * Portrait: 2 rows by 3 columns, the guest half is the home half turned by 180 degrees.
 */
export function courtPlacement(team: Team, orientation: Orientation): GridCell[] {
	if (orientation === 'landscape') {
		const shift = team === 'home' ? 2 : 1;
		return courtCells(team === 'home' ? 'left' : 'right').map(({ index, column, row }) => ({
			index,
			column: column + shift,
			row: row + 1
		}));
	}
	return courtCells('bottom').map(({ index, column, row }) =>
		team === 'home'
			? { index, column: column + 1, row: row + 1 }
			: { index, column: 3 - column, row: 2 - row }
	);
}

/** Grid column of the libero cells beside a landscape half. */
export function liberoColumn(team: Team): number {
	return team === 'home' ? 1 : 3;
}

/** Zero based grid rows of the libero cells beside a half: one libero in the middle, two on top of each other. */
export function liberoRows(count: number): number[] {
	return LIBERO_ROWS[Math.min(Math.max(count, 0), LIBERO_ROWS.length - 1)];
}

/** What a court cell shows: number and name, only one of them, or nothing. */
export function cellKind(slot: LineupDisplaySlot | undefined): CellKind {
	if (!slot) return 'empty';
	const hasNumber = slot.number !== null;
	const hasName = lastNameOf(slot.name) !== null;
	if (hasNumber && hasName) return 'full';
	if (hasNumber) return 'numberOnly';
	return hasName ? 'nameOnly' : 'empty';
}

/** Name as printed in the list: the full last name, never cut. */
export function displayName(slot: LineupDisplaySlot | undefined): string {
	return lastNameOf(slot?.name ?? null) ?? '';
}

/** Name as printed in a court cell: the short overlay name, so a long hyphenated name stays on at most two lines. */
export function cellName(slot: LineupDisplaySlot | undefined): string {
	return slot?.shortName ?? lastNameOf(slot?.name ?? null) ?? '';
}

/** Width in px left for a name in a court cell: cell width minus border and horizontal padding. */
export function cellNameWidth(orientation: Orientation, libero: boolean, panelWidthPx: number): number {
	if (orientation === 'portrait') return Math.floor((panelWidthPx - 2 * PORTRAIT_GRID_PADDING - 2 * GRID_GAP) / 3) - CELL_INSET;
	return (libero ? LIBERO_CELL_WIDTH - LIBERO_CELL_MARGIN : STARTER_CELL_WIDTH) - CELL_INSET;
}

function wordsOf(name: string): string[] {
	return name.split(/\s+/).filter(Boolean).flatMap((word) => word.match(/[^-]+-?/g) ?? []);
}

function lineCount(words: string[], charsPerLine: number): number {
	let lines = 1;
	let used = 0;
	for (const word of words) {
		const needed = used === 0 ? word.length : used + 1 + word.length;
		if (used !== 0 && needed > charsPerLine) {
			lines += 1;
			used = word.length;
		} else {
			used = needed;
		}
	}
	return lines;
}

/** Font size in px for a name in a court cell: the largest size where no word is cut and at most two lines are needed, never below 22. */
export function cellNameSize(name: string, width: number = STARTER_CELL_WIDTH - CELL_INSET): number {
	const words = wordsOf(name);
	const longest = Math.max(0, ...words.map((word) => word.length));
	const fitting = NAME_SIZES.find((size) => {
		const charsPerLine = width / (size * NAME_CHAR_EM);
		return longest <= charsPerLine && lineCount(words, charsPerLine) <= MAX_NAME_LINES;
	});
	return fitting ?? NAME_SIZE_MIN;
}

/** Font size in px for a name in a list row, which cannot wrap. */
export function listNameSize(name: string): number {
	return LIST_NAME_SIZES.find((step) => name.length <= step.maxLength)?.size ?? NAME_SIZE_MIN;
}

/** Starters of a list: slots with a number or a name, in entry order. */
export function listRows(team: LineupShowTeam): LineupDisplaySlot[] {
	return team.starters.filter((slot) => slot.number !== null || displayName(slot) !== '');
}

/** Width of the panel in frame units. */
export function panelWidth(mode: PanelMode, orientation: Orientation, teamCount: number, frameWidth: number, bugX: number): number {
	if (mode === 'list') return LIST_WIDTH_PER_TEAM * Math.max(1, teamCount);
	if (orientation === 'portrait') return frameWidth - 2 * Math.max(bugX, MIN_SIDE_MARGIN);
	return (teamCount > 1 ? 2 : 1) * HALF_WIDTH_LANDSCAPE + NET_WIDTH_LANDSCAPE;
}

/**
 * Room for the panel below the bug and inside the safe area: 5 percent landscape, bottom 480 px portrait.
 * In landscape the panel ends at 40 percent of the frame width, so the centre of the court stays free,
 * as long as that keeps the smallest name at 22 px. Otherwise the panel keeps its readable size and covers
 * more of the middle, which only suits a pause.
 */
export function availableSpace(
	orientation: Orientation,
	frame: Space,
	bug: { x: number; y: number; height: number },
	gap: number,
	naturalWidth: number = 0
): Space {
	const right = orientation === 'landscape' ? frame.width * (1 - SAFE_LANDSCAPE.x) : frame.width - MIN_SIDE_MARGIN;
	const bottom = orientation === 'landscape' ? frame.height * (1 - SAFE_LANDSCAPE.y) : frame.height - SAFE_PORTRAIT_BOTTOM;
	const centreClear = frame.width * MAX_CENTRE_END - bug.x;
	const keepsCentreFree = orientation === 'landscape' && naturalWidth > 0 && centreClear / naturalWidth >= MIN_READABLE_SCALE;
	const width = keepsCentreFree ? Math.min(right - bug.x, centreClear) : right - bug.x;
	return { width, height: bottom - (bug.y + bug.height + gap) };
}

/** Scale (at most 1) that makes a panel of the natural size fit the available space. */
export function fitScale(natural: Space, available: Space): number {
	if (natural.width <= 0 || natural.height <= 0) return 1;
	const scale = Math.min(1, available.width / natural.width, available.height / natural.height);
	return scale > 0 ? scale : 1;
}

/** Legend entries that apply to the shown teams. */
export function legendItems(teams: LineupShowTeam[]): ('captain' | 'libero')[] {
	const items: ('captain' | 'libero')[] = [];
	if (teams.some((team) => team.starters.some((slot) => slot.captain))) items.push('captain');
	if (teams.some((team) => team.liberos.length > 0)) items.push('libero');
	return items;
}
