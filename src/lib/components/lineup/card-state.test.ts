import { describe, it, expect } from 'vitest';
import { SAMPLE_LINEUPS_SET1 } from '$lib/lineup-sample.js';
import { createMemoryLineupApi } from '$lib/lineup-client.js';
import { SAMPLE_ROSTERS } from '$lib/lineup-sample.js';
import { lineupFor } from '$lib/lineup.js';
import { carryInto, defaultSideChoice, errorText, filledSides, keepIfUnchanged, sidesOf } from './card-state.js';

describe('filledSides and defaultSideChoice', () => {
	it('chooses both when both teams have a lineup', () => {
		expect(filledSides(SAMPLE_LINEUPS_SET1, 1)).toEqual(['home', 'guest']);
		expect(defaultSideChoice(SAMPLE_LINEUPS_SET1, 1)).toBe('both');
	});

	it('chooses the only filled team', () => {
		expect(defaultSideChoice([SAMPLE_LINEUPS_SET1[1]], 1)).toBe('guest');
	});

	it('chooses both when nothing is filled', () => {
		expect(defaultSideChoice([], 2)).toBe('both');
	});
});

describe('sidesOf', () => {
	it('expands both to home first', () => {
		expect(sidesOf('both')).toEqual(['home', 'guest']);
		expect(sidesOf('guest')).toEqual(['guest']);
	});
});

describe('errorText', () => {
	it('uses German text for known statuses', () => {
		expect(errorText({ ok: false, status: 0, error: 'x' })).toBe('Keine Verbindung');
		expect(errorText({ ok: false, status: 410, error: 'x' })).toBe('Der Link ist abgelaufen');
		expect(errorText({ ok: false, status: 500, error: 'x' })).toContain('nochmals');
	});
});

describe('keepIfUnchanged', () => {
	it('keeps the same object when an unrelated refresh changed nothing for this lineup', () => {
		const before = lineupFor(SAMPLE_LINEUPS_SET1, 1, 'home');
		const afterRefresh = lineupFor(structuredClone([...SAMPLE_LINEUPS_SET1, { ...SAMPLE_LINEUPS_SET1[1], setNumber: 3 }]), 1, 'home');
		expect(keepIfUnchanged(before, afterRefresh)).toBe(before);
		const emptyBefore = lineupFor([], 2, 'guest');
		expect(keepIfUnchanged(emptyBefore, lineupFor(SAMPLE_LINEUPS_SET1, 2, 'guest'))).toBe(emptyBefore);
	});

	it('takes the new object when the lineup was saved again', () => {
		const before = lineupFor(SAMPLE_LINEUPS_SET1, 1, 'home');
		const saved = { ...before, updatedAt: '2026-01-01T12:00:00.000Z' };
		expect(keepIfUnchanged(before, saved)).toBe(saved);
	});
});

describe('carryInto', () => {
	const seed = () => ({ lineups: SAMPLE_LINEUPS_SET1, rosters: SAMPLE_ROSTERS, currentSet: 2 });

	it('does not overwrite a lineup another device just confirmed', async () => {
		const api = createMemoryLineupApi(seed());
		const confirmed = await api.save(2, 'home', { hasPositions: true, starters: SAMPLE_LINEUPS_SET1[0].starters.toReversed(), liberos: [] });
		expect(confirmed.ok).toBe(true);

		const result = await carryInto(api, 2, 'home', 0, false);

		expect(result).toMatchObject({ ok: false, status: 409 });
		const loaded = await api.load();
		if (!loaded.ok) throw new Error('expected ok');
		const stored = lineupFor(loaded.data.lineups, 2, 'home');
		expect(stored.status).toBe('confirmed');
		expect(stored.starters[0].number).toBe(11);
	});

	it('replaces it only when overwrite is passed', async () => {
		const api = createMemoryLineupApi(seed());
		await api.save(2, 'home', { hasPositions: true, starters: SAMPLE_LINEUPS_SET1[0].starters.toReversed(), liberos: [] });
		expect(await carryInto(api, 2, 'home', 0, true)).toMatchObject({ ok: true, data: { status: 'carried' } });
	});

	it('carries onto an empty set without overwrite', async () => {
		expect(await carryInto(createMemoryLineupApi(seed()), 2, 'home', 1, false)).toMatchObject({ ok: true, data: { setNumber: 2 } });
	});
});
