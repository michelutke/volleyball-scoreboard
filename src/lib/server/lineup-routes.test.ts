import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SAMPLE_LINEUPS_SET1 } from '$lib/lineup-sample.js';

const getOrgMatch = vi.hoisted(() => vi.fn());
const getGuestMatch = vi.hoisted(() => vi.fn());
const service = vi.hoisted(() => ({
	carryLineups: vi.fn(),
	getActiveShow: vi.fn(),
	getCurrentSet: vi.fn(),
	getLineups: vi.fn(),
	getRosters: vi.fn(),
	hideLineup: vi.fn(),
	resetLineup: vi.fn(),
	saveLineup: vi.fn(),
	showLineup: vi.fn()
}));

vi.mock('$lib/server/match-service.js', () => ({ getOrgMatch, getGuestMatch }));
vi.mock('$lib/server/lineup.js', () => service);

const {
	guestMatchResolver,
	lineupCarryHandlers,
	lineupItemHandlers,
	lineupListHandlers,
	lineupRosterHandlers,
	lineupShowHandlers,
	orgMatchResolver
} = await import('./lineup-routes.js');

type Event = Parameters<ReturnType<typeof lineupListHandlers>['GET']>[0];

function event(params: Record<string, string>, body?: unknown, method = 'PUT'): Event {
	return {
		params,
		locals: { orgId: 'org-1' },
		request: new Request('http://localhost/x', {
			method,
			headers: { 'content-type': 'application/json' },
			body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body)
		})
	} as unknown as Event;
}

const upcoming = { id: 7, orgId: 'org-1', status: 'upcoming', controlToken: 'tok-1' };
const sampleInput = SAMPLE_LINEUPS_SET1[0];

beforeEach(() => {
	for (const mock of [getOrgMatch, getGuestMatch, ...Object.values(service)]) mock.mockReset();
	getOrgMatch.mockResolvedValue(upcoming);
	getGuestMatch.mockResolvedValue(upcoming);
});

describe('orgMatchResolver', () => {
	it('returns 404 for a match of another org', async () => {
		getOrgMatch.mockResolvedValue(null);
		const result = await orgMatchResolver(event({ matchId: '7' }));
		expect(result).toBeInstanceOf(Response);
		expect((result as Response).status).toBe(404);
		expect(getOrgMatch).toHaveBeenCalledWith('org-1', 7);
	});

	it('returns 404 for a non numeric match id without a lookup', async () => {
		const result = await orgMatchResolver(event({ matchId: '7x' }));
		expect((result as Response).status).toBe(404);
		expect(getOrgMatch).not.toHaveBeenCalled();
	});

	it('returns the match of the caller', async () => {
		expect(await orgMatchResolver(event({ matchId: '7' }))).toBe(upcoming);
	});
});

describe('guestMatchResolver', () => {
	it('returns 404 for an unknown token and 410 for an expired link', async () => {
		getGuestMatch.mockResolvedValueOnce(null).mockResolvedValueOnce('expired');
		expect(((await guestMatchResolver(event({ controlToken: 'x' }))) as Response).status).toBe(404);
		expect(((await guestMatchResolver(event({ controlToken: 'x' }))) as Response).status).toBe(410);
	});
});

describe('lineupListHandlers', () => {
	it('returns lineups, current set and show', async () => {
		service.getLineups.mockResolvedValue([sampleInput]);
		service.getCurrentSet.mockResolvedValue(2);
		service.getActiveShow.mockReturnValue(null);
		const res = await lineupListHandlers(orgMatchResolver).GET(event({ matchId: '7' }, undefined, 'GET'));
		expect(await res.json()).toEqual({ currentSet: 2, lineups: [sampleInput], show: null });
	});
});

