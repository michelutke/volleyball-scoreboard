import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const markup = readFileSync(fileURLToPath(new URL('./+page.svelte', import.meta.url)), 'utf8').split('<style>')[0];

describe('control page', () => {
	it('shows the lineup card with the signed in api, also before the match has started', () => {
		expect(markup).toContain('createHttpLineupApi(`/api/matches/${matchId}/lineup`)');
		expect(markup.match(/<LineupCard /g)).toHaveLength(2);
		expect(markup).toContain('{#if data.preMatch}');
	});

	it('starts the scoring from the pre-match screen', () => {
		expect(markup).toContain('`/api/matches/${matchId}/activate`');
		expect(markup).toContain('Scoring starten');
	});

	it('shows an error when the activation fails', () => {
		expect(markup).toContain("startError = 'Scoring konnte nicht gestartet werden");
		expect(markup).toContain('{#if startError}');
	});
});
