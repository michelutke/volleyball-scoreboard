import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SAMPLE_LINEUPS_SET1, SAMPLE_ROSTERS } from '$lib/lineup-sample.js';
import type { LineupInput, LineupSlot } from '$lib/types.js';

const lineupsFindMany = vi.hoisted(() => vi.fn());
const scoresFindFirst = vi.hoisted(() => vi.fn());
const teamsFindFirst = vi.hoisted(() => vi.fn());
const insertValues = vi.hoisted(() => vi.fn());
const updateSet = vi.hoisted(() => vi.fn());
const deleteWhere = vi.hoisted(() => vi.fn());
const emit = vi.hoisted(() => vi.fn());
const getGames = vi.hoisted(() => vi.fn());
const getUpcomingGames = vi.hoisted(() => vi.fn());
const getTeamRoster = vi.hoisted(() => vi.fn());
const environment = vi.hoisted(() => ({ dev: false }));
const privateEnv = vi.hoisted(() => ({ LINEUP_ROSTER_FIXTURE: undefined as string | undefined }));

vi.mock('$lib/server/db/index.js', () => ({
	db: {
		query: {
			lineups: { findMany: lineupsFindMany },
			scores: { findFirst: scoresFindFirst },
			teams: { findFirst: teamsFindFirst }
		},
		insert: () => ({ values: insertValues }),
		update: () => ({ set: updateSet }),
		delete: () => ({ where: deleteWhere })
	}
}));
vi.mock('$lib/server/sse.js', () => ({ matchSSEEmitter: { emit } }));
vi.mock('$lib/server/swiss-volley.js', () => ({ getGames, getUpcomingGames, getTeamRoster }));
vi.mock('$app/environment', () => ({
	get dev() {
		return environment.dev;
	}
}));
vi.mock('$env/dynamic/private', () => ({ env: privateEnv }));

const {
	carryLineups,
	getActiveShow,
	getActiveShowPayload,
	getCurrentSet,
	getRosters,
	hideLineup,
	resetLineup,
	saveLineup,
	showLineup
} = await import('./lineup.js');

type MatchArg = Parameters<typeof saveLineup>[0];

const NOW = new Date('2026-03-01T10:00:00.000Z');

function matchRow(overrides: Record<string, unknown> = {}): MatchArg {
	return {
		id: 7,
		orgId: 'org-1',
		teamId: null,
		homeTeamName: 'VBC Thun',
		guestTeamName: 'Volley Bern',
		homeJerseyColor: '#1e40af',
		guestJerseyColor: '#dc2626',
		swissVolleyMatchId: null,
		scheduledAt: null,
		lineupShow: null,
		...overrides
	} as unknown as MatchArg;
}

function storedRow(setNumber: number, team: 'home' | 'guest', overrides: Record<string, unknown> = {}) {
	const sample = SAMPLE_LINEUPS_SET1.find((l) => l.team === team)!;
	return {
		id: 1,
		matchId: 7,
		setNumber,
		team,
		hasPositions: true,
		starters: sample.starters,
		liberos: sample.liberos,
		status: 'confirmed',
		updatedAt: NOW,
		...overrides
	};
}

function validInput(overrides: Partial<LineupInput> = {}): LineupInput {
	return { hasPositions: true, starters: structuredClone(SAMPLE_LINEUPS_SET1[0].starters), liberos: [], ...overrides };
}

const emitted = (type: string) => emit.mock.calls.filter(([, event]) => event.type === type).map(([, event]) => event);

beforeEach(() => {
	for (const mock of [lineupsFindMany, scoresFindFirst, teamsFindFirst, insertValues, updateSet, deleteWhere, emit, getGames, getUpcomingGames, getTeamRoster]) {
		mock.mockReset();
	}
	environment.dev = false;
	privateEnv.LINEUP_ROSTER_FIXTURE = undefined;
	lineupsFindMany.mockResolvedValue([]);
	insertValues.mockImplementation((values) => ({
		onConflictDoUpdate: vi.fn(() => ({ returning: () => Promise.resolve([{ id: 1, ...values }]) }))
	}));
	updateSet.mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) });
	deleteWhere.mockResolvedValue(undefined);
	vi.spyOn(console, 'error').mockClear().mockImplementation(() => {});
});

