import { describe, it, expect, vi, beforeEach } from 'vitest';

const matchesFindFirstMock = vi.hoisted(() => vi.fn());
const settingsFindFirstMock = vi.hoisted(() => vi.fn());
const selectWhereMock = vi.hoisted(() => vi.fn());
const insertValuesMock = vi.hoisted(() => vi.fn());
const updateSetMock = vi.hoisted(() => vi.fn());
const getGamesMock = vi.hoisted(() => vi.fn());
const getDefaultTemplateMock = vi.hoisted(() => vi.fn());
const shouldSyncMock = vi.hoisted(() => vi.fn());

vi.mock('$lib/server/db/index.js', () => ({
	db: {
		query: {
			matches: { findFirst: matchesFindFirstMock },
			settings: { findFirst: settingsFindFirstMock }
		},
		select: () => ({ from: () => ({ where: selectWhereMock }) }),
		insert: () => ({ values: insertValuesMock }),
		update: () => ({ set: updateSetMock })
	}
}));
vi.mock('$lib/server/swiss-volley.js', () => ({
	getTeams: vi.fn(),
	getGames: getGamesMock
}));
vi.mock('$lib/server/design-template.js', () => ({
	getDefaultTemplate: getDefaultTemplateMock,
	templateToMatchColors: () => ({})
}));
vi.mock('$lib/server/match-service.js', () => ({
	UPCOMING_LOOKBACK_MS: 12 * 60 * 60 * 1000
}));
vi.mock('$lib/server/sync-throttle.js', () => ({ shouldSync: shouldSyncMock }));

const { syncMatches, syncPinnedTeamMatches } = await import('./sync');

