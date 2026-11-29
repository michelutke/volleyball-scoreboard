import { LRUCache } from 'lru-cache';
import { db } from '$lib/server/db/index.js';
import { settings } from '$lib/server/db/schema.js';
import { decrypt } from '$lib/server/crypto.js';
import { and, eq } from 'drizzle-orm';
import { toRosterPlayers } from '$lib/lineup.js';
import type { RosterPlayer } from '$lib/types.js';

const BASE_URL = 'https://api.volleyball.ch';
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

const cache = new LRUCache<string, object>({
	max: 500,
	ttl: CACHE_TTL
});

function getCached<T>(key: string): T | null {
	const val = cache.get(key);
	return (val as T) ?? null;
}

function setCache(key: string, data: object): void {
	cache.set(key, data);
}

async function getApiKey(orgId: string): Promise<string> {
	const row = await db
		.select()
		.from(settings)
		.where(and(eq(settings.orgId, orgId), eq(settings.key, 'swissVolleyApiKey')))
		.limit(1);
	if (!row[0]) throw new Error('Swiss Volley API key not configured');
	return decrypt(row[0].value);
}

export interface SVTeam {
	teamId: number;
	seasonalTeamId: number;
	caption: string;
	gender: string;
	league: { leagueId: number; caption: string };
	club: { clubId: number; clubCaption: string };
}

export interface SVGameTeam {
	teamId: number;
	seasonalTeamId: number;
	caption: string;
	clubId: number;
	clubCaption: string;
	logo: string | null;
}

export interface SVGame {
	gameId: number;
	playDate: string;
	playDateUtc: string;
	gender: string;
	status: number;
	teams: { home: SVGameTeam; away: SVGameTeam };
	league: { leagueId: number; caption: string; season: number };
	hall: {
		hallId: number;
		caption: string;
		street: string;
		number: string;
		zip: number;
		city: string;
	} | null;
	setResults: unknown[];
	resultSummary: unknown[];
}

async function apiFetch<T>(path: string, orgId: string): Promise<T> {
	const cacheKey = `${orgId}:${path}`;
	const cached = getCached<T>(cacheKey);
	if (cached) return cached;

	const apiKey = await getApiKey(orgId);

	const res = await fetch(`${BASE_URL}${path}`, {
		headers: {
			Authorization: apiKey,
			Accept: 'application/json'
		}
	});

	if (!res.ok) {
		throw new Error(`Swiss Volley API error: ${res.status} ${res.statusText}`);
	}

	const data = await res.json();
	setCache(cacheKey, data);
	return data as T;
}

export async function getTeams(orgId: string): Promise<SVTeam[]> {
	return apiFetch<SVTeam[]>('/indoor/teams', orgId);
}

export async function getUpcomingGames(orgId: string): Promise<SVGame[]> {
	return apiFetch<SVGame[]>('/indoor/upcomingGames', orgId);
}

/**
 * Games of the club between two dates, including cup games. Both dates are always sent: without
 * dateEnd the API stops at the current date and returns no future games.
 */
export async function getGames(orgId: string, dateStart: Date, dateEnd: Date): Promise<SVGame[]> {
	const day = (date: Date): string => date.toISOString().slice(0, 10);
	return apiFetch<SVGame[]>(
		`/indoor/games?includeCup=1&dateStart=${day(dateStart)}&dateEnd=${day(dateEnd)}`,
		orgId
	);
}

/** Roster of a Swiss Volley team. Every field of the response may be null or missing. */
export async function getTeamRoster(orgId: string, swissVolleyTeamId: string): Promise<RosterPlayer[]> {
	const raw = await apiFetch<unknown>(`/indoor/teams/${encodeURIComponent(swissVolleyTeamId)}`, orgId);
	return toRosterPlayers(raw);
}