describe('getCurrentSet', () => {
	it('returns the set of the latest score row and 1 without one', async () => {
		scoresFindFirst.mockResolvedValueOnce({ currentSet: 3 }).mockResolvedValueOnce(undefined);
		expect(await getCurrentSet(7)).toBe(3);
		expect(await getCurrentSet(7)).toBe(1);
	});
});

describe('saveLineup', () => {
	it('stores a valid lineup as confirmed and emits lineup', async () => {
		const result = await saveLineup(matchRow(), 1, 'home', validInput());
		expect(result).toMatchObject({ ok: true, data: { setNumber: 1, team: 'home', status: 'confirmed' } });
		expect(insertValues).toHaveBeenCalledWith(expect.objectContaining({ matchId: 7, setNumber: 1, team: 'home', status: 'confirmed' }));
		expect(emitted('lineup')).toEqual([{ type: 'lineup', data: { setNumber: 1, team: 'home', status: 'confirmed' } }]);
		expect(emitted('lineupShow')).toEqual([]);
	});

	it('returns 400 with issues and writes nothing for an invalid lineup', async () => {
		const starters: LineupSlot[] = validInput().starters;
		starters[2] = { number: null, name: null };
		const result = await saveLineup(matchRow(), 1, 'home', validInput({ starters }));
		expect(result).toMatchObject({ ok: false, status: 400, issues: [{ code: 'incomplete', index: 2 }] });
		expect(insertValues).not.toHaveBeenCalled();
		expect(emit).not.toHaveBeenCalled();
	});

	it('emits lineupShow when the saved lineup is part of the active show', async () => {
		const until = new Date(Date.now() + 15_000).toISOString();
		lineupsFindMany.mockResolvedValue([storedRow(1, 'home')]);
		await saveLineup(matchRow({ lineupShow: { setNumber: 1, sides: ['home'], until } }), 1, 'home', validInput());
		const [event] = emitted('lineupShow');
		expect(event.data).toMatchObject({ setNumber: 1, until, teams: [{ team: 'home', teamName: 'VBC Thun' }] });
		expect(event.data.remainingMs).toBeGreaterThan(0);
	});

	it('does not emit lineupShow for another set', async () => {
		const until = new Date(Date.now() + 15_000).toISOString();
		await saveLineup(matchRow({ lineupShow: { setNumber: 2, sides: ['home'], until } }), 1, 'home', validInput());
		expect(emitted('lineupShow')).toEqual([]);
	});
});

describe('resetLineup', () => {
	it('deletes the row, emits lineup and returns an empty lineup', async () => {
		const result = await resetLineup(matchRow(), 1, 'guest');
		expect(deleteWhere).toHaveBeenCalled();
		expect(result).toMatchObject({ setNumber: 1, team: 'guest', status: 'empty', updatedAt: null });
		expect(emitted('lineup')[0].data.status).toBe('empty');
	});

	it('hides a shown lineup when every shown side becomes empty', async () => {
		const until = new Date(Date.now() + 15_000).toISOString();
		await resetLineup(matchRow({ lineupShow: { setNumber: 1, sides: ['home'], until } }), 1, 'home');
		expect(emitted('lineupShow')).toEqual([{ type: 'lineupShow', data: null }]);
	});

	it('keeps showing the remaining side', async () => {
		const until = new Date(Date.now() + 15_000).toISOString();
		lineupsFindMany.mockResolvedValue([storedRow(1, 'guest')]);
		await resetLineup(matchRow({ lineupShow: { setNumber: 1, sides: ['home', 'guest'], until } }), 1, 'home');
		expect(emitted('lineupShow')[0].data.teams.map((t: { team: string }) => t.team)).toEqual(['guest']);
	});
});

