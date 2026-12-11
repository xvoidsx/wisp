# Wisp defaults (LFM3-shaped profile)

Wisp is a pi fork tuned for small local models (32k context). Every change below is a
small, labeled (`// wisp:`) diff on upstream; user settings always override.

## Baked-in defaults

| Knob | Wisp default | Upstream | Where |
|---|---|---|---|
| System prompt | Lean preamble (~110 tokens), docs section trimmed to paths | Longer preamble + docs topic index | `packages/coding-agent/src/core/system-prompt.ts` |
| Thinking level | `off` | `medium` | `packages/coding-agent/src/core/defaults.ts` |
| Compaction `reserveTokens` | 4096 | 16384 | `settings-defaults.ts`, `core/compaction/compaction.ts`, `branch-summarization.ts` |
| Compaction `keepRecentTokens` | 8000 | 20000 | same |
| Context-file injection (AGENTS.md etc.) | 8KB total cap, nearest file wins, truncation noted to the model | uncapped | `core/resource-loader.ts` (`capContextFiles`) |
| Tool output cap | 12KB (~3k tokens) / 1000 lines | 50KB / 2000 lines | `core/tools/truncate.ts` |
| Stall (HTTP idle) timeout | 600s | 300s | `core/http-dispatcher.ts`; override with `httpIdleTimeoutMs` in settings.json (`0`/`"disabled"` disables) |
| Initial model | Local Ollama preset wins over cloud defaults when configured | First cloud default | `core/model-resolver.ts` (`WISP_DEFAULT_MODEL`) |
| Default tools | `read, bash, edit, write, tool_search` — deferred tools (sitegeist, MCP) reachable out of the gate | `read, bash, edit, write` (`tool_search` inactive) | `core/settings-manager.ts` (`DEFAULT_TOOL_NAMES`); opt out with `"defaultTools": ["-tool_search"]` |
| Analytics | Off (opt-in only, unchanged from upstream) | Off | `settings-defaults.ts` (`enableAnalytics: false`) |
| Remote model catalog (pi.dev) | **Opt-in**: `PI_REMOTE_CATALOG=1` | On unless `PI_OFFLINE` | `core/model-runtime.ts` |
| Automatic version check | **Opt-in**: `PI_VERSION_CHECK=1` | On unless `PI_SKIP_VERSION_CHECK` | `src/utils/version-check.ts` |

Notes:

- First-time analytics setup only runs for the official pi distribution with
  `PI_EXPERIMENTAL=1`; the wisp rebrand disables it. pi-telemetry spans are no-op
  unless a host injects a telemetry context — nothing is exported by default.
- Explicit network actions still work without the opt-ins: `update models`,
  post-login catalog refresh. The interactive post-login/`/model` refresh follows
  the automatic-refresh gate and stays local unless `PI_REMOTE_CATALOG=1`.
- Installed-package update checks at interactive startup still run unless
  `PI_OFFLINE=1` (only checks packages the user installed).
- `packages/durable` keeps upstream compaction defaults; it is not on the
  coding-agent path.

## Ollama preset (required config)

Ollama is not a built-in provider, and wisp does not seed config files on first
run, so the preset needs two files in the agent dir (`~/.wisp/agent/` once the
rebrand lands, `~/.pi/agent/` before). With these in place, initial model
selection picks the local model automatically; the settings entries also pin it
explicitly.

`models.json`:

```json
{
  "providers": {
    "ollama": {
      "baseUrl": "http://localhost:11434/v1",
      "api": "openai-completions",
      "apiKey": "ollama",
      "models": [
        {
          "id": "xvoidsx-lfm3:1.7b-32k",
          "name": "xvoidsx-lfm3 1.7b 32k (local)",
          "reasoning": false,
          "input": ["text"],
          "contextWindow": 32768,
          "maxTokens": 4096,
          "cost": { "input": 0, "output": 0, "cacheRead": 0, "cacheWrite": 0 }
        }
      ]
    }
  }
}
```

The dummy `apiKey` makes the model count as configured; Ollama ignores it.

`settings.json` (optional pin; selection already prefers the preset):

```json
{
  "defaultProvider": "ollama",
  "defaultModel": "xvoidsx-lfm3:1.7b-32k",
  "defaultThinkingLevel": "off"
}
```

Pull the model first: `ollama pull xvoidsx-lfm3:1.7b-32k` (or create it from the
xvoidsx Modelfile). Saisei will replace this id when it ships.
