import { and, desc, eq } from 'drizzle-orm';
import { LRUCache } from 'lru-cache';
import { dev } from '$app/environment';
import { env } from '$env/dynamic/private';
import { db } from '$lib/server/db/index.js';
import { lineups, matches, scores, teams } from '$lib/server/db/schema.js';
import { matchSSEEmitter } from '$lib/server/sse.js';
import { getGames, getTeamRoster, getUpcomingGames, type SVGame } from '$lib/server/swiss-volley.js';
import type { MatchRow } from '$lib/server/match-service.js';
import type { LineupCarryParsed, LineupShowParsed } from '$lib/server/validation.js';
import { carryOver, emptyLineup, normalizeLineupInput, planCarry, toDisplaySlot, validateLineup, type LineupIssue } from '$lib/lineup.js';
import { SAMPLE_ROSTERS } from '$lib/lineup-sample.js';
import type {
	Lineup,
	LineupInput,
	LineupShowPayload,
	LineupShowState,
	LineupShowStored,
	LineupShowTeam,
	RosterResult,
	Rosters,
	Team
} from '$lib/types.js';

export type ServiceResult<T> =
	| { ok: true; data: T }
	| { ok: false; status: 400 | 404 | 409; error: string; issues?: LineupIssue[]; sides?: Team[] };

type LineupRow = typeof lineups.$inferSelect;

const ROSTER_TIMEOUT_MS = 8_000;
const ROSTER_FAILURE_TTL_MS = 5 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const API_KEY_MISSING_MESSAGE = 'Swiss Volley API key not configured';
const NO_ROSTER_MESSAGE = 'Kader nicht verfügbar, Nummern von Hand eingeben';
const TEAMS: Team[] = ['home', 'guest'];

const failedRosterFetches = new LRUCache<string, true>({ max: 200, ttl: ROSTER_FAILURE_TTL_MS });

function ok<T>(data: T): ServiceResult<T> {
	return { ok: true, data };
}

function toLineup(row: LineupRow): Lineup {
	return {
		setNumber: row.setNumber,
		team: row.team,
		status: row.status,
		updatedAt: row.updatedAt.toISOString(),
		hasPositions: row.hasPositions,
		starters: row.starters,
		liberos: row.liberos
	};
}

/** All stored lineups of a match. */
export async function getLineups(matchId: number): Promise<Lineup[]> {
	const rows = await db.query.lineups.findMany({ where: eq(lineups.matchId, matchId) });
	return rows.map(toLineup);
}

/** Latest set number from the scores, 1 before the first score row. */
export async function getCurrentSet(matchId: number): Promise<number> {
	const score = await db.query.scores.findFirst({
		where: eq(scores.matchId, matchId),
		orderBy: desc(scores.createdAt)
	});
	return score?.currentSet ?? 1;
}

async function upsertLineup(
	matchId: number,
	setNumber: number,
	team: Team,
	input: LineupInput,
	status: 'carried' | 'confirmed',
	now: Date
): Promise<Lineup> {
	const values = { hasPositions: input.hasPositions, starters: input.starters, liberos: input.liberos, status, updatedAt: now };
	const [row] = await db
		.insert(lineups)
		.values({ matchId, setNumber, team, ...values })
		.onConflictDoUpdate({ target: [lineups.matchId, lineups.setNumber, lineups.team], set: values })
		.returning();
	return toLineup(row);
}

/** The lineup that is currently shown in the stream, or null when none is shown or the time is over. */
export function getActiveShow(match: MatchRow, now: Date = new Date()): LineupShowState | null {
	const stored = match.lineupShow;
	if (!stored) return null;
	const remainingMs = new Date(stored.until).getTime() - now.getTime();
	return remainingMs > 0 ? { ...stored, remainingMs } : null;
}

function buildShowPayload(match: MatchRow, show: LineupShowState, rows: Lineup[]): LineupShowPayload | null {
	const teamsToShow = show.sides.flatMap((side): LineupShowTeam[] => {
		const lineup = rows.find((l) => l.setNumber === show.setNumber && l.team === side);
		if (!lineup) return [];
		return [
			{
				team: side,
				teamName: side === 'home' ? match.homeTeamName : match.guestTeamName,
				jerseyColor: side === 'home' ? match.homeJerseyColor : match.guestJerseyColor,
				hasPositions: lineup.hasPositions,
				starters: lineup.starters.map(toDisplaySlot),
				liberos: lineup.liberos.map(toDisplaySlot)
			}
		];
	});
	if (teamsToShow.length === 0) return null;
	return { setNumber: show.setNumber, until: show.until, remainingMs: show.remainingMs, teams: teamsToShow };
}

