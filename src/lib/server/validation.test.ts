import { describe, it, expect } from 'vitest';
import {
	lineupCarrySchema,
	lineupInputSchema,
	lineupParamsSchema,
	lineupShowSchema,
	matchIdSettingsSchema,
	scoreboardOptionsSchema
} from './validation';
import { SAMPLE_LINEUPS_SET1 } from '../lineup-sample';

describe('scoreboardOptionsSchema', () => {
	it('accepts valid hex colours and other option types', () => {
		const result = scoreboardOptionsSchema.safeParse({
			theme: 'dark',
			showLogos: true,
			accentWarm: '#ff3d2e',
			accentCool: '#1d4ed8'
		});
		expect(result.success).toBe(true);
	});

	it('rejects style injection in colour options', () => {
		expect(scoreboardOptionsSchema.safeParse({ accentWarm: 'red; background:url(//evil)' }).success).toBe(false);
		expect(scoreboardOptionsSchema.safeParse({ accentCool: 'url(x)' }).success).toBe(false);
	});

	it('rejects non-string colour values', () => {
		expect(scoreboardOptionsSchema.safeParse({ accentWarm: 5 }).success).toBe(false);
		expect(scoreboardOptionsSchema.safeParse({ accentWarm: true }).success).toBe(false);
	});

	it('is applied to match settings', () => {
		expect(matchIdSettingsSchema.safeParse({ scoreboardOptions: { accentWarm: 'javascript:1' } }).success).toBe(false);
		expect(matchIdSettingsSchema.safeParse({ scoreboardOptions: { accentWarm: '#abc' } }).success).toBe(true);
		expect(matchIdSettingsSchema.safeParse({ scoreboardOptions: null }).success).toBe(true);
	});
});

describe('lineupInputSchema', () => {
	const valid = () => structuredClone(SAMPLE_LINEUPS_SET1[0]);

	it('accepts the sample lineup', () => {
		expect(lineupInputSchema.safeParse(valid()).success).toBe(true);
	});

	it('rejects a starter list that is not six long', () => {
		const lineup = valid();
		lineup.starters.pop();
		expect(lineupInputSchema.safeParse(lineup).success).toBe(false);
	});

	it('rejects a number above 99', () => {
		const lineup = valid();
		lineup.starters[0].number = 100;
		expect(lineupInputSchema.safeParse(lineup).success).toBe(false);
	});

	it('rejects three liberos', () => {
		const lineup = valid();
		lineup.liberos = [{ number: 12, name: null }, { number: 13, name: null }, { number: 14, name: null }];
		expect(lineupInputSchema.safeParse(lineup).success).toBe(false);
	});

	it('turns a blank name into null', () => {
		const lineup = valid();
		lineup.starters[0].name = '   ';
		const parsed = lineupInputSchema.parse(lineup);
		expect(parsed.starters[0].name).toBeNull();
	});
});

describe('lineupParamsSchema', () => {
	it('coerces the set number and checks the team', () => {
		expect(lineupParamsSchema.parse({ setNumber: '3', team: 'guest' })).toEqual({ setNumber: 3, team: 'guest' });
		expect(lineupParamsSchema.safeParse({ setNumber: '6', team: 'home' }).success).toBe(false);
		expect(lineupParamsSchema.safeParse({ setNumber: '1', team: 'both' }).success).toBe(false);
	});
});

describe('lineupCarrySchema', () => {
	it('applies the defaults', () => {
		expect(lineupCarrySchema.parse({ toSet: 2, team: 'both' })).toEqual({ toSet: 2, team: 'both', rotate: 0, overwrite: false });
	});

	it('rejects carrying into set 1 and a rotation above 5', () => {
		expect(lineupCarrySchema.safeParse({ toSet: 1, team: 'home' }).success).toBe(false);
		expect(lineupCarrySchema.safeParse({ toSet: 2, team: 'home', rotate: 6 }).success).toBe(false);
	});
});

describe('lineupShowSchema', () => {
	it('defaults the duration to 20 seconds', () => {
		expect(lineupShowSchema.parse({ setNumber: 1, sides: ['home', 'guest'] }).durationSec).toBe(20);
	});

	it('rejects duplicate sides', () => {
		expect(lineupShowSchema.safeParse({ setNumber: 1, sides: ['home', 'home'] }).success).toBe(false);
	});

	it('rejects durations of 4 and 121 seconds and accepts the limits', () => {
		expect(lineupShowSchema.safeParse({ setNumber: 1, sides: ['home'], durationSec: 4 }).success).toBe(false);
		expect(lineupShowSchema.safeParse({ setNumber: 1, sides: ['home'], durationSec: 121 }).success).toBe(false);
		expect(lineupShowSchema.safeParse({ setNumber: 1, sides: ['home'], durationSec: 5 }).success).toBe(true);
		expect(lineupShowSchema.safeParse({ setNumber: 1, sides: ['home'], durationSec: 120 }).success).toBe(true);
	});
});
