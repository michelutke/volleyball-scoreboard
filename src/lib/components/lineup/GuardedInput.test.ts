import { describe, it, expect, vi } from 'vitest';
import { render } from 'svelte/server';
import ThrowingVariant from './ThrowingVariant.fixture.svelte';
import { SAMPLE_LINEUPS_SET1, SAMPLE_ROSTERS } from '$lib/lineup-sample.js';

vi.mock('$app/environment', () => ({ dev: true }));
vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/c/x?lineupInput=broken') } }));
vi.mock('./input/index.js', () => ({
	LINEUP_INPUT_VARIANTS: [{ id: 'broken', name: 'Broken', hasPositions: false, component: ThrowingVariant }]
}));

const { default: GuardedInput } = await import('./GuardedInput.svelte');

describe('GuardedInput', () => {
	it('does not mount a throwing variant on the server, so the page still renders', () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		const props = {
			setNumber: 1,
			team: 'home' as const,
			teamName: 'VBC Thun',
			lineup: SAMPLE_LINEUPS_SET1[0],
			previous: null,
			roster: SAMPLE_ROSTERS.home,
			saving: false,
			onSave: async () => ({ ok: false as const, status: 0, error: 'x' })
		};

		const { body } = render(GuardedInput, { props });

		expect(body).not.toContain('never shown');
		expect(error).not.toHaveBeenCalled();
		error.mockRestore();
	});
});