describe('lineupItemHandlers PUT', () => {
	const handlers = lineupItemHandlers(guestMatchResolver);
	const input = { hasPositions: true, starters: sampleInput.starters, liberos: sampleInput.liberos };

	it('saves for a guest on an upcoming match without a score row', async () => {
		service.saveLineup.mockResolvedValue({ ok: true, data: { ...sampleInput } });
		const res = await handlers.PUT(event({ controlToken: 'tok-1', setNumber: '1', team: 'home' }, input));
		expect(res.status).toBe(200);
		expect(service.saveLineup).toHaveBeenCalledWith(upcoming, 1, 'home', expect.objectContaining({ hasPositions: true }));
	});

	it('returns 400 for a bad set number, team or body', async () => {
		const bad = [
			event({ controlToken: 'tok-1', setNumber: '9', team: 'home' }, input),
			event({ controlToken: 'tok-1', setNumber: '1', team: 'both' }, input),
			event({ controlToken: 'tok-1', setNumber: '1', team: 'home' }, { ...input, starters: [] }),
			event({ controlToken: 'tok-1', setNumber: '1', team: 'home' }, 'not json')
		];
		for (const e of bad) {
			const res = await handlers.PUT(e);
			expect(res.status).toBe(400);
			expect(await res.json()).toEqual({ error: 'Invalid input' });
		}
		expect(service.saveLineup).not.toHaveBeenCalled();
	});

	it('passes validation issues on as 400', async () => {
		service.saveLineup.mockResolvedValue({ ok: false, status: 400, error: 'Invalid lineup', issues: [{ code: 'incomplete', index: 1 }] });
		const res = await handlers.PUT(event({ controlToken: 'tok-1', setNumber: '1', team: 'home' }, input));
		expect(res.status).toBe(400);
		expect(await res.json()).toEqual({ error: 'Invalid lineup', issues: [{ code: 'incomplete', index: 1 }] });
	});

	it('returns 404 and 410 from the guest resolver before reading the body', async () => {
		getGuestMatch.mockResolvedValueOnce(null).mockResolvedValueOnce('expired');
		expect((await handlers.PUT(event({ controlToken: 'x', setNumber: '1', team: 'home' }, input))).status).toBe(404);
		expect((await handlers.PUT(event({ controlToken: 'x', setNumber: '1', team: 'home' }, input))).status).toBe(410);
	});

	it('returns 404 for a match of another org', async () => {
		getOrgMatch.mockResolvedValue(null);
		const res = await lineupItemHandlers(orgMatchResolver).PUT(event({ matchId: '7', setNumber: '1', team: 'home' }, input));
		expect(res.status).toBe(404);
	});
});

describe('lineupItemHandlers DELETE', () => {
	it('resets and returns the empty lineup', async () => {
		service.resetLineup.mockResolvedValue({ setNumber: 1, team: 'guest', status: 'empty' });
		const res = await lineupItemHandlers(orgMatchResolver).DELETE(event({ matchId: '7', setNumber: '1', team: 'guest' }, undefined, 'DELETE'));
		expect(await res.json()).toMatchObject({ status: 'empty' });
	});

	it('returns 400 for a bad team', async () => {
		const res = await lineupItemHandlers(orgMatchResolver).DELETE(event({ matchId: '7', setNumber: '1', team: 'x' }, undefined, 'DELETE'));
		expect(res.status).toBe(400);
	});
});

describe('lineupCarryHandlers', () => {
	const handlers = lineupCarryHandlers(orgMatchResolver);

	it('returns 400 for a body without a team', async () => {
		expect((await handlers.POST(event({ matchId: '7' }, { toSet: 2 }, 'POST'))).status).toBe(400);
	});

	it('passes the parsed body with defaults and maps service errors to their status', async () => {
		service.carryLineups.mockResolvedValue({ ok: false, status: 409, error: 'Lineup already confirmed' });
		const res = await handlers.POST(event({ matchId: '7' }, { toSet: 2, team: 'home' }, 'POST'));
		expect(res.status).toBe(409);
		expect(service.carryLineups).toHaveBeenCalledWith(upcoming, { toSet: 2, team: 'home', rotate: 0, overwrite: false });
	});
});

describe('lineupShowHandlers', () => {
	const handlers = lineupShowHandlers(guestMatchResolver);

	it('wraps the show state and reports an empty side as 409 with sides', async () => {
		service.showLineup.mockResolvedValueOnce({ ok: true, data: { setNumber: 1, sides: ['home'], until: 'u', remainingMs: 20000 } });
		const ok = await handlers.POST(event({ controlToken: 'tok-1' }, { setNumber: 1, sides: ['home'] }, 'POST'));
		expect(await ok.json()).toEqual({ show: { setNumber: 1, sides: ['home'], until: 'u', remainingMs: 20000 } });

		service.showLineup.mockResolvedValueOnce({ ok: false, status: 409, error: 'Lineup empty', sides: ['guest'] });
		const conflict = await handlers.POST(event({ controlToken: 'tok-1' }, { setNumber: 1, sides: ['guest'] }, 'POST'));
		expect(conflict.status).toBe(409);
		expect(await conflict.json()).toEqual({ error: 'Lineup empty', sides: ['guest'] });
	});

	it('returns 400 for a duration of 4 seconds', async () => {
		const res = await handlers.POST(event({ controlToken: 'tok-1' }, { setNumber: 1, sides: ['home'], durationSec: 4 }, 'POST'));
		expect(res.status).toBe(400);
	});

	it('hides on DELETE', async () => {
		const res = await handlers.DELETE(event({ controlToken: 'tok-1' }, undefined, 'DELETE'));
		expect(await res.json()).toEqual({ show: null });
		expect(service.hideLineup).toHaveBeenCalledWith(upcoming);
	});
});

describe('lineupRosterHandlers', () => {
	it('returns the rosters', async () => {
		service.getRosters.mockResolvedValue({ home: { source: 'none' }, guest: { source: 'none' } });
		const res = await lineupRosterHandlers(guestMatchResolver).GET(event({ controlToken: 'tok-1' }, undefined, 'GET'));
		expect(await res.json()).toEqual({ home: { source: 'none' }, guest: { source: 'none' } });
	});
});