/** Payload for the overlay of the shown lineup, or null when nothing is shown. */
export async function getActiveShowPayload(match: MatchRow, now: Date = new Date()): Promise<LineupShowPayload | null> {
	try {
		const show = getActiveShow(match, now);
		if (!show) return null;
		return buildShowPayload(match, show, await getLineups(match.id));
	} catch (error) {
		// The score stream and the overlay call this. A lineup problem must never stop them.
		console.error(`[lineup] show payload failed matchId=${match.id}:`, error);
		return null;
	}
}

async function emitShowIfShown(match: MatchRow, setNumber: number, team: Team): Promise<void> {
	const show = getActiveShow(match);
	if (!show || show.setNumber !== setNumber || !show.sides.includes(team)) return;
	const payload = buildShowPayload(match, show, await getLineups(match.id));
	matchSSEEmitter.emit(match.id, { type: 'lineupShow', data: payload });
}

/** Validates and stores a lineup as confirmed. */
export async function saveLineup(
	match: MatchRow,
	setNumber: number,
	team: Team,
	input: LineupInput
): Promise<ServiceResult<Lineup>> {
	const normalized = normalizeLineupInput(input);
	const issues = validateLineup(normalized);
	if (issues.length > 0) return { ok: false, status: 400, error: 'Invalid lineup', issues };

	const saved = await upsertLineup(match.id, setNumber, team, normalized, 'confirmed', new Date());
	matchSSEEmitter.emit(match.id, { type: 'lineup', data: { setNumber, team, status: 'confirmed' } });
	await emitShowIfShown(match, setNumber, team);
	return ok(saved);
}

/** Deletes a stored lineup. A shown lineup that becomes empty on every shown side is hidden. */
export async function resetLineup(match: MatchRow, setNumber: number, team: Team): Promise<Lineup> {
	await db
		.delete(lineups)
		.where(and(eq(lineups.matchId, match.id), eq(lineups.setNumber, setNumber), eq(lineups.team, team)));
	matchSSEEmitter.emit(match.id, { type: 'lineup', data: { setNumber, team, status: 'empty' } });

	const show = getActiveShow(match);
	if (show && show.setNumber === setNumber && show.sides.includes(team)) {
		const payload = buildShowPayload(match, show, await getLineups(match.id));
		if (payload) matchSSEEmitter.emit(match.id, { type: 'lineupShow', data: payload });
		else await hideLineup(match);
	}
	return emptyLineup(setNumber, team);
}

/** Copies the lineup of an earlier set into the target set as 'carried', optionally rotated. */
export async function carryLineups(
	match: MatchRow,
	body: LineupCarryParsed
): Promise<ServiceResult<{ lineups: Lineup[]; skipped: Team[] }>> {
	const plan = planCarry(await getLineups(match.id), body);
	if (!plan.ok) return plan;
	const { sources, skipped } = plan;

	const now = new Date();
	const written: Lineup[] = [];
	for (const source of sources) {
		const carried = carryOver(source, body.toSet, body.rotate);
		written.push(await upsertLineup(match.id, body.toSet, source.team, carried, 'carried', now));
		matchSSEEmitter.emit(match.id, { type: 'lineup', data: { setNumber: body.toSet, team: source.team, status: 'carried' } });
	}
	return ok({ lineups: written, skipped });
}

/** Shows the lineup of a set in the stream for durationSec. Every shown side needs a stored lineup. */
export async function showLineup(
	match: MatchRow,
	body: LineupShowParsed,
	now: Date = new Date()
): Promise<ServiceResult<LineupShowState>> {
	const existing = await getLineups(match.id);
	const sides = TEAMS.filter((team) => body.sides.includes(team));
	const empty = sides.filter((team) => !existing.some((l) => l.setNumber === body.setNumber && l.team === team));
	if (empty.length > 0) return { ok: false, status: 409, error: 'Lineup empty', sides: empty };

	const stored: LineupShowStored = {
		setNumber: body.setNumber,
		sides,
		until: new Date(now.getTime() + body.durationSec * 1000).toISOString()
	};
	await db.update(matches).set({ lineupShow: stored }).where(eq(matches.id, match.id));

	const state: LineupShowState = { ...stored, remainingMs: body.durationSec * 1000 };
	matchSSEEmitter.emit(match.id, { type: 'lineupShow', data: buildShowPayload(match, state, existing) });
	return ok(state);
}

