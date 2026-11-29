import { describe, it, expect } from 'vitest';
import { frameFor, resolveBug } from './overlay-geometry.js';

const params = (query = '') => new URLSearchParams(query);

describe('frameFor', () => {
	it('uses 1920x1080 for a landscape viewport and scales to fit', () => {
		expect(frameFor(1920, 1080)).toEqual({ width: 1920, height: 1080, orientation: 'landscape', scale: 1 });
		expect(frameFor(960, 540).scale).toBe(0.5);
	});

	it('uses 1080x1920 for a portrait viewport', () => {
		expect(frameFor(540, 960)).toEqual({ width: 1080, height: 1920, orientation: 'portrait', scale: 0.5 });
	});

	it('treats a square viewport as landscape', () => {
		expect(frameFor(1000, 1000).orientation).toBe('landscape');
	});
});

describe('resolveBug', () => {
	const viewport = { width: 1920, height: 1080 };

	it('converts the measured rectangle to frame units', () => {
		const result = resolveBug({ x: 48, y: 27, width: 218, height: 64 }, { width: 960, height: 540 }, params());
		expect(result).toEqual({ x: 96, y: 54, width: 436, height: 128 });
	});

	it('uses the nominal bug from the url before the match starts', () => {
		expect(resolveBug(null, viewport, params('x=96&y=54&scale=2'))).toEqual({ x: 96, y: 54, width: 872, height: 256 });
	});

	it('falls back to 30 px offsets and scale 1', () => {
		expect(resolveBug(null, viewport, params())).toEqual({ x: 30, y: 30, width: 436, height: 128 });
	});

	it('uses the nominal bug when the measured width is above 60 percent of the viewport', () => {
		const result = resolveBug({ x: 0, y: 0, width: 1500, height: 900 }, viewport, params('x=10&y=20'));
		expect(result).toEqual({ x: 10, y: 20, width: 436, height: 128 });
	});

	it('places the nominal bug in the safe area with safe=1', () => {
		const landscape = resolveBug(null, viewport, params('safe=1'));
		expect(landscape.x).toBeCloseTo(96);
		expect(landscape.y).toBeCloseTo(54);
		const portrait = resolveBug(null, { width: 1080, height: 1920 }, params('safe=1'));
		expect(portrait.x).toBeCloseTo(64, 0);
		expect(portrait.y).toBeCloseTo(240);
	});

	it('uses the nominal bug for a custom code overlay even when the iframe is narrow', () => {
		const result = resolveBug({ x: 5, y: 5, width: 300, height: 100 }, viewport, params('x=96&y=54'), true);
		expect(result).toEqual({ x: 96, y: 54, width: 436, height: 128 });
	});

	it('uses the nominal bug while the scoreboard has no size yet', () => {
		expect(resolveBug({ x: 0, y: 0, width: 0, height: 0 }, viewport, params('x=96&y=54'))).toEqual({ x: 96, y: 54, width: 436, height: 128 });
	});

	it('measures a scaled scoreboard in a portrait viewport', () => {
		const result = resolveBug({ x: 32, y: 120, width: 436 / 2, height: 64 }, { width: 540, height: 960 }, params('scale=0.5'));
		expect(result).toEqual({ x: 64, y: 240, width: 436, height: 128 });
	});
});
