import { describe, expect, it } from "vitest";
import {
	flareWispFlame,
	setWispFlameMode,
	sparkWispFlame,
	startWispShimmer,
	wispFlameFrameForTick,
	wispFlameLines,
	wispFlameTintForHour,
	wispGlimmerPhrase,
	wispStartupWhisper,
	wispWaitingPhrase,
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

	it("dances faster, leans into the text, and cycles colors while streaming", () => {
		setWispFlameMode("dancing");
		expect(wispFlameFrameForTick(0).text).toBe(")  ");
		expect(wispFlameFrameForTick(1).text).toBe(" ) ");
		expect(wispFlameFrameForTick(2).text).toBe("  )");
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

	it("rotates waiting verbs by context and glimmers them", () => {
		initTheme("dark");
		setWispFlameMode("kindling");
		expect(wispWaitingPhrase(0)).toBe("kindling");
		expect(wispWaitingPhrase(50)).toBe("warming the wired");
		expect(wispWaitingPhrase(100)).toBe("gathering sparks");
		expect(stripAnsi(wispGlimmerPhrase(0))).toBe("kindling");
		setWispFlameMode("tool");
		expect(wispWaitingPhrase(50)).toBe("reaching out");
		expect(wispFlameFrameForTick(0, performance.now() + 5000).token).toBe("mdLink");
		setWispFlameMode("dancing");
		expect(wispWaitingPhrase(50)).toBe("spinning thread");
		setWispFlameMode("kindling");
	});

	it("sparks accent when a prompt is sent, then settles", () => {
		sparkWispFlame();
		expect(wispFlameFrameForTick(0)).toEqual({ text: "(*)", token: "accent", bold: true });
		expect(wispFlameFrameForTick(0, performance.now() + 5000).text).toBe(")  ");
	});

	it("tints the flame by time of day and whispers rarely", () => {
		expect(wispFlameTintForHour(2)).toBe("thinkingHigh");
		expect(wispFlameTintForHour(6)).toBe("warning");
		expect(wispFlameTintForHour(12)).toBe("accent");
		expect(wispFlameTintForHour(20)).toBe("mdLink");
		const whispers = Array.from({ length: 28 }, (_, i) => wispStartupWhisper(new Date(2026, 0, i + 1))).filter(
			Boolean,
		);
		expect(whispers.length).toBeGreaterThan(0);
		expect(whispers.length).toBeLessThan(28);
		expect(whispers[0]).toBe("present day, present time");
	});
});