describe('carryLineups', () => {
	const body = { toSet: 2, team: 'both' as const, rotate: 0, overwrite: false };

	it('returns 400 when the source set is not before the target set', async () => {
		lineupsFindMany.mockResolvedValue([storedRow(1, 'home')]);
		expect(await carryLineups(matchRow(), { ...body, fromSet: 3 })).toMatchObject({ ok: false, status: 400 });
		expect(insertValues).not.toHaveBeenCalled();
	});

	it('returns 404 when the source set is empty', async () => {
		expect(await carryLineups(matchRow(), body)).toMatchObject({ ok: false, status: 404, error: 'Nothing to carry' });
	});

	it('returns 409 and writes nothing when the target is confirmed without overwrite', async () => {
		lineupsFindMany.mockResolvedValue([storedRow(1, 'home'), storedRow(2, 'home')]);
		expect(await carryLineups(matchRow(), { ...body, team: 'home' })).toMatchObject({ ok: false, status: 409 });
		expect(insertValues).not.toHaveBeenCalled();
	});

	it('overwrites a confirmed target when asked to', async () => {
		lineupsFindMany.mockResolvedValue([storedRow(1, 'home'), storedRow(2, 'home')]);
		const result = await carryLineups(matchRow(), { ...body, team: 'home', overwrite: true });
		expect(result).toMatchObject({ ok: true, data: { skipped: [], lineups: [{ setNumber: 2, status: 'carried' }] } });
	});

	it('carries both teams and lists the one with an empty source as skipped', async () => {
		lineupsFindMany.mockResolvedValue([storedRow(1, 'home')]);
		const result = await carryLineups(matchRow(), body);
		expect(result).toMatchObject({ ok: true, data: { skipped: ['guest'] } });
		expect(emitted('lineup')).toEqual([{ type: 'lineup', data: { setNumber: 2, team: 'home', status: 'carried' } }]);
	});

	it('rotates the starters clockwise', async () => {
		lineupsFindMany.mockResolvedValue([storedRow(1, 'home')]);
		const result = await carryLineups(matchRow(), { ...body, team: 'home', rotate: 1 });
		if (!result.ok) throw new Error('expected ok');
		expect(result.data.lineups[0].starters.map((s) => s.number)).toEqual([3, 7, 5, 8, 11, 9]);
	});

	it('returns 400 for a rotation on a lineup without positions', async () => {
		lineupsFindMany.mockResolvedValue([storedRow(1, 'home', { hasPositions: false })]);
		expect(await carryLineups(matchRow(), { ...body, team: 'home', rotate: 2 })).toMatchObject({
			ok: false,
			status: 400,
			error: 'Rotation needs positions'
		});
		expect(insertValues).not.toHaveBeenCalled();
	});
});

describe('showLineup', () => {
	const body = { setNumber: 1, sides: ['guest', 'home'] as ('home' | 'guest')[], durationSec: 20 };

	it('returns 409 naming the empty side', async () => {
		lineupsFindMany.mockResolvedValue([storedRow(1, 'home')]);
		expect(await showLineup(matchRow(), body, NOW)).toMatchObject({ ok: false, status: 409, sides: ['guest'] });
		expect(updateSet).not.toHaveBeenCalled();
	});

	it('stores until as now plus the duration, home first, and emits the payload', async () => {
		lineupsFindMany.mockResolvedValue([storedRow(1, 'home'), storedRow(1, 'guest')]);
		const result = await showLineup(matchRow(), body, NOW);
		expect(result).toEqual({
			ok: true,
			data: { setNumber: 1, sides: ['home', 'guest'], until: '2026-03-01T10:00:20.000Z', remainingMs: 20_000 }
		});
		expect(updateSet).toHaveBeenCalledWith({ lineupShow: { setNumber: 1, sides: ['home', 'guest'], until: '2026-03-01T10:00:20.000Z' } });
		const [event] = emitted('lineupShow');
		expect(event.data.teams.map((t: { team: string }) => t.team)).toEqual(['home', 'guest']);
		expect(event.data.teams[0].starters[5].shortName).toBe('Schneider');
	});
});

