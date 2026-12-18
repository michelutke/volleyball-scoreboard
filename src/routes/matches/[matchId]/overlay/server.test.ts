import { describe, it, expect, vi, beforeEach } from 'vitest';

const matchesFindFirst = vi.hoisted(() => vi.fn());
const loadMatchOverlayDataMock = vi.hoisted(() => vi.fn());

vi.mock('$lib/server/db/index.js', () => ({ db: { query: { matches: { findFirst: matchesFindFirst } } } }));
vi.mock('$lib/server/overlay-data.js', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/server/overlay-data.js')>()),
	loadMatchOverlayData: loadMatchOverlayDataMock
}));

const { load } = await import('./+page.server');

const TOKEN = '0b5c6f7e-1d2a-4c3b-9e8f-7a6b5c4d3e2f';

function call(query = '') {
	return load({
		params: { matchId: '7' },
		url: new URL(`https://scorely.ch/matches/7/overlay${query}`)
	} as unknown as Parameters<typeof load>[0]);
}

describe('match overlay load', () => {
	beforeEach(() => {
		matchesFindFirst.mockReset().mockResolvedValue({ id: 7, orgId: 'org-a', overlayToken: TOKEN });
		loadMatchOverlayDataMock.mockReset().mockResolvedValue({ match: null });
	});

	it('test_load_validToken_grantsMatchAccess', async () => {
		await call(`?t=${TOKEN}`);
		expect(loadMatchOverlayDataMock).toHaveBeenCalledWith(7, true);
	});

	it('test_load_missingToken_deniesMatchAccess', async () => {
		await call();
		expect(loadMatchOverlayDataMock).toHaveBeenCalledWith(7, false);
	});

	it('test_load_wrongToken_deniesMatchAccess', async () => {
		await call('?t=0b5c6f7e-1d2a-4c3b-9e8f-000000000000');
		expect(loadMatchOverlayDataMock).toHaveBeenCalledWith(7, false);
	});

	it('test_load_unknownMatch_returns404', async () => {
		matchesFindFirst.mockResolvedValue(undefined);
		await expect(call(`?t=${TOKEN}`)).rejects.toMatchObject({ status: 404 });
	});
});
