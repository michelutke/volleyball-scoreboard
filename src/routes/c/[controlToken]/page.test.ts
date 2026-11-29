import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const markup = readFileSync(fileURLToPath(new URL('./+page.svelte', import.meta.url)), 'utf8').split('<style>')[0];

describe('guest control page', () => {
	it('lets the guest scorer switch service per team', () => {
		expect(markup).toMatch(/onclick=\{[^}]*switchService\(\)/);
	});

	it('shows the lineup card with the guest api, also before the match has started', () => {
		expect(markup).toContain('createHttpLineupApi(`/api/c/${controlToken}/lineup`)');
		expect(markup.match(/<LineupCard /g)).toHaveLength(2);
		expect(markup).toContain('{#if data.preMatch}');
		expect(markup).toContain('Das Spiel hat noch nicht begonnen.');
	});

	it('offers no score buttons in the pre-match branch', () => {
		const preMatch = markup.slice(markup.indexOf('{#if data.preMatch}'), markup.indexOf('<div class="start-screen">'));
		expect(preMatch).toContain('<LineupCard ');
		expect(preMatch).not.toMatch(/addPoint|removePoint|callTimeout|switchService|btn-point|\+ Punkt|Timeout|Aufschlag/);
	});
});

