import { describe, it, expect, vi, beforeEach } from 'vitest';

const matchesFindFirstMock = vi.hoisted(() => vi.fn());
const scoresFindFirstMock = vi.hoisted(() => vi.fn());
const timeoutsFindManyMock = vi.hoisted(() => vi.fn());
const designTemplatesFindFirstMock = vi.hoisted(() => vi.fn());
const settingsFindManyMock = vi.hoisted(() => vi.fn());
const lineupsFindManyMock = vi.hoisted(() => vi.fn());
const toMatchStateMock = vi.hoisted(() => vi.fn());

vi.mock('$lib/server/db/index.js', () => ({
	db: {
		query: {
			matches: { findFirst: matchesFindFirstMock },
			scores: { findFirst: scoresFindFirstMock },
			timeouts: { findMany: timeoutsFindManyMock },
			designTemplates: { findFirst: designTemplatesFindFirstMock },
			settings: { findMany: settingsFindManyMock },
			lineups: { findMany: lineupsFindManyMock }
		}
	}
}));

vi.mock('$lib/server/match-state.js', () => ({
	toMatchState: toMatchStateMock
}));

const { loadMatchOverlayData } = await import('./overlay-data.js');

describe('loadMatchOverlayData', () => {
	beforeEach(() => {
		matchesFindFirstMock.mockReset();
		scoresFindFirstMock.mockReset();
		timeoutsFindManyMock.mockReset();
		designTemplatesFindFirstMock.mockReset();
		settingsFindManyMock.mockReset();
		lineupsFindManyMock.mockReset();
		toMatchStateMock.mockReset();
	});

	it('returns null-safe defaults when the match does not exist', async () => {
		matchesFindFirstMock.mockResolvedValue(undefined);

		const result = await loadMatchOverlayData(999);

		expect(result).toEqual({
			match: null,
			timeouts: { home: 0, guest: 0 },
			customCode: null,
			templateId: null,
			scoreboardLayout: null,
			scoreboardOptions: null,
			lineupShow: null
		});
		expect(scoresFindFirstMock).not.toHaveBeenCalled();
	});

	it('returns null-safe defaults when there is no score yet', async () => {
		matchesFindFirstMock.mockResolvedValue({ id: 1, orgId: 'org-1', designTemplateId: null });
		scoresFindFirstMock.mockResolvedValue(undefined);

		const result = await loadMatchOverlayData(1);

		expect(result).toEqual({
			match: null,
			timeouts: { home: 0, guest: 0 },
			customCode: null,
			templateId: null,
			scoreboardLayout: null,
			scoreboardOptions: null,
			lineupShow: null
		});
		expect(timeoutsFindManyMock).not.toHaveBeenCalled();
	});

	it('loads timeouts, template, and org defaults when a score exists', async () => {
		matchesFindFirstMock.mockResolvedValue({
			id: 1,
			orgId: 'org-1',
			designTemplateId: 5,
			scoreboardLayout: null,
			scoreboardOptions: null,
			lineupShow: null
		});
		scoresFindFirstMock.mockResolvedValue({ currentSet: 2 });
		timeoutsFindManyMock.mockResolvedValueOnce([{ id: 1 }]).mockResolvedValueOnce([]);
		designTemplatesFindFirstMock.mockResolvedValue({ id: 5, orgId: 'org-1', isPublic: false, customCode: '<div>custom</div>' });
		settingsFindManyMock.mockResolvedValue([
			{ key: 'defaultScoreboardLayout', value: 'classic' },
			{ key: 'defaultScoreboardOptions', value: '{"foo":"bar"}' }
		]);
		toMatchStateMock.mockReturnValue({ matchId: 1 });

		const result = await loadMatchOverlayData(1);

		expect(result).toEqual({
			match: { matchId: 1 },
			timeouts: { home: 1, guest: 0 },
			customCode: '<div>custom</div>',
			templateId: 5,
			scoreboardLayout: 'classic',
			scoreboardOptions: { foo: 'bar' },
			lineupShow: null
		});
	});

	it('never exposes another org\'s private custom code', async () => {
		matchesFindFirstMock.mockResolvedValue({ id: 1, orgId: 'org-b', designTemplateId: 5 });
		scoresFindFirstMock.mockResolvedValue({ currentSet: 1 });
		timeoutsFindManyMock.mockResolvedValue([]);
		designTemplatesFindFirstMock.mockResolvedValue({ id: 5, orgId: 'org-a', isPublic: false, customCode: '<secret/>' });
		settingsFindManyMock.mockResolvedValue([]);
		toMatchStateMock.mockReturnValue({ matchId: 1 });

		const result = await loadMatchOverlayData(1);

		expect(result.customCode).toBeNull();
		expect(result.templateId).toBeNull();
	});

	it('still serves a public library template referenced by an older match', async () => {
		matchesFindFirstMock.mockResolvedValue({ id: 1, orgId: 'org-b', designTemplateId: 5 });
		scoresFindFirstMock.mockResolvedValue({ currentSet: 1 });
		timeoutsFindManyMock.mockResolvedValue([]);
		designTemplatesFindFirstMock.mockResolvedValue({ id: 5, orgId: 'org-a', isPublic: true, customCode: '<pub/>' });
		settingsFindManyMock.mockResolvedValue([]);
		toMatchStateMock.mockReturnValue({ matchId: 1 });

		expect((await loadMatchOverlayData(1)).customCode).toBe('<pub/>');
	});

	it('returns the shown lineup even before the first score row', async () => {
		const until = new Date(Date.now() + 15_000).toISOString();
		matchesFindFirstMock.mockResolvedValue({
			id: 1,
			orgId: 'org-1',
			homeTeamName: 'VBC Thun',
			guestTeamName: 'Volley Bern',
			homeJerseyColor: '#1e40af',
			guestJerseyColor: '#dc2626',
			lineupShow: { setNumber: 1, sides: ['home'], until }
		});
		scoresFindFirstMock.mockResolvedValue(undefined);
		lineupsFindManyMock.mockResolvedValue([
			{
				setNumber: 1,
				team: 'home',
				status: 'confirmed',
				hasPositions: false,
				updatedAt: new Date(),
				starters: Array.from({ length: 6 }, (_, i) => ({ number: i + 1, name: null })),
				liberos: []
			}
		]);

		const result = await loadMatchOverlayData(1);

		expect(result.match).toBeNull();
		expect(result.lineupShow).toMatchObject({ setNumber: 1, until, teams: [{ team: 'home', teamName: 'VBC Thun' }] });
	});

	it('returns no lineup show when the stored show is over', async () => {
		matchesFindFirstMock.mockResolvedValue({
			id: 1,
			orgId: 'org-1',
			lineupShow: { setNumber: 1, sides: ['home'], until: new Date(Date.now() - 1000).toISOString() }
		});
		scoresFindFirstMock.mockResolvedValue(undefined);

		expect((await loadMatchOverlayData(1)).lineupShow).toBeNull();
		expect(lineupsFindManyMock).not.toHaveBeenCalled();
	});
});