describe('getActiveShow', () => {
	const stored = { setNumber: 1, sides: ['home'], until: '2026-03-01T10:00:20.000Z' };

	it('returns the remaining time before until', () => {
		expect(getActiveShow(matchRow({ lineupShow: stored }), NOW)).toEqual({ ...stored, remainingMs: 20_000 });
	});

	it('returns null at and after until and without a show', () => {
		expect(getActiveShow(matchRow({ lineupShow: stored }), new Date('2026-03-01T10:00:20.000Z'))).toBeNull();
		expect(getActiveShow(matchRow({ lineupShow: stored }), new Date('2026-03-01T10:05:00.000Z'))).toBeNull();
		expect(getActiveShow(matchRow(), NOW)).toBeNull();
	});

	it('gives no payload and reads no lineups when nothing is shown', async () => {
		expect(await getActiveShowPayload(matchRow(), NOW)).toBeNull();
		expect(lineupsFindMany).not.toHaveBeenCalled();
	});

	it('gives no payload instead of throwing when the lineups cannot be read', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		lineupsFindMany.mockRejectedValueOnce(new Error('relation "lineups" does not exist'));
		expect(await getActiveShowPayload(matchRow({ lineupShow: stored }), NOW)).toBeNull();
		expect(console.error).toHaveBeenCalledWith(expect.stringContaining('[lineup] show payload failed'), expect.any(Error));
	});
});

describe('hideLineup', () => {
	it('clears the column and emits a null show', async () => {
		await hideLineup(matchRow());
		expect(updateSet).toHaveBeenCalledWith({ lineupShow: null });
		expect(emitted('lineupShow')).toEqual([{ type: 'lineupShow', data: null }]);
	});
});

