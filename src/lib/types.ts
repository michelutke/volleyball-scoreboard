export type Team = 'home' | 'guest';

export interface DesignTemplate {
	id: number;
	name: string;
	isDefault: boolean;
	overlayBg: string;
	overlayBg2: string;
	overlayBgGradient: boolean;
	overlayText: string;
	overlayRounded: boolean;
	overlayDivider: string;
	overlaySatsBg: string;
	overlaySetScoreBg: string;
	scoreColor: string;
	scoreColor2: string;
	scoreColorGradient: boolean;
	customCode: string | null;
	isPublic: boolean;
	description: string | null;
}

export interface LibraryOverlay {
	id: number;
	name: string;
	description: string | null;
	clubName: string;
	overlayBg: string;
	overlayBg2: string;
	overlayBgGradient: boolean;
	overlayText: string;
}

export type MatchStatus = 'upcoming' | 'live' | 'finished';

export interface SetScore {
	home: number;
	guest: number;
}

export interface MatchState {
	matchId: number;
	homeTeamName: string;
	guestTeamName: string;
	homeJerseyColor: string;
	guestJerseyColor: string;
	showJerseyColors: boolean;
	homePoints: number;
	guestPoints: number;
	homeSets: number;
	guestSets: number;
	currentSet: number;
	setScores: SetScore[];
	serviceTeam: Team;
	showSetScores: boolean;
	overlayBg: string;
	overlayBg2: string;
	overlayBgGradient: boolean;
	overlayText: string;
	overlayRounded: boolean;
	overlayDivider: string;
	overlaySatsBg: string;
	overlaySetScoreBg: string;
	homeTeamLogo: string | null;
	guestTeamLogo: string | null;
	scoreColor: string;
	scoreColor2: string;
	scoreColorGradient: boolean;
	designTemplateId: number | null;
	status: MatchStatus;
}

export interface TimelineEvent {
	type: 'point' | 'timeout';
	team: Team;
	homePoints: number;
	guestPoints: number;
}

export interface SetTimeline {
	set: number;
	events: TimelineEvent[];
	finalScore: SetScore | null;
}

export type SSEEvent =
	| { type: 'score'; data: MatchState }
	| { type: 'timeout'; data: { team: Team; teamName: string; active: boolean } }
	| { type: 'match'; data: MatchState }
	| { type: 'permalink'; data: { matchId: number | null } }
	| { type: 'design' }
	| { type: 'lineup'; data: { setNumber: number; team: Team; status: LineupStatus } }
	| { type: 'lineupShow'; data: LineupShowPayload | null };

export interface TeamSummary {
	id: number;
	name: string;
	swissVolleyTeamId: string | null;
}

export interface MatchListItem {
	id: number;
	homeTeamName: string;
	guestTeamName: string;
	status: MatchStatus;
	scheduledAt: string | null;
	venue: string | null;
	league: string | null;
	swissVolleyMatchId: string | null;
	homeSets: number | null;
	guestSets: number | null;
	overlayToken: string;
}

export type LineupStatus = 'empty' | 'carried' | 'confirmed';

/** One player slot. In `starters` the array index is the position: 0 = I ... 5 = VI. */
export interface LineupSlot {
	number: number | null;
	name: string | null;
	captain?: boolean;
}

export interface LineupInput {
	hasPositions: boolean; // true when the index of `starters` means position I to VI (direction B)
	starters: LineupSlot[]; // always exactly 6; an unused slot is { number: null, name: null }
	liberos: LineupSlot[]; // 0 to 2 entries, no empty entries
}

export interface Lineup extends LineupInput {
	setNumber: number; // 1 to 5
	team: Team;
	status: LineupStatus;
	updatedAt: string | null; // ISO, null when empty
}

export interface RosterPlayer {
	number: number | null;
	firstName: string | null;
	lastName: string | null;
	isCaptain: boolean;
	position: string | null;
}

export interface RosterResult {
	source: 'swissvolley' | 'fixture' | 'none';
	players: RosterPlayer[];
	message: string | null; // German hint when source is 'none'
}

export interface Rosters {
	home: RosterResult;
	guest: RosterResult;
}

/** Stored in matches.lineup_show. `sides` is ['home'], ['guest'] or ['home', 'guest'] in that order. */
export interface LineupShowStored {
	setNumber: number;
	sides: Team[];
	until: string; // ISO, server clock
}

/** remainingMs = until minus server now when the response or event was built. */
export interface LineupShowState extends LineupShowStored {
	remainingMs: number;
}

export interface LineupDisplaySlot {
	number: number | null;
	name: string | null; // full name as stored
	shortName: string | null; // overlayName()
	captain: boolean;
}

export interface LineupShowTeam {
	team: Team;
	teamName: string;
	jerseyColor: string;
	hasPositions: boolean;
	starters: LineupDisplaySlot[]; // exactly 6, index = position
	liberos: LineupDisplaySlot[];
}

export interface LineupShowPayload {
	setNumber: number;
	until: string;
	remainingMs: number;
	teams: LineupShowTeam[]; // home first
}

/** What the LineupCard needs from either control page. */
export interface LineupMatchInfo {
	matchId: number;
	homeTeamName: string;
	guestTeamName: string;
	homeJerseyColor: string;
	guestJerseyColor: string;
	status: MatchStatus;
	currentSet: number; // 1 before the start
	inSetBreak: boolean; // isSetBreak() from scoreboards/state.ts, false before the start
}

export interface LineupCarryBody {
	toSet: number;
	fromSet?: number;
	team: Team | 'both';
	rotate?: number;
	overwrite?: boolean;
}

export interface LineupShowBody {
	setNumber: number;
	sides: Team[];
	durationSec?: number;
}
