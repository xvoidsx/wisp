import { describe, expect, it } from "vitest";
import {
	flareWispFlame,
	setWispFlameMode,
	startWispShimmer,
	wispFlameFrameForTick,
	wispFlameLines,
	wispWordmark,
} from "../src/modes/interactive/components/wisp-flame.ts";
import { initTheme } from "../src/modes/interactive/theme/theme.ts";
import { stripAnsi } from "../src/utils/ansi.ts";

describe("wisp flame animations", () => {
	it("kindles slowly in the accent color while waiting", () => {
		initTheme("dark");
		setWispFlameMode("kindling");
		expect(wispFlameFrameForTick(0)).toEqual({ text: ")  ", token: "accent", bold: false });
		expect(wispFlameFrameForTick(2).text).toBe(")  ");
		expect(wispFlameFrameForTick(3).text).toBe("( )");
	});

	it("dances faster and cycles colors while text streams", () => {
		setWispFlameMode("dancing");
		expect(wispFlameFrameForTick(0).text).toBe(")  ");
		expect(wispFlameFrameForTick(1).text).toBe("( )");
		expect(wispFlameFrameForTick(2).token).not.toBe(wispFlameFrameForTick(0).token);
		setWispFlameMode("kindling");
	});

	it("flares bold when a tool call lands, then settles", () => {
		flareWispFlame(false);
		expect(wispFlameFrameForTick(0)).toEqual({ text: "(*)", token: "success", bold: true });
		flareWispFlame(true);
		expect(wispFlameFrameForTick(0).token).toBe("error");
		// After the flare window the kindling frame returns.
		expect(wispFlameFrameForTick(0, performance.now() + 5000).text).toBe(")  ");
	});

	it("shimmers the header flame and wordmark, keeping the glyphs intact", () => {
		initTheme("dark");
		let frames = 0;
		startWispShimmer(() => frames++);
		expect(frames).toBeGreaterThan(0);
		const lines = wispFlameLines();
		expect(lines.map((line) => stripAnsi(line))).toEqual(["   )  ", "  ( ) ", " (   )", "  \\_/ "]);
		expect(stripAnsi(wispWordmark())).toBe("wisp");
		// Long after the shimmer, the settled flame renders.
		const settled = wispFlameLines(performance.now() + 60_000);
		expect(settled.map((line) => stripAnsi(line))).toEqual(["   )  ", "  ( ) ", " (   )", "  \\_/ "]);
	});
});
