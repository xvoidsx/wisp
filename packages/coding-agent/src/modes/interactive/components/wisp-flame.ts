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

export type WispFlameMode = "idle" | "kindling" | "dancing" | "tool";

let mode: WispFlameMode = "kindling";
let flareUntil = 0;
let flareIsError = false;
let sparkUntil = 0;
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

/** A brief accent spark when the user sends a prompt: the flame catches. */
export function sparkWispFlame(): void {
	if (reducedMotion()) return;
	sparkUntil = performance.now() + 350;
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

/**
 * Waiting verbs, by what the session is doing. They rotate every few seconds
 * beside the flame so a long prefill feels tended, not stuck.
 */
export const WISP_WAITING_PHRASES: Record<Exclude<WispFlameMode, "idle">, readonly string[]> = {
	kindling: [
		"kindling",
		"warming the wired",
		"gathering sparks",
		"listening",
		"stoking the flame",
		"dreaming in neon",
		"tending the fire",
	],
	dancing: ["kindling", "spinning thread", "weaving words", "letting it flow"],
	tool: ["kindling", "reaching out", "hands in the wired", "working the tools"],
};

const PHRASE_TICKS = 50; // ~4 s at the 80 ms loader tick

/** The waiting verb for loader tick `tick`, rotating within the current mode's phrases. */
export function wispWaitingPhrase(tick: number): string {
	const phrases = WISP_WAITING_PHRASES[mode === "idle" ? "kindling" : mode];
	return phrases[Math.floor(tick / PHRASE_TICKS) % phrases.length] as string;
}

/**
 * The waiting verb with a glimmer: a soft highlight sweeps left to right
 * through the letters, accent at the crest, cyan at its shoulders, muted
 * elsewhere. Reduced motion gets plain muted text.
 */
export function wispGlimmerPhrase(tick: number): string {
	const phrase = wispWaitingPhrase(tick);
	if (reducedMotion()) return theme.fg("muted", phrase);
	const crest = (Math.floor(tick / 2) % (phrase.length + 6)) - 3;
	let result = "";
	for (let i = 0; i < phrase.length; i++) {
		const char = phrase[i] as string;
		if (char === " ") {
			result += char;
		} else if (i === crest) {
			result += theme.bold(theme.fg("accent", char));
		} else if (Math.abs(i - crest) === 1) {
			result += theme.fg("mdLink", char);
		} else {
			result += theme.fg("muted", char);
		}
	}
	return result;
}

/** Flame tip tint by time of day: violet at night, amber at dawn, pink by day, cyan at dusk. */
export function wispFlameTintForHour(hour: number): ThemeColor {
	if (hour >= 22 || hour < 5) return "thinkingHigh";
	if (hour < 8) return "warning";
	if (hour < 18) return "accent";
	return "mdLink";
}

/** Eclipse mini-art for the header: a ring with a lit core, dimensional-recursion style. */
export function wispEclipse(): string {
	return `${theme.fg("dim", "(")}${theme.fg("accent", "·")}${theme.fg("dim", ")")}`;
}

/** Rare startup whisper, about one day in seven: present day, present time. */
export function wispStartupWhisper(date: Date = new Date()): string | undefined {
	const start = new Date(date.getFullYear(), 0, 0);
	const dayOfYear = Math.floor((date.getTime() - start.getTime()) / 86_400_000);
	return dayOfYear % 7 === 3 ? "present day, present time" : undefined;
}

export function wispFlameLines(now: number = performance.now()): [string, string, string, string] {
	if (shimmerActive(now)) {
		const elapsed = now - shimmerStartedAt;
		// Fade in from dim for the first third, then cycle colors as it settles.
		const dim = elapsed < SHIMMER_MS / 3;
		const phase = Math.floor(elapsed / 160);
		const lines = FLAME_GLYPHS.map(([glyphs]) => shimmerText(glyphs, phase, dim));
		// An ember drifts up beside the tip while the flame shimmers in.
		if (!dim) {
			const emberCol = 4 + (Math.floor(elapsed / 320) % 2);
			const tip = "   )  ".split("");
			tip[emberCol] = ".";
			lines[0] = shimmerText(tip.join(""), phase, false);
		}
		return lines as [string, string, string, string];
	}
	if (flareActive(now)) {
		const token: ThemeColor = flareIsError ? "error" : "success";
		return FLAME_GLYPHS.map(([glyphs]) => theme.bold(theme.fg(token, glyphs))) as [string, string, string, string];
	}
	const tint = wispFlameTintForHour(new Date().getHours());
	return FLAME_GLYPHS.map(([glyphs, token]) => theme.fg(token === "accent" ? tint : token, glyphs)) as [
		string,
		string,
		string,
		string,
	];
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
	if (now < sparkUntil) {
		return { text: "(*)", token: "accent", bold: true };
	}
	if (flareActive(now)) {
		return { text: "(*)", token: flareIsError ? "error" : "success", bold: true };
	}
	if (reducedMotion() || mode === "idle") {
		return { text: WISP_FLAME_FRAMES[0], token: "accent", bold: false };
	}
	if (mode === "dancing") {
		// The flame leans into the streaming text and settles back.
		const lean = [")  ", " ) ", "  )", " ) "] as const;
		const frame = lean[tick % lean.length] as string;
		const token = SHIMMER_TOKENS[Math.floor(tick / 2) % SHIMMER_TOKENS.length] as ThemeColor;
		return { text: frame, token, bold: false };
	}
	if (mode === "tool") {
		const frame = WISP_FLAME_FRAMES[Math.floor(tick / 2) % WISP_FLAME_FRAMES.length] as string;
		return { text: frame, token: "mdLink", bold: false };
	}
	const frame = WISP_FLAME_FRAMES[Math.floor(tick / 3) % WISP_FLAME_FRAMES.length] as string;
	return { text: frame, token: "accent", bold: false };
}
