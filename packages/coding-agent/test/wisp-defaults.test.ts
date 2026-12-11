import { describe, expect, test } from "vitest";
import { DEFAULT_COMPACTION_SETTINGS } from "../src/core/compaction/compaction.ts";
import { DEFAULT_THINKING_LEVEL } from "../src/core/defaults.ts";
import { DEFAULT_HTTP_IDLE_TIMEOUT_MS } from "../src/core/http-dispatcher.ts";
import { findInitialModel, WISP_DEFAULT_MODEL } from "../src/core/model-resolver.ts";
import { CONTEXT_FILES_MAX_BYTES, capContextFiles } from "../src/core/resource-loader.ts";
import { SETTINGS_DEFAULTS } from "../src/core/settings-defaults.ts";
import { DEFAULT_TOOL_NAMES } from "../src/core/settings-manager.ts";
import { buildSystemPrompt } from "../src/core/system-prompt.ts";
import { DEFAULT_MAX_BYTES, DEFAULT_MAX_LINES } from "../src/core/tools/truncate.ts";

// wisp: LFM3-shaped defaults (spec v0). These pin the small-model profile so an
// upstream merge cannot silently restore cloud-sized defaults.
describe("wisp defaults", () => {
	test("thinking is off by default", () => {
		expect(DEFAULT_THINKING_LEVEL).toBe("off");
	});

	test("compaction reserves 4096 tokens", () => {
		expect(SETTINGS_DEFAULTS.compaction.reserveTokens).toBe(4096);
		expect(SETTINGS_DEFAULTS.branchSummary.reserveTokens).toBe(4096);
		expect(DEFAULT_COMPACTION_SETTINGS.reserveTokens).toBe(4096);
		expect(DEFAULT_COMPACTION_SETTINGS.keepRecentTokens).toBe(SETTINGS_DEFAULTS.compaction.keepRecentTokens);
	});

	test("stall timeout defaults to 600s", () => {
		expect(DEFAULT_HTTP_IDLE_TIMEOUT_MS).toBe(600_000);
	});

	test("tool output caps are ~3k tokens", () => {
		expect(DEFAULT_MAX_BYTES).toBe(12 * 1024);
		expect(DEFAULT_MAX_LINES).toBe(1000);
	});

	test("tool_search is active by default so deferred tools are reachable", () => {
		expect(DEFAULT_TOOL_NAMES).toEqual(["read", "bash", "edit", "write", "tool_search"]);
	});

	test("analytics is off by default", () => {
		expect(SETTINGS_DEFAULTS.enableAnalytics).toBe(false);
	});

	test("default system prompt stays lean", () => {
		const prompt = buildSystemPrompt({
			cwd: "/home/user/project",
			model: { id: WISP_DEFAULT_MODEL.id, name: WISP_DEFAULT_MODEL.id, provider: WISP_DEFAULT_MODEL.provider },
			toolSnippets: {
				read: "Read file contents",
				bash: "Execute bash commands (ls, grep, find, etc.)",
				edit: "Make precise file edits with exact text replacement, including multiple disjoint edits in one call",
				write: "Create or overwrite files",
			},
			toolGuidelines: {
				read: ["Use read to examine files instead of cat or sed."],
				write: ["Use write only for new files or complete rewrites."],
			},
			contextFiles: [],
			skills: [],
		});
		// ~4 chars/token heuristic; spec budget is ~500 tokens before context files/skills.
		expect(prompt.length / 4).toBeLessThan(500);
	});

	test("context files are capped at 8KB total, nearest file first", () => {
		const capped = capContextFiles([
			{ path: "/repo/AGENTS.md", content: "a".repeat(20_000) },
			{ path: "/repo/sub/AGENTS.md", content: "b".repeat(100) },
		]);
		const total = capped.reduce((sum, file) => sum + Buffer.byteLength(file.content, "utf-8"), 0);
		// Cap plus the truncation note.
		expect(total).toBeLessThan(CONTEXT_FILES_MAX_BYTES + 300);
		expect(capped[1].content).toBe("b".repeat(100));
		expect(capped[0].content).toContain("context truncated");
		expect(capped[0].content).toContain("/repo/AGENTS.md");
	});

	test("context files under the cap pass through unchanged", () => {
		const files = [{ path: "/repo/AGENTS.md", content: "small" }];
		expect(capContextFiles(files)).toBe(files);
	});

	test("findInitialModel prefers the local Ollama preset over cloud defaults", async () => {
		const cloud = {
			id: "claude-opus-5-5",
			name: "Claude Opus 5.5",
			api: "anthropic-messages",
			provider: "anthropic",
			baseUrl: "https://api.anthropic.com",
			reasoning: true,
			input: ["text"],
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
			contextWindow: 200000,
			maxTokens: 8192,
		};
		const local = {
			...cloud,
			id: WISP_DEFAULT_MODEL.id,
			name: WISP_DEFAULT_MODEL.id,
			api: "openai-completions",
			provider: WISP_DEFAULT_MODEL.provider,
			baseUrl: "http://localhost:11434/v1",
			reasoning: false,
			contextWindow: 32768,
			maxTokens: 4096,
		};
		const registry = {
			getAvailableSnapshot: () => [cloud, local],
		} as unknown as Parameters<typeof findInitialModel>[0]["modelRuntime"];

		const result = await findInitialModel({ scopedModels: [], isContinuing: false, modelRuntime: registry });
		expect(result.model?.provider).toBe("ollama");
		expect(result.model?.id).toBe("xvoidsx-lfm3:1.7b-32k");
		expect(result.thinkingLevel).toBe("off");
	});
});