/** Hides the shown lineup. Safe to call when nothing is shown. */
export async function hideLineup(match: MatchRow): Promise<void> {
	await db.update(matches).set({ lineupShow: null }).where(eq(matches.id, match.id));
	matchSSEEmitter.emit(match.id, { type: 'lineupShow', data: null });
}

function noRoster(): RosterResult {
	return { source: 'none', players: [], message: NO_ROSTER_MESSAGE };
}

function addDays(date: Date, days: number): Date {
	return new Date(date.getTime() + days * DAY_MS);
}

async function findSwissVolleyGame(orgId: string, match: MatchRow): Promise<SVGame | null> {
	if (!match.swissVolleyMatchId) return null;
	const games = match.scheduledAt
		? await getGames(orgId, addDays(match.scheduledAt, -1), addDays(match.scheduledAt, 1))
		: await getUpcomingGames(orgId);
	return games.find((game) => String(game.gameId) === match.swissVolleyMatchId) ?? null;
}

async function resolveSwissVolleyTeamIds(match: MatchRow): Promise<Record<Team, string | null>> {
	const game = await findSwissVolleyGame(match.orgId, match);
	if (game) return { home: String(game.teams.home.teamId), guest: String(game.teams.away.teamId) };
	const ownTeam = match.teamId ? await db.query.teams.findFirst({ where: eq(teams.id, match.teamId) }) : undefined;
	return { home: ownTeam?.swissVolleyTeamId ?? null, guest: null };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new Error(`timeout after ${ms} ms`)), ms);
	});
	return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function isApiKeyMissing(error: unknown): boolean {
	return error instanceof Error && error.message === API_KEY_MISSING_MESSAGE;
}

function logRosterFailure(match: MatchRow, side: string, error: unknown): void {
	const message = error instanceof Error ? error.message : String(error);
	console.error(`[lineup] roster failed orgId=${match.orgId} matchId=${match.id} side=${side}: ${message}`);
}

async function fetchRoster(match: MatchRow, side: Team, swissVolleyTeamId: string | null): Promise<RosterResult> {
	if (!swissVolleyTeamId) return noRoster();
	const cacheKey = `${match.orgId}:${swissVolleyTeamId}`;
	if (failedRosterFetches.has(cacheKey)) return noRoster();
	try {
		const players = await withTimeout(getTeamRoster(match.orgId, swissVolleyTeamId), ROSTER_TIMEOUT_MS);
		return { source: 'swissvolley', players, message: null };
	} catch (error) {
		if (dev && isApiKeyMissing(error)) throw error;
		failedRosterFetches.set(cacheKey, true);
		logRosterFailure(match, side, error);
		return noRoster();
	}
}

async function resolveTeamIds(match: MatchRow): Promise<Record<Team, string | null> | null> {
	const cacheKey = `${match.orgId}:match:${match.id}`;
	if (failedRosterFetches.has(cacheKey)) return null;
	try {
		return await withTimeout(resolveSwissVolleyTeamIds(match), ROSTER_TIMEOUT_MS);
	} catch (error) {
		if (dev && isApiKeyMissing(error)) throw error;
		failedRosterFetches.set(cacheKey, true);
		logRosterFailure(match, 'game', error);
		return null;
	}
}

async function loadRosters(match: MatchRow): Promise<Rosters> {
	const ids = await resolveTeamIds(match);
	if (!ids) return { home: noRoster(), guest: noRoster() };
	const [home, guest] = await Promise.all([fetchRoster(match, 'home', ids.home), fetchRoster(match, 'guest', ids.guest)]);
	return { home, guest };
}

/**
 * Rosters of both teams. A failing side is returned as source 'none'. In dev the sample rosters
 * are served when LINEUP_ROSTER_FIXTURE is 1 or no Swiss Volley key is configured.
 */
export async function getRosters(match: MatchRow): Promise<Rosters> {
	if (dev && env.LINEUP_ROSTER_FIXTURE === '1') return SAMPLE_ROSTERS;
	try {
		return await loadRosters(match);
	} catch (error) {
		if (dev && isApiKeyMissing(error)) return SAMPLE_ROSTERS;
		throw error;
	}
}
