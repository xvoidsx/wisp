import { type Component, Loader, type TUI, truncateToWidth } from "@earendil-works/pi-tui";
import type { WorkingIndicatorOptions } from "../../../core/extensions/index.ts";
import { theme } from "../theme/theme.ts";
import { CountdownTimer } from "./countdown-timer.ts";
import { keyText } from "./keybinding-hints.ts";
import { wispFlameFrameForTick, wispGlimmerPhrase } from "./wisp-flame.ts";

export type StatusIndicatorKind = "working" | "retry" | "compaction" | "branchSummary";

export class StatusIndicator extends Loader {
	readonly kind: StatusIndicatorKind;

	constructor(
		kind: StatusIndicatorKind,
		ui: TUI,
		spinnerColorFn: (str: string) => string,
		messageColorFn: (str: string) => string,
		message: string,
		indicator?: WorkingIndicatorOptions,
	) {
		super(ui, spinnerColorFn, messageColorFn, message, indicator);
		this.kind = kind;
	}

	renderInBorder(width: number): string {
		const line = super.render(width + 2)[1] ?? "";
		return truncateToWidth(line.startsWith(" ") ? line.slice(1).trimEnd() : line.trimEnd(), width, "");
	}

	renderSpinnerInBorder(width: number): string {
		return truncateToWidth(this.getRenderedIndicator(), width, "");
	}

	dispose(): void {
		this.stop();
	}
}

export class WorkingStatusIndicator extends StatusIndicator {
	private readonly customColorFn: ((text: string) => string) | undefined;
	private readonly useFlame: boolean;
	private flameTicks = 0;
	// True while the message is wisp's own default verb, which rotates and glimmers.
	// An extension-set message replaces it verbatim.
	private readonly verbState = { isDefaultVerb: false };

	constructor(ui: TUI, message: string, indicator?: WorkingIndicatorOptions, colorFn?: (text: string) => string) {
		const spinnerColorFn = colorFn ?? ((text: string) => theme.fg("accent", text));
		const verbState = { isDefaultVerb: indicator === undefined && message === "kindling" };
		super(
			"working",
			ui,
			spinnerColorFn,
			(text) => (verbState.isDefaultVerb ? "" : (colorFn ?? ((t: string) => theme.fg("muted", t)))(text)),
			message,
			indicator,
		);
		this.verbState = verbState;
		this.customColorFn = colorFn;
		// An extension-provided indicator wins; otherwise the wisp flame lives beside the message:
		// kindling flicker while waiting, dancing while text streams, a flare when a tool lands.
		this.useFlame = indicator === undefined;
		// The Loader constructor rendered once before these fields existed; render again with the flame.
		if (this.useFlame) this.invalidate();
	}

	override setMessage(message: string): void {
		this.verbState.isDefaultVerb = this.useFlame && message === "kindling";
		super.setMessage(message);
	}

	protected override getRenderedIndicator(): string {
		if (!this.useFlame) return super.getRenderedIndicator();
		const tick = this.flameTicks++;
		const frame = wispFlameFrameForTick(tick);
		// An embedded indicator follows the editor border color; standalone, the flame colors itself.
		const colored = this.customColorFn ? this.customColorFn(frame.text) : theme.fg(frame.token, frame.text);
		const flame = frame.bold && !this.customColorFn ? theme.bold(colored) : colored;
		// The default verb rides in the indicator so it can rotate and glimmer per tick;
		// the message slot renders empty in that case (see constructor).
		return this.verbState.isDefaultVerb ? `${flame} ${wispGlimmerPhrase(tick)}` : flame;
	}
}

export class RetryStatusIndicator extends StatusIndicator {
	private countdown: CountdownTimer | undefined;

	constructor(ui: TUI, attempt: number, maxAttempts: number, delayMs: number) {
		const retryMessage = (seconds: number) =>
			`Retrying (${attempt}/${maxAttempts}) in ${seconds}s... (${keyText("app.interrupt")} to cancel)`;
		super(
			"retry",
			ui,
			(spinner) => theme.fg("warning", spinner),
			(text) => theme.fg("muted", text),
			retryMessage(Math.ceil(delayMs / 1000)),
		);
		this.countdown = new CountdownTimer(
			delayMs,
			ui,
			(seconds) => {
				this.setMessage(retryMessage(seconds));
			},
			() => {
				this.countdown = undefined;
			},
		);
	}

	override dispose(): void {
		this.countdown?.dispose();
		this.countdown = undefined;
		super.dispose();
	}
}

export type CompactionStatusReason = "manual" | "threshold" | "overflow";

export class CompactionStatusIndicator extends StatusIndicator {
	constructor(ui: TUI, reason: CompactionStatusReason, colorFn?: (text: string) => string) {
		const cancelHint = `(${keyText("app.interrupt")} to cancel)`;
		const label =
			reason === "manual"
				? `Compacting context... ${cancelHint}`
				: `${reason === "overflow" ? "Context overflow detected, " : ""}Auto-compacting... ${cancelHint}`;
		super(
			"compaction",
			ui,
			colorFn ?? ((spinner) => theme.fg("accent", spinner)),
			colorFn ?? ((text) => theme.fg("muted", text)),
			label,
		);
	}
}

export class BranchSummaryStatusIndicator extends StatusIndicator {
	constructor(ui: TUI) {
		super(
			"branchSummary",
			ui,
			(spinner) => theme.fg("accent", spinner),
			(text) => theme.fg("muted", text),
			`Summarizing branch... (${keyText("app.interrupt")} to cancel)`,
		);
	}
}

export class IdleStatus implements Component {
	invalidate(): void {
		// No cached state to invalidate.
	}

	render(width: number): string[] {
		const emptyLine = " ".repeat(width);
		return [emptyLine, emptyLine];
	}
}
