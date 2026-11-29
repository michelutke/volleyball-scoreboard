import { describe, it, expect } from 'vitest';
import { SAMPLE_LINEUPS_SET1 } from '$lib/lineup-sample.js';
import { emptyLineup } from '$lib/lineup.js';
import { issueText, parseNumber, toDraft, toInput, toggleCaptain } from './draft.js';

describe('toDraft and toInput', () => {
	it('round trips the sample lineup', () => {
		const lineup = SAMPLE_LINEUPS_SET1[0];
		const input = toInput(toDraft(lineup), true);
		expect(input.starters).toEqual(lineup.starters);
		expect(input.liberos[0]).toEqual(lineup.liberos[0]);
		expect(input.liberos[1]).toEqual({ number: null, name: null });
	});

	it('gives six empty starters and two empty liberos for an empty lineup', () => {
		const draft = toDraft(emptyLineup(1, 'home'));
		expect(draft.starters).toHaveLength(6);
		expect(draft.liberos).toHaveLength(2);
		expect(draft.starters.every((s) => s.number === '' && s.name === '' && !s.captain)).toBe(true);
	});
});

describe('parseNumber', () => {
	it('accepts one and two digits and ignores anything else', () => {
		expect(parseNumber('9')).toBe(9);
		expect(parseNumber(' 21 ')).toBe(21);
		expect(parseNumber('')).toBeNull();
		expect(parseNumber('123')).toBeNull();
		expect(parseNumber('x')).toBeNull();
	});
});

describe('toggleCaptain', () => {
	it('moves the captain mark and clears it on a second tap', () => {
		const draft = toDraft(SAMPLE_LINEUPS_SET1[0]);
		const moved = toggleCaptain(draft, 0);
		expect(moved.starters.map((s) => s.captain)).toEqual([true, false, false, false, false, false]);
		expect(toggleCaptain(moved, 0).starters.some((s) => s.captain)).toBe(false);
	});
});

describe('issueText', () => {
	it('names the missing position and the duplicate number', () => {
		expect(issueText({ code: 'incomplete', index: 3 })).toBe('Position IV fehlt');
		expect(issueText({ code: 'duplicate_number', number: 9 })).toBe('Nummer 9 doppelt');
		expect(issueText({ code: 'too_many_captains' })).toBe('Nur ein Captain erlaubt');
	});
});
