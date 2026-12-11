import { theme } from "../theme/theme.ts";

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
 */
export function wispFlameLines(): [string, string, string, string] {
	return [
		theme.fg("accent", "   )  "),
		theme.fg("accent", "  ( ) "),
		theme.fg("mdLink", " (   )"),
		theme.fg("success", "  \\_/ "),
	];
}

/** Text wordmark shown beside the flame in the startup header. */
export function wispWordmark(): string {
	return theme.bold(theme.fg("accent", "wisp"));
}

/**
 * Flicker frames for the working indicator: the flame tip, then the flame
 * opening and closing around its core. Padded to one width so the waiting
 * verb beside it ("kindling") does not shift as it flickers.
 */
export const WISP_FLAME_FRAMES = [")  ", "( )", "(·)", "( )"] as const;
