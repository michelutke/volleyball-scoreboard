import { toDisplaySlot } from '$lib/lineup.js';
import type {
	Lineup,
	LineupMatchInfo,
	LineupShowPayload,
	LineupSlot,
	RosterPlayer,
	RosterResult,
	Rosters
} from '$lib/types.js';

const SAMPLE_UPDATED_AT = '2026-01-01T10:00:00.000Z';
const SAMPLE_REMAINING_MS = 20_000;
const HOME_JERSEY = '#1e40af';
const GUEST_JERSEY = '#dc2626';

function homePlayer(number: number | null, firstName: string, lastName: string, extra: Partial<RosterPlayer> = {}): RosterPlayer {
	return { number, firstName, lastName, isCaptain: false, position: null, ...extra };
}

function guestPlayer(number: number, lastName: string): RosterPlayer {
	return { number, firstName: null, lastName, isCaptain: false, position: null };
}

const HOME_PLAYERS: RosterPlayer[] = [
	homePlayer(1, 'Lea', 'Brunner'),
	homePlayer(3, 'Nina', 'Aeschlimann', { isCaptain: true }),
	homePlayer(5, 'Sara', 'Zürcher'),
	homePlayer(7, 'Jana', 'von Allmen'),
	homePlayer(8, 'Mia', 'Kaufmann'),
	homePlayer(9, 'Alina', 'Wüthrich'),
	homePlayer(11, 'Elin', 'Schneider-Oberholzer'),
	homePlayer(12, 'Noemi', 'Gerber', { position: 'Libero' }),
	homePlayer(14, 'Lara', 'Stucki'),
	homePlayer(15, 'Chiara', 'Bieri'),
	homePlayer(17, 'Livia', 'Moser'),
	homePlayer(null, 'Fiona', 'Hofer')
];

const GUEST_PLAYERS: RosterPlayer[] = [
	guestPlayer(2, 'Baumann'),
	guestPlayer(4, 'Meier'),
	guestPlayer(6, 'Graf'),
	guestPlayer(10, 'Keller'),
	guestPlayer(13, 'Frei'),
	guestPlayer(18, 'Suter'),
	guestPlayer(21, 'Roth')
];

function fixtureRoster(players: RosterPlayer[]): RosterResult {
	return { source: 'fixture', players, message: null };
}

export const SAMPLE_ROSTERS: Rosters = {
	home: fixtureRoster(HOME_PLAYERS),
	guest: fixtureRoster(GUEST_PLAYERS)
};

function slot(number: number, name: string | null, captain = false): LineupSlot {
	return captain ? { number, name, captain: true } : { number, name };
}

const HOME_SET1: Lineup = {
	setNumber: 1,
	team: 'home',
	status: 'confirmed',
	updatedAt: SAMPLE_UPDATED_AT,
	hasPositions: true,
	starters: [
		slot(9, 'Alina Wüthrich'),
		slot(3, 'Nina Aeschlimann', true),
		slot(7, 'Jana von Allmen'),
		slot(5, 'Sara Zürcher'),
		slot(8, 'Mia Kaufmann'),
		slot(11, 'Elin Schneider-Oberholzer')
	],
	liberos: [slot(12, 'Noemi Gerber')]
};

const GUEST_SET1: Lineup = {
	setNumber: 1,
	team: 'guest',
	status: 'confirmed',
	updatedAt: SAMPLE_UPDATED_AT,
	hasPositions: true,
	starters: [slot(4, 'Meier'), slot(10, 'Keller'), slot(2, 'Baumann'), slot(13, 'Frei'), slot(6, 'Graf'), slot(21, 'Roth')],
	liberos: [slot(18, 'Suter')]
};

export const SAMPLE_LINEUPS_SET1: Lineup[] = [HOME_SET1, GUEST_SET1];

function showTeam(lineup: Lineup, teamName: string, jerseyColor: string) {
	return {
		team: lineup.team,
		teamName,
		jerseyColor,
		hasPositions: lineup.hasPositions,
		starters: lineup.starters.map(toDisplaySlot),
		liberos: lineup.liberos.map(toDisplaySlot)
	};
}

export const SAMPLE_SHOW_PAYLOAD: LineupShowPayload = {
	setNumber: 1,
	until: '2026-01-01T10:00:20.000Z',
	remainingMs: SAMPLE_REMAINING_MS,
	teams: [showTeam(HOME_SET1, 'VBC Thun', HOME_JERSEY), showTeam(GUEST_SET1, 'Volley Bern', GUEST_JERSEY)]
};

export const SAMPLE_MATCH: LineupMatchInfo = {
	matchId: 1,
	homeTeamName: 'VBC Thun',
	guestTeamName: 'Volley Bern',
	homeJerseyColor: HOME_JERSEY,
	guestJerseyColor: GUEST_JERSEY,
	status: 'live',
	currentSet: 2,
	inSetBreak: true
};
