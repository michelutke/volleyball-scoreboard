import { describe, it, expect, vi } from 'vitest';
import { createHttpLineupApi, createMemoryLineupApi } from './lineup-client.js';
import { SAMPLE_LINEUPS_SET1, SAMPLE_ROSTERS } from './lineup-sample.js';
import type { LineupSlot } from './types.js';

function fakeFetch(status: number, body: unknown) {
	return vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
}

const input = { hasPositions: true, starters: SAMPLE_LINEUPS_SET1[0].starters, liberos: SAMPLE_LINEUPS_SET1[0].liberos };

describe('createHttpLineupApi', () => {
	it('builds url, method and body for every call', async () => {
		const fetchFn = fakeFetch(200, {});
		const api = createHttpLineupApi('/api/c/tok/lineup', fetchFn as unknown as typeof fetch);

		await api.load();
		await api.rosters();
		await api.save(2, 'guest', input);
		await api.reset(2, 'guest');
		await api.carry({ toSet: 3, team: 'both', rotate: 1 });
		await api.show({ setNumber: 1, sides: ['home'] });
		await api.hide();

		const calls = fetchFn.mock.calls as unknown as [string, RequestInit][];
		expect(calls.map(([url, init]) => `${init.method} ${url}`)).toEqual([
			'GET /api/c/tok/lineup',
			'GET /api/c/tok/lineup/rosters',
			'PUT /api/c/tok/lineup/2/guest',
			'DELETE /api/c/tok/lineup/2/guest',
			'POST /api/c/tok/lineup/carry',
			'POST /api/c/tok/lineup/show',
			'DELETE /api/c/tok/lineup/show'
		]);
		expect(JSON.parse(calls[2][1].body as string)).toEqual(input);
		expect(JSON.parse(calls[4][1].body as string)).toEqual({ toSet: 3, team: 'both', rotate: 1 });
		expect(calls[0][1].body).toBeUndefined();
	});

	it('returns the data of a 2xx answer', async () => {
		const api = createHttpLineupApi('/x', fakeFetch(200, { currentSet: 2 }) as unknown as typeof fetch);
		expect(await api.load()).toEqual({ ok: true, data: { currentSet: 2 } });
	});

	it('maps a non 2xx answer to ok false with error and issues', async () => {
		const issues = [{ code: 'incomplete', index: 0 }];
		const api = createHttpLineupApi('/x', fakeFetch(400, { error: 'Invalid lineup', issues }) as unknown as typeof fetch);
		expect(await api.save(1, 'home', input)).toEqual({ ok: false, status: 400, error: 'Invalid lineup', issues });
	});

	it('maps a network failure to status 0', async () => {
		const fetchFn = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
		const api = createHttpLineupApi('/x', fetchFn as unknown as typeof fetch);
		expect(await api.load()).toMatchObject({ ok: false, status: 0 });
	});

	it('survives an answer that is not json', async () => {
		const fetchFn = vi.fn(async () => new Response('<html>', { status: 502, statusText: 'Bad Gateway' }));
		const api = createHttpLineupApi('/x', fetchFn as unknown as typeof fetch);
		expect(await api.load()).toMatchObject({ ok: false, status: 502, error: 'Bad Gateway' });
	});
});

describe('createMemoryLineupApi', () => {
	const seed = () => ({ lineups: SAMPLE_LINEUPS_SET1, rosters: SAMPLE_ROSTERS, currentSet: 2 });

	it('loads the seed', async () => {
		const result = await createMemoryLineupApi(seed()).load();
		expect(result).toMatchObject({ ok: true, data: { currentSet: 2, show: null } });
		if (result.ok) expect(result.data.lineups).toHaveLength(2);
	});

	it('rejects an invalid lineup with issues', async () => {
		const starters: LineupSlot[] = structuredClone(input.starters);
		starters[0] = { number: null, name: null };
		const result = await createMemoryLineupApi(seed()).save(2, 'home', { ...input, starters });
		expect(result).toMatchObject({ ok: false, status: 400, issues: [{ code: 'incomplete', index: 0 }] });
	});

	it('stores a valid lineup as confirmed', async () => {
		const api = createMemoryLineupApi(seed());
		await api.save(2, 'home', input);
		const loaded = await api.load();
		if (!loaded.ok) throw new Error('expected ok');
		expect(loaded.data.lineups.find((l) => l.setNumber === 2 && l.team === 'home')?.status).toBe('confirmed');
	});

	it('carries with rotation as carried', async () => {
		const api = createMemoryLineupApi(seed());
		const result = await api.carry({ toSet: 2, team: 'home', rotate: 1 });
		if (!result.ok) throw new Error('expected ok');
		expect(result.data.lineups[0]).toMatchObject({ setNumber: 2, status: 'carried' });
		expect(result.data.lineups[0].starters.map((s) => s.number)).toEqual([3, 7, 5, 8, 11, 9]);
	});

	it('refuses to carry onto a confirmed lineup without overwrite', async () => {
		const api = createMemoryLineupApi(seed());
		await api.save(2, 'home', input);
		expect(await api.carry({ toSet: 2, team: 'home' })).toMatchObject({ ok: false, status: 409 });
		expect(await api.carry({ toSet: 2, team: 'home', overwrite: true })).toMatchObject({ ok: true });
	});

	it('refuses to show an empty lineup and shows a filled one until the time is over', async () => {
		let time = 1_000_000;
		const api = createMemoryLineupApi(seed(), () => time);
		expect(await api.show({ setNumber: 2, sides: ['home'] })).toMatchObject({ ok: false, status: 409 });

		const shown = await api.show({ setNumber: 1, sides: ['guest', 'home'], durationSec: 30 });
		expect(shown).toMatchObject({ ok: true, data: { show: { sides: ['home', 'guest'], remainingMs: 30_000 } } });

		time += 31_000;
		const loaded = await api.load();
		expect(loaded).toMatchObject({ ok: true, data: { show: null } });
	});

	it('resets a lineup and hides the show', async () => {
		const api = createMemoryLineupApi(seed());
		expect(await api.reset(1, 'home')).toMatchObject({ ok: true, data: { status: 'empty' } });
		await api.show({ setNumber: 1, sides: ['guest'] });
		expect(await api.hide()).toEqual({ ok: true, data: { show: null } });
	});
});
