import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (url: URL) => readFileSync(fileURLToPath(url), 'utf8');
const permalinkPage = read(new URL('./+page.svelte', import.meta.url));
const matchPage = read(new URL('../../matches/[matchId]/overlay/+page.svelte', import.meta.url));

describe('overlay pages lineup sync', () => {
	it('re-syncs the controller from page data without tracking the controller state', () => {
		for (const markup of [permalinkPage, matchPage]) {
			expect(markup).toContain('const lineupShow = data.lineupShow ?? null;');
			expect(markup).toContain('untrack(() => lineupOverlay.set(lineupShow));');
		}
	});

	it('renders the lineup host on the permalink overlay only while a match is set', () => {
		expect(permalinkPage).toMatch(/\{#if data\.matchId\}[\s\S]*?<LineupOverlayHost[\s\S]*?\/>[\s\S]*?<\/svelte:boundary>\s*\{\/if\}/);
	});

	it('keeps the lineup host inside an error boundary on both overlay pages', () => {
		for (const markup of [permalinkPage, matchPage]) {
			expect(markup).toMatch(/<svelte:boundary onerror=\{[^\n]*\}>\s*<LineupOverlayHost[\s\S]*?\/>\s*\{#snippet failed\(\)\}\{\/snippet\}\s*<\/svelte:boundary>/);
		}
	});
});
