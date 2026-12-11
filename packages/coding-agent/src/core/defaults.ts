import type { ThinkingLevel } from "@earendil-works/pi-agent-core";

// wisp: thinking off by default (LFM3-shaped; small local models pay prefill for every token).
export const DEFAULT_THINKING_LEVEL: ThinkingLevel = "off";
export const THINKING_LEVEL_OPTIONS: readonly ThinkingLevel[] = [
	"off",
	"minimal",
	"low",
	"medium",
	"high",
	"xhigh",
	"max",
];