describe('getRosters', () => {
	const game = { gameId: 55, teams: { home: { teamId: 101 }, away: { teamId: 202 } } };
	const players = [{ number: 9, firstName: 'A', lastName: 'B', isCaptain: false, position: null }];

	it('uses the home and away team ids of the game', async () => {
		getGames.mockResolvedValue([game]);
		getTeamRoster.mockResolvedValue(players);
		const rosters = await getRosters(matchRow({ swissVolleyMatchId: '55', scheduledAt: new Date('2026-03-05T18:00:00Z') }));
		expect(getTeamRoster).toHaveBeenCalledWith('org-1', '101');
		expect(getTeamRoster).toHaveBeenCalledWith('org-1', '202');
		expect(rosters.home).toEqual({ source: 'swissvolley', players, message: null });
		expect(getGames).toHaveBeenCalledWith('org-1', new Date('2026-03-04T18:00:00Z'), new Date('2026-03-06T18:00:00Z'));
	});

	it('looks in the upcoming games when the match has no date', async () => {
		getUpcomingGames.mockResolvedValue([game]);
		getTeamRoster.mockResolvedValue(players);
		await getRosters(matchRow({ swissVolleyMatchId: '55' }));
		expect(getUpcomingGames).toHaveBeenCalledWith('org-1');
	});

	it('uses the own team as home when no game is found', async () => {
		teamsFindFirst.mockResolvedValue({ swissVolleyTeamId: '77' });
		getTeamRoster.mockResolvedValue(players);
		const rosters = await getRosters(matchRow({ teamId: 4 }));
		expect(getTeamRoster).toHaveBeenCalledTimes(1);
		expect(getTeamRoster).toHaveBeenCalledWith('org-1', '77');
		expect(rosters.home.source).toBe('swissvolley');
		expect(rosters.guest).toMatchObject({ source: 'none', players: [] });
	});

	it('falls back to none for a failing side and keeps the other', async () => {
		getGames.mockResolvedValue([game]);
		getTeamRoster.mockImplementation(async (_org: string, id: string) => {
			if (id === '202') throw new Error('Swiss Volley API error: 403 Forbidden');
			return players;
		});
		const rosters = await getRosters(matchRow({ swissVolleyMatchId: '55', scheduledAt: NOW, orgId: 'org-2' }));
		expect(rosters.home.source).toBe('swissvolley');
		expect(rosters.guest).toEqual({ source: 'none', players: [], message: 'Kader nicht verfügbar, Nummern von Hand eingeben' });
		expect(console.error).toHaveBeenCalledWith(expect.stringContaining('[lineup] roster failed orgId=org-2 matchId=7 side=guest'));
	});

	it('does not ask again for 5 minutes after a failure', async () => {
		teamsFindFirst.mockResolvedValue({ swissVolleyTeamId: '88' });
		getTeamRoster.mockRejectedValue(new Error('boom'));
		await getRosters(matchRow({ teamId: 4, orgId: 'org-3' }));
		await getRosters(matchRow({ teamId: 4, orgId: 'org-3' }));
		expect(getTeamRoster).toHaveBeenCalledTimes(1);
	});

	it('gives none for both sides when the game lookup fails', async () => {
		getUpcomingGames.mockRejectedValue(new Error('down'));
		const rosters = await getRosters(matchRow({ swissVolleyMatchId: '55', orgId: 'org-4' }));
		expect(rosters.home.source).toBe('none');
		expect(rosters.guest.source).toBe('none');
	});

	it('does not look up the game again for 5 minutes after a failure', async () => {
		getUpcomingGames.mockRejectedValue(new Error('down'));
		const match = matchRow({ swissVolleyMatchId: '55', orgId: 'org-7' });
		await getRosters(match);
		await getRosters(match);
		expect(getUpcomingGames).toHaveBeenCalledTimes(1);
		expect(console.error).toHaveBeenCalledTimes(1);
	});

	it('gives up on a game lookup that takes longer than 8 seconds', async () => {
		vi.useFakeTimers();
		try {
			getUpcomingGames.mockReturnValue(new Promise(() => {}));
			const pending = getRosters(matchRow({ swissVolleyMatchId: '55', orgId: 'org-8' }));
			await vi.advanceTimersByTimeAsync(8_000);
			expect((await pending).home.source).toBe('none');
		} finally {
			vi.useRealTimers();
		}
	});

	it('serves the fixture in dev with the flag', async () => {
		environment.dev = true;
		privateEnv.LINEUP_ROSTER_FIXTURE = '1';
		expect(await getRosters(matchRow({ teamId: 4 }))).toBe(SAMPLE_ROSTERS);
		expect(getTeamRoster).not.toHaveBeenCalled();
	});

	it('serves the fixture in dev when no Swiss Volley key is configured', async () => {
		environment.dev = true;
		teamsFindFirst.mockResolvedValue({ swissVolleyTeamId: '99' });
		getTeamRoster.mockRejectedValue(new Error('Swiss Volley API key not configured'));
		expect(await getRosters(matchRow({ teamId: 4, orgId: 'org-5' }))).toBe(SAMPLE_ROSTERS);
	});

	it('never serves the fixture outside dev', async () => {
		privateEnv.LINEUP_ROSTER_FIXTURE = '1';
		teamsFindFirst.mockResolvedValue({ swissVolleyTeamId: '98' });
		getTeamRoster.mockRejectedValue(new Error('Swiss Volley API key not configured'));
		const rosters = await getRosters(matchRow({ teamId: 4, orgId: 'org-6' }));
		expect(rosters.home.source).toBe('none');
	});
});
