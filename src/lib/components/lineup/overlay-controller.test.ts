import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SAMPLE_SHOW_PAYLOAD } from '$lib/lineup-sample.js';

vi.mock('$app/environment', () => ({ browser: true }));

const { LineupOverlayController } = await import('./overlay-controller.svelte.js');

const payload = (remainingMs: number) => ({ ...SAMPLE_SHOW_PAYLOAD, remainingMs });

describe('LineupOverlayController', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('shows an initial payload and hides it after its remaining time', () => {
		const controller = new LineupOverlayController(payload(20_000));
		expect(controller.current).not.toBeNull();
		vi.advanceTimersByTime(19_999);
		expect(controller.current).not.toBeNull();
		vi.advanceTimersByTime(1);
		expect(controller.current).toBeNull();
	});

	it('shows a lineupShow event and hides on null', () => {
		const controller = new LineupOverlayController(null);
		controller.apply({ type: 'lineupShow', data: payload(20_000) });
		expect(controller.current?.setNumber).toBe(1);
		controller.apply({ type: 'lineupShow', data: null });
		expect(controller.current).toBeNull();
	});

	it('restarts the timer when a newer payload arrives', () => {
		const controller = new LineupOverlayController(payload(10_000));
		vi.advanceTimersByTime(8_000);
		controller.apply({ type: 'lineupShow', data: payload(10_000) });
		vi.advanceTimersByTime(8_000);
		expect(controller.current).not.toBeNull();
		vi.advanceTimersByTime(2_000);
		expect(controller.current).toBeNull();
	});

	it('ignores other events', () => {
		const controller = new LineupOverlayController(payload(10_000));
		controller.apply({ type: 'design' });
		expect(controller.current).not.toBeNull();
	});

	it('does not show a payload without remaining time', () => {
		const controller = new LineupOverlayController(null);
		controller.set(payload(0));
		expect(controller.current).toBeNull();
	});

	it('re-syncs from page data: a cleared permalink hides the shown lineup and stops its timer', () => {
		const controller = new LineupOverlayController(payload(60_000));
		controller.set(null);
		expect(controller.current).toBeNull();
		expect(vi.getTimerCount()).toBe(0);
	});

	it('re-syncs from page data: a reloaded payload replaces the shown one and restarts the timer', () => {
		const controller = new LineupOverlayController(payload(10_000));
		vi.advanceTimersByTime(9_000);
		controller.set(payload(10_000));
		vi.advanceTimersByTime(9_000);
		expect(controller.current).not.toBeNull();
		vi.advanceTimersByTime(1_000);
		expect(controller.current).toBeNull();
	});

	it('stops the timer on dispose', () => {
		const controller = new LineupOverlayController(payload(5_000));
		controller.dispose();
		expect(vi.getTimerCount()).toBe(0);
	});
});