const NOW = new Date('2026-10-14T12:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;

function game(gameId: number, playDateUtc: string | null, teamId = 10) {
	const side = (id: number, caption: string) => ({
		teamId: id,
		caption,
		logo: null
	});
	return {
		gameId,
		playDateUtc,
		teams: { home: side(teamId, ` Home ${gameId} `), away: side(99, 'Guest') },
		league: { caption: '2. Liga' },
		hall: null
	};
}

function team(id: number, swissVolleyTeamId: string | null) {
	return { id, orgId: 'org-1', name: `Team ${id}`, swissVolleyTeamId };
}

describe('syncMatches', () => {
	beforeEach(() => {
		matchesFindFirstMock.mockReset();
		insertValuesMock.mockReset();
		updateSetMock.mockReset();
		getGamesMock.mockReset();
		getDefaultTemplateMock.mockReset();
		matchesFindFirstMock.mockResolvedValue(undefined);
		getDefaultTemplateMock.mockResolvedValue(null);
		updateSetMock.mockReturnValue({ where: vi.fn() });
	});

	it('asks Swiss Volley for the lookback until eight weeks ahead', async () => {
		getGamesMock.mockResolvedValue([]);
		await syncMatches(1, '10', 'org-1', NOW);
		expect(getGamesMock).toHaveBeenCalledWith(
			'org-1',
			new Date(NOW.getTime() - 12 * 60 * 60 * 1000),
			new Date(NOW.getTime() + 56 * DAY_MS)
		);
	});

	it('does not import games older than the lookback', async () => {
		getGamesMock.mockResolvedValue([
			game(1, new Date(NOW.getTime() - 3 * DAY_MS).toISOString()),
			game(2, new Date(NOW.getTime() - 13 * 60 * 60 * 1000).toISOString())
		]);
		const synced = await syncMatches(1, '10', 'org-1', NOW);
		expect(synced).toBe(0);
		expect(insertValuesMock).not.toHaveBeenCalled();
	});

	it('imports games inside the lookback and several weeks ahead as upcoming', async () => {
		getGamesMock.mockResolvedValue([
			game(1, new Date(NOW.getTime() - 60 * 60 * 1000).toISOString()),
			game(2, new Date(NOW.getTime() + 28 * DAY_MS).toISOString())
		]);
		const synced = await syncMatches(1, '10', 'org-1', NOW);
		expect(synced).toBe(2);
		expect(insertValuesMock).toHaveBeenCalledTimes(2);
		expect(insertValuesMock.mock.calls[1][0]).toMatchObject({
			orgId: 'org-1',
			teamId: 1,
			swissVolleyMatchId: '2',
			status: 'upcoming',
			homeTeamName: 'Home 2',
			scheduledAt: new Date(NOW.getTime() + 28 * DAY_MS)
		});
	});

	it('skips games without a play date', async () => {
		getGamesMock.mockResolvedValue([game(1, null)]);
		const synced = await syncMatches(1, '10', 'org-1', NOW);
		expect(synced).toBe(0);
		expect(insertValuesMock).not.toHaveBeenCalled();
	});

	it('ignores games of other teams', async () => {
		getGamesMock.mockResolvedValue([game(1, new Date(NOW.getTime() + DAY_MS).toISOString(), 55)]);
		expect(await syncMatches(1, '10', 'org-1', NOW)).toBe(0);
	});

	it('leaves live and finished rows untouched', async () => {
		getGamesMock.mockResolvedValue([game(1, new Date(NOW.getTime() + DAY_MS).toISOString())]);
		matchesFindFirstMock.mockResolvedValue({ id: 5, status: 'live' });
		const synced = await syncMatches(1, '10', 'org-1', NOW);
		expect(synced).toBe(0);
		expect(updateSetMock).not.toHaveBeenCalled();
		expect(insertValuesMock).not.toHaveBeenCalled();
	});

	it('updates existing upcoming rows', async () => {
		getGamesMock.mockResolvedValue([game(1, new Date(NOW.getTime() + DAY_MS).toISOString())]);
		matchesFindFirstMock.mockResolvedValue({ id: 5, status: 'upcoming' });
		const synced = await syncMatches(1, '10', 'org-1', NOW);
		expect(synced).toBe(1);
		expect(updateSetMock).toHaveBeenCalledTimes(1);
		expect(insertValuesMock).not.toHaveBeenCalled();
	});
});

describe('syncPinnedTeamMatches', () => {
	beforeEach(() => {
		matchesFindFirstMock.mockReset();
		settingsFindFirstMock.mockReset();
		selectWhereMock.mockReset();
		insertValuesMock.mockReset();
		getGamesMock.mockReset();
		getDefaultTemplateMock.mockReset();
		shouldSyncMock.mockReset();
		matchesFindFirstMock.mockResolvedValue(undefined);
		getDefaultTemplateMock.mockResolvedValue(null);
		shouldSyncMock.mockReturnValue(true);
		getGamesMock.mockImplementation(async () => [
			game(1, new Date(Date.now() + DAY_MS).toISOString(), 10),
			game(2, new Date(Date.now() + DAY_MS).toISOString(), 20),
			game(3, new Date(Date.now() + DAY_MS).toISOString(), 30)
		]);
	});

	function insertedTeamIds(): number[] {
		return insertValuesMock.mock.calls.map((c) => c[0].teamId);
	}

	it('syncs only the pinned teams that have a Swiss Volley id', async () => {
		selectWhereMock.mockResolvedValue([team(1, '10'), team(2, '20'), team(3, null), team(4, '30')]);
		settingsFindFirstMock.mockResolvedValue({ value: JSON.stringify([2, 3]) });
		await syncPinnedTeamMatches('org-1');
		expect(insertedTeamIds()).toEqual([2]);
		expect(shouldSyncMock).toHaveBeenCalledTimes(1);
		expect(shouldSyncMock).toHaveBeenCalledWith('matches:org-1:2');
	});

	it('syncs all teams with a Swiss Volley id when none is pinned', async () => {
		selectWhereMock.mockResolvedValue([team(1, '10'), team(2, '20'), team(3, null)]);
		settingsFindFirstMock.mockResolvedValue(undefined);
		await syncPinnedTeamMatches('org-1');
		expect(insertedTeamIds()).toEqual([1, 2]);
	});

	it('syncs all teams when the pinned list is empty', async () => {
		selectWhereMock.mockResolvedValue([team(1, '10'), team(2, '20')]);
		settingsFindFirstMock.mockResolvedValue({ value: '[]' });
		await syncPinnedTeamMatches('org-1');
		expect(insertedTeamIds()).toEqual([1, 2]);
	});

	it('skips teams that are throttled', async () => {
		selectWhereMock.mockResolvedValue([team(1, '10'), team(2, '20')]);
		settingsFindFirstMock.mockResolvedValue(undefined);
		shouldSyncMock.mockImplementation((key: string) => key !== 'matches:org-1:1');
		await syncPinnedTeamMatches('org-1');
		expect(insertedTeamIds()).toEqual([2]);
	});

	it('logs one failing team once and still syncs the others', async () => {
		selectWhereMock.mockResolvedValue([team(1, '10'), team(2, '20'), team(3, '30')]);
		settingsFindFirstMock.mockResolvedValue(undefined);
		insertValuesMock.mockImplementation(async (v: { teamId: number }) => {
			if (v.teamId === 2) throw new Error('db down');
		});
		const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		await expect(syncPinnedTeamMatches('org-1')).resolves.toBeUndefined();
		expect(insertedTeamIds()).toEqual([1, 2, 3]);
		expect(errorSpy).toHaveBeenCalledTimes(1);
		expect(errorSpy.mock.calls[0][0]).toContain('orgId=org-1');
		expect(errorSpy.mock.calls[0][0]).toContain('teamId=2');
		expect(errorSpy.mock.calls[0][0]).toContain('db down');
		errorSpy.mockRestore();
	});

	it('does not throw when the Swiss Volley API key is missing', async () => {
		selectWhereMock.mockResolvedValue([team(1, '10'), team(2, '20')]);
		settingsFindFirstMock.mockResolvedValue(undefined);
		getGamesMock.mockRejectedValue(new Error('Swiss Volley API key not configured'));
		const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		await expect(syncPinnedTeamMatches('org-1')).resolves.toBeUndefined();
		expect(insertValuesMock).not.toHaveBeenCalled();
		errorSpy.mockRestore();
	});
});
