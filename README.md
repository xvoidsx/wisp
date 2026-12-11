```
   )
  ( )
 (   )
  \_/
```

# wisp

wisp is navi's coding agent: a small, local-first harness shaped for small
models, born in the wired. It is a fork of [pi](https://github.com/earendil-works/pi)
by Mario Zechner / Earendil Inc. (MIT, see [LICENSE](LICENSE)), kept
merge-friendly on purpose — upstream structure, package names, and tests stay
intact, and wisp's changes ride on top as small, labeled diffs.

Part of the navi stack (pi/omp harness family, LFM models, sitegeist for the
browser): the point is intelligence on your own compute, in a harness that
fits the machine it runs on — including old hardware. navi collects no data;
wisp keeps that rule.

## What wisp changes

- **Identity**: the `wisp` command (no `pi` alias — navi keeps real pi
  installable alongside), config in `~/.wisp/agent/`
  (`WISP_CODING_AGENT_DIR` overrides), via pi's own `piConfig` hooks.
  As a non-official distribution, wisp also skips pi's analytics opt-in
  first-time setup entirely.
- **nightshadeNeon by default**: navi's theme (pink `#ff10f0`, cyan
  `#00ffff`, green `#39ff14` on violet-black) is a built-in theme and the
  first-run default. Pick another in `/settings` or with
  `"theme": "name"` in settings; `system`, `dark`, and `light` remain.
- **The flame**: ASCII mascot in the startup header, flickering beside the
  waiting verb — wisp is *kindling* while it works.
- **Small-model shaping** (in progress): LFM3-sized defaults — lean system
  prompt, retuned compaction, local provider first — and sitegeist browser
  tools as a native, deferred extension. Until those land, provider and
  model setup behave exactly as upstream pi.

Everything else is pi: four tools (read, write, edit, bash), sessions,
extensions, skills, prompt templates, themes, print/JSON/RPC modes, and the
TypeScript SDK. Upstream docs in
[packages/coding-agent/docs](packages/coding-agent/docs) apply, with `wisp`
and `~/.wisp/agent/` substituted for `pi` and `~/.pi/agent/`.

## Status

v0, building in the open. No release binary or npm package yet — the navi
installer will ship wisp once the first release is cut. Wisp releases are
labeled `0.1.0-wisp.N` and up; the internal package version stays at the
upstream lockstep version it forked from (currently pi 1.9.1) so upstream
merges stay clean.

## Run from source

Requires Node.js 22.19 or newer.

```bash
git clone https://github.com/xvoidsx/wisp.git
cd wisp
npm install --ignore-scripts
npm run build
node packages/coding-agent/dist/bundle/cli.js
```

Or run from sources without building (upstream's test launcher, name
pending rename):

```bash
./pi-test.sh
```

Then configure a provider as in pi (`/login` inside the TUI, or a local
Ollama/llama.cpp endpoint) and give it a task.

## Development

```bash
npm install --ignore-scripts  # Install all dependencies without lifecycle scripts
npm run build                 # Build all packages
npm run check                 # Lint, format, and type check
./test.sh                     # Run tests (skips LLM-dependent tests without API keys)
```

See [AGENTS.md](AGENTS.md) for project rules. Fork discipline: rename only
through supported hooks, keep upstream layout and tests, merge upstream
regularly.

## Packages

This monorepo contains the wisp CLI and pi's supporting libraries, still
under their upstream names.

| Package | Description |
|---------|-------------|
| **[@earendil-works/chord](packages/chord)** | Object runtime for apps across processes |
| **[@earendil-works/pi-telemetry](packages/telemetry)** | Vendor-neutral telemetry contracts and reference adapter |
| **[@earendil-works/pi-ai](packages/ai)** | Unified multi-provider LLM API |
| **[@earendil-works/pi-durable](packages/durable)** | Durable conversation, task, and document runtime |
| **[@earendil-works/pi-agent-core](packages/agent)** | Agent runtime with tool calling and state management |
| **[@earendil-works/pi-coding-agent](packages/coding-agent)** | The wisp CLI (pi coding agent, rebranded) |
| **[@earendil-works/pi-tui](packages/tui)** | Terminal UI library with differential rendering |

## Permissions

Like pi, wisp has no built-in permission system: it runs with the
permissions of the user and process that launched it. Containerize or
sandbox it if you need stronger boundaries; see
[packages/coding-agent/docs/containerization.md](packages/coding-agent/docs/containerization.md).

## Credit and license

wisp is a fork of pi by Mario Zechner and Earendil Inc. —
[earendil-works/pi](https://github.com/earendil-works/pi), MIT licensed.
The upstream copyright notice stays in [LICENSE](LICENSE); wisp's own
changes are MIT as well, by xvoidsx.

One upstream note that carries over: pi's Google AI Ultra plan sign-in uses
a Google OAuth client approved for pi only. Forks must register their own
client; see "OAuth Providers" in [packages/ai/README.md](packages/ai/README.md#oauth-providers).
