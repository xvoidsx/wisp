import { type ThemeColor, theme } from "../theme/theme.ts";

/**
 * The wisp flame: 6 cells wide and 4 lines tall, plain ASCII so it renders
 * in every terminal (no half blocks, no font dependencies):
 *
 *      )
 *     ( )
 *    (   )
 *     \_/
 *
 * Colors come from theme tokens, so nightshadeNeon gives it a pink flame
 * with a cyan core over a green kindling base, and other themes recolor it
 * to match. Lines are padded to the same width for side-by-side header text.
 *
 * The flame is alive, gently: it shimmers in on every startup (and when
 * clicked), kindles with a slow flicker while the model thinks or waits,
 * dances faster in cycling colors while text streams, and flares once when
 * a tool call lands. All animation rides renders that already happen (the
 * working indicator's 80 ms loader tick, streaming updates) except the
 * startup shimmer, which runs its own short timer and then stops. No
 * strobe: color changes are slow token cycles, never brightness flashes.
 * Set WISP_REDUCED_MOTION=1 for a still flame everywhere.
 */

const FLAME_GLYPHS: readonly (readonly [string, ThemeColor])[] = [
	["   )  ", "accent"],
	["  ( ) ", "accent"],
	[" (   )", "mdLink"],
	["  \\_/ ", "success"],
];

/** Tokens the shimmer and the streaming dance cycle through, in order. */
const SHIMMER_TOKENS: readonly ThemeColor[] = ["accent", "mdLink", "success"];

const SHIMMER_MS = 1600;
const SHIMMER_FRAME_MS = 80;
const FLARE_MS = 700;

export type WispFlameMode = "idle" | "kindling" | "dancing";

let mode: WispFlameMode = "kindling";
let flareUntil = 0;
let flareIsError = false;
let shimmerStartedAt = Number.NEGATIVE_INFINITY;
let shimmerTimer: ReturnType<typeof setInterval> | undefined;

function reducedMotion(): boolean {
	return process.env.WISP_REDUCED_MOTION === "1";
}

/** Tells the flame what the session is doing: waiting/thinking, or streaming text. */
export function setWispFlameMode(next: WispFlameMode): void {
	mode = next;
}

/** A small flare when a tool call lands: green for success, red for error, then back to the mode. */
export function flareWispFlame(isError: boolean): void {
	if (reducedMotion()) return;
	flareUntil = performance.now() + FLARE_MS;
	flareIsError = isError;
}

function flareActive(now: number): boolean {
	return now < flareUntil;
}

function shimmerActive(now: number): boolean {
	return now - shimmerStartedAt < SHIMMER_MS;
}

/**
 * Plays the startup shimmer: the flame and wordmark cycle through the
 * nightshadeNeon tokens while fading in from dim, over about 1.6 seconds.
 * `onFrame` re-renders; the timer stops itself when the shimmer ends.
 */
export function startWispShimmer(onFrame: () => void): void {
	if (reducedMotion()) return;
	shimmerStartedAt = performance.now();
	if (shimmerTimer) clearInterval(shimmerTimer);
	shimmerTimer = setInterval(() => {
		onFrame();
		if (!shimmerActive(performance.now())) {
			clearInterval(shimmerTimer);
			shimmerTimer = undefined;
			onFrame();
		}
	}, SHIMMER_FRAME_MS);
	shimmerTimer.unref?.();
	onFrame();
}

/** Colors each non-space glyph of `text` with the shimmer token cycle, offset by `phase`. */
function shimmerText(text: string, phase: number, dim: boolean): string {
	let result = "";
	let index = 0;
	for (const char of text) {
		if (char === " ") {
			result += char;
		} else {
			const token = dim ? "dim" : (SHIMMER_TOKENS[(index + phase) % SHIMMER_TOKENS.length] as ThemeColor);
			result += theme.fg(token, char);
			index++;
		}
	}
	return result;
}

export function wispFlameLines(now: number = performance.now()): [string, string, string, string] {
	if (shimmerActive(now)) {
		const elapsed = now - shimmerStartedAt;
		// Fade in from dim for the first third, then cycle colors as it settles.
		const dim = elapsed < SHIMMER_MS / 3;
		const phase = Math.floor(elapsed / 160);
		return FLAME_GLYPHS.map(([glyphs]) => shimmerText(glyphs, phase, dim)) as [string, string, string, string];
	}
	if (flareActive(now)) {
		const token: ThemeColor = flareIsError ? "error" : "success";
		return FLAME_GLYPHS.map(([glyphs]) => theme.bold(theme.fg(token, glyphs))) as [string, string, string, string];
	}
	return FLAME_GLYPHS.map(([glyphs, token]) => theme.fg(token, glyphs)) as [string, string, string, string];
}

/** Text wordmark shown beside the flame in the startup header. Shimmers with the flame. */
export function wispWordmark(now: number = performance.now()): string {
	if (shimmerActive(now)) {
		const elapsed = now - shimmerStartedAt;
		return theme.bold(shimmerText("wisp", Math.floor(elapsed / 160), elapsed < SHIMMER_MS / 3));
	}
	return theme.bold(theme.fg("accent", "wisp"));
}

/**
 * Flicker frames for the working indicator: the flame tip, then the flame
 * opening and closing around its core. Padded to one width so the waiting
 * verb beside it ("kindling") does not shift as it flickers.
 */
export const WISP_FLAME_FRAMES = [")  ", "( )", "(·)", "( )"] as const;

export interface WispFlameFrame {
	text: string;
	token: ThemeColor;
	bold: boolean;
}

/**
 * The working-indicator flame for loader tick `tick` (one tick is 80 ms).
 * Kindling advances every third tick in the accent color; dancing advances
 * every tick and cycles the shimmer tokens; a tool flare overrides both.
 */
export function wispFlameFrameForTick(tick: number, now: number = performance.now()): WispFlameFrame {
	if (flareActive(now)) {
		return { text: "(*)", token: flareIsError ? "error" : "success", bold: true };
	}
	if (reducedMotion() || mode === "idle") {
		return { text: WISP_FLAME_FRAMES[0], token: "accent", bold: false };
	}
	if (mode === "dancing") {
		const frame = WISP_FLAME_FRAMES[tick % WISP_FLAME_FRAMES.length] as string;
		const token = SHIMMER_TOKENS[Math.floor(tick / 2) % SHIMMER_TOKENS.length] as ThemeColor;
		return { text: frame, token, bold: false };
	}
	const frame = WISP_FLAME_FRAMES[Math.floor(tick / 3) % WISP_FLAME_FRAMES.length] as string;
	return { text: frame, token: "accent", bold: false };
}
