import {
	carryOver,
	lineupFor,
	normalizeLineupInput,
	planCarry,
	validateLineup,
	type LineupIssue
} from '$lib/lineup.js';
import type {
	Lineup,
	LineupCarryBody,
	LineupInput,
	LineupShowBody,
	LineupShowState,
	Rosters,
	Team
} from '$lib/types.js';

export type ApiResult<T> =
	| { ok: true; data: T }
	| { ok: false; status: number; error: string; issues?: LineupIssue[] };

export interface LineupSnapshot {
	currentSet: number;
	lineups: Lineup[];
	show: LineupShowState | null;
}

export interface LineupApi {
	load(): Promise<ApiResult<LineupSnapshot>>;
	rosters(): Promise<ApiResult<Rosters>>;
	save(setNumber: number, team: Team, input: LineupInput): Promise<ApiResult<Lineup>>;
	reset(setNumber: number, team: Team): Promise<ApiResult<Lineup>>;
	carry(body: LineupCarryBody): Promise<ApiResult<{ lineups: Lineup[]; skipped: Team[] }>>;
	show(body: LineupShowBody): Promise<ApiResult<{ show: LineupShowState }>>;
	hide(): Promise<ApiResult<{ show: null }>>;
}

const DEFAULT_DURATION_SEC = 20;
const NETWORK_ERROR = 'Keine Verbindung';

function failure(status: number, error: string, issues?: LineupIssue[]): { ok: false; status: number; error: string; issues?: LineupIssue[] } {
	return { ok: false, status, error, issues };
}

async function request<T>(fetchFn: typeof fetch, url: string, method: string, body?: unknown): Promise<ApiResult<T>> {
	let response: Response;
	try {
		response = await fetchFn(url, {
			method,
			headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
			body: body === undefined ? undefined : JSON.stringify(body)
		});
	} catch (error) {
		if (error instanceof TypeError) return failure(0, NETWORK_ERROR);
		throw error;
	}
	const payload = await response.json().catch((error: unknown) => {
		if (error instanceof SyntaxError) return null;
		throw error;
	});
	if (response.ok) return { ok: true, data: payload as T };
	return failure(response.status, payload?.error ?? response.statusText, payload?.issues);
}

/** Api of the control pages. base is '/api/matches/12/lineup' or '/api/c/<token>/lineup'. */
export function createHttpLineupApi(base: string, fetchFn: typeof fetch = (...args) => fetch(...args)): LineupApi {
	const item = (setNumber: number, team: Team): string => `${base}/${setNumber}/${team}`;
	return {
		load: () => request(fetchFn, base, 'GET'),
		rosters: () => request(fetchFn, `${base}/rosters`, 'GET'),
		save: (setNumber, team, input) => request(fetchFn, item(setNumber, team), 'PUT', input),
		reset: (setNumber, team) => request(fetchFn, item(setNumber, team), 'DELETE'),
		carry: (body) => request(fetchFn, `${base}/carry`, 'POST', body),
		show: (body) => request(fetchFn, `${base}/show`, 'POST', body),
		hide: () => request(fetchFn, `${base}/show`, 'DELETE')
	};
}

interface MemoryShow {
	setNumber: number;
	sides: Team[];
	until: number;
}

/** In-memory api with the rules of the server, for the dev gallery and tests. */
export function createMemoryLineupApi(
	seed: { lineups: Lineup[]; rosters: Rosters; currentSet: number },
	now: () => number = Date.now
): LineupApi {
	let stored: Lineup[] = structuredClone(seed.lineups);
	let shown: MemoryShow | null = null;
	const store = (lineup: Lineup): Lineup => {
		stored = [...stored.filter((l) => !(l.setNumber === lineup.setNumber && l.team === lineup.team)), lineup];
		return lineup;
	};
	const showState = (): LineupShowState | null => {
		if (!shown || shown.until <= now()) return null;
		return { setNumber: shown.setNumber, sides: shown.sides, until: new Date(shown.until).toISOString(), remainingMs: shown.until - now() };
	};

	return {
		load: async () => ({ ok: true, data: { currentSet: seed.currentSet, lineups: structuredClone(stored), show: showState() } }),
		rosters: async () => ({ ok: true, data: seed.rosters }),
		save: async (setNumber, team, input) => {
			const normalized = normalizeLineupInput(input);
			const issues = validateLineup(normalized);
			if (issues.length > 0) return failure(400, 'Invalid lineup', issues);
			return { ok: true, data: store({ ...normalized, setNumber, team, status: 'confirmed', updatedAt: new Date(now()).toISOString() }) };
		},
		reset: async (setNumber, team) => {
			stored = stored.filter((l) => !(l.setNumber === setNumber && l.team === team));
			return { ok: true, data: lineupFor([], setNumber, team) };
		},
		carry: async (body) => {
			const plan = planCarry(stored, { rotate: 0, overwrite: false, ...body });
			if (!plan.ok) return failure(plan.status, plan.error);
			const written = plan.sources.map((source) =>
				store({ ...carryOver(source, body.toSet, body.rotate ?? 0), updatedAt: new Date(now()).toISOString() })
			);
			return { ok: true, data: { lineups: written, skipped: plan.skipped } };
		},
		show: async (body) => {
			const sides = (['home', 'guest'] as Team[]).filter((team) => body.sides.includes(team));
			const empty = sides.filter((team) => lineupFor(stored, body.setNumber, team).status === 'empty');
			if (empty.length > 0) return failure(409, 'Lineup empty');
			shown = { setNumber: body.setNumber, sides, until: now() + (body.durationSec ?? DEFAULT_DURATION_SEC) * 1000 };
			return { ok: true, data: { show: showState()! } };
		},
		hide: async () => {
			shown = null;
			return { ok: true, data: { show: null } };
		}
	};
}
