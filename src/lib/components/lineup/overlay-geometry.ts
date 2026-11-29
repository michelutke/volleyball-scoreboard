export interface Rect {
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface Frame {
	width: number;
	height: number;
	orientation: 'landscape' | 'portrait';
	/** Factor from frame units to viewport pixels. */
	scale: number;
}

const LANDSCAPE_FRAME = { width: 1920, height: 1080 };
const PORTRAIT_FRAME = { width: 1080, height: 1920 };
const NOMINAL_BUG = { width: 436, height: 128 };
const DEFAULT_OFFSET_PX = 30;
const CUSTOM_CODE_WIDTH_RATIO = 0.6;
const SAFE_LANDSCAPE = { x: 0.05, y: 0.05 };
const SAFE_PORTRAIT = { x: 0.05926, y: 0.125 };

/** Reference frame of the viewport: 1920x1080 landscape or 1080x1920 portrait, scaled to fit. */
export function frameFor(viewportWidth: number, viewportHeight: number): Frame {
	const landscape = viewportWidth >= viewportHeight;
	const size = landscape ? LANDSCAPE_FRAME : PORTRAIT_FRAME;
	return {
		...size,
		orientation: landscape ? 'landscape' : 'portrait',
		scale: Math.min(viewportWidth / size.width, viewportHeight / size.height)
	};
}

function toFrameRect(rect: Rect, scale: number): Rect {
	return { x: rect.x / scale, y: rect.y / scale, width: rect.width / scale, height: rect.height / scale };
}

function numberParam(params: URLSearchParams, key: string, fallback: number): number {
	return parseFloat(params.get(key) ?? '') || fallback;
}

/** Where the Kinetic bug sits according to the overlay URL, in viewport pixels. */
function nominalBugRect(params: URLSearchParams, viewportWidth: number, viewportHeight: number, orientation: Frame['orientation']): Rect {
	const factor = numberParam(params, 'scale', 1);
	const safe = orientation === 'landscape' ? SAFE_LANDSCAPE : SAFE_PORTRAIT;
	const useSafe = params.get('safe') === '1';
	return {
		x: useSafe ? viewportWidth * safe.x : numberParam(params, 'x', DEFAULT_OFFSET_PX),
		y: useSafe ? viewportHeight * safe.y : numberParam(params, 'y', DEFAULT_OFFSET_PX),
		width: NOMINAL_BUG.width * factor,
		height: NOMINAL_BUG.height * factor
	};
}

/**
 * The score bug rectangle in frame units. The rendered scoreboard is measured whenever it is on
 * screen. The nominal Kinetic bug from the URL is only the fallback: no scoreboard yet (match not
 * started, not laid out), a custom code overlay (its iframe is not the bug), or a measured width
 * above 60 percent of the viewport.
 */
export function resolveBug(
	measured: Rect | null,
	viewport: { width: number; height: number },
	params: URLSearchParams,
	customCode = false
): Rect {
	const frame = frameFor(viewport.width, viewport.height);
	const usable =
		measured !== null &&
		!customCode &&
		measured.width > 0 &&
		measured.height > 0 &&
		measured.width <= viewport.width * CUSTOM_CODE_WIDTH_RATIO;
	const rect = usable ? measured : nominalBugRect(params, viewport.width, viewport.height, frame.orientation);
	return toFrameRect(rect, frame.scale);
}
