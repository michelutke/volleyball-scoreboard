import { browser } from '$app/environment';
import { hideDelayMs } from '$lib/lineup.js';
import type { LineupShowPayload, SSEEvent } from '$lib/types.js';

/** Holds the lineup shown in the overlay and hides it by itself after its remaining time. */
export class LineupOverlayController {
	current = $state<LineupShowPayload | null>(null);
	private timer: ReturnType<typeof setTimeout> | null = null;

	constructor(initial: LineupShowPayload | null) {
		this.current = initial;
		if (browser) this.schedule();
	}

	/** Applies a stream event. Only 'lineupShow' matters. */
	apply(event: SSEEvent): void {
		if (event.type === 'lineupShow') this.set(event.data);
	}

	/** Shows the payload (or hides on null) and restarts the hide timer from now. */
	set(payload: LineupShowPayload | null): void {
		this.current = payload;
		this.schedule();
	}

	dispose(): void {
		this.clearTimer();
	}

	private schedule(): void {
		this.clearTimer();
		const delay = hideDelayMs(this.current);
		if (delay === null) {
			this.current = null;
			return;
		}
		this.timer = setTimeout(() => {
			this.timer = null;
			this.current = null;
		}, delay);
	}

	private clearTimer(): void {
		if (this.timer) clearTimeout(this.timer);
		this.timer = null;
	}
}
