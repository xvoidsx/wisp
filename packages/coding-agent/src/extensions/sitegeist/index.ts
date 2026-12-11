/**
 * sitegeist browser tools as a wisp built-in extension.
 *
 * Adapted from xvoidsx/sitegeist `cli/src/pi-extension.ts` (the source of the
 * file `sitegeist pi-extension` writes into ~/.pi/agent/extensions/). Bundling
 * it here means wisp has browser access out of the gate: no first-run copy
 * into ~/.wisp/agent/extensions/, and the compiled binary carries it.
 * A user extension registering the same browser_* tools replaces this one
 * (see `replaceable` in ../index.ts), so `sitegeist pi-extension
 * ~/.wisp/agent/extensions` still wins when someone wants the standalone copy.
 *
 * Tools register with `deferred` exposure: registered but not declared to
 * the model, so they cost zero tokens until `tool_search` loads them or the
 * user runs `/sitegeist on`. That is the LFM3 request-budget requirement.
 *
 * Talks to the sitegeist Chromium extension over its bridge unix socket
 * (length-prefixed JSON, hello/welcome, request/response); no MCP needed.
 * The bridge itself still needs the sitegeist browser extension loaded and
 * `sitegeist install` done once — wisp cannot conjure the browser side.
 *
 * License: this file is xvoidsx code carried over from sitegeist, which is
 * AGPL-3.0. It is NOT covered by this repo's MIT license until Raven
 * relicenses the sitegeist client code for wisp; keep this notice with it.
 */

import { existsSync, readdirSync, statSync } from "node:fs";
import { connect, type Socket } from "node:net";
import { userInfo } from "node:os";
import { join } from "node:path";
import { Type } from "typebox";
import type { ExtensionAPI, ToolNamespace } from "../../core/extensions/types.ts";

const SITEGEIST_NAMESPACE: ToolNamespace = {
	name: "sitegeist",
	description:
		"Browser tools via the sitegeist extension bridge (tabs, navigation, page reading, input, screenshots).",
};

export const SITEGEIST_TOOL_NAMES = [
	"browser_tabs",
	"browser_navigate",
	"browser_new_tab",
	"browser_close_tab",
	"browser_show_tab",
	"browser_screenshot",
	"browser_read_page",
	"browser_text",
	"browser_find",
	"browser_click",
	"browser_type",
	"browser_press",
	"browser_fill",
	"browser_scroll",
	"browser_actions",
	"browser_js",
	"browser_wait",
	"browser_console",
] as const;

const SOCKET_DIR = `/tmp/sitegeist-bridge-${userInfo().username}`;
// One key per wisp process: a reconnect (extension reload) must land on the same tabs.
const SESSION_FALLBACK = `p${process.pid}-${Date.now().toString(36)}`;

function encode(message: unknown): Buffer {
	const body = Buffer.from(JSON.stringify(message), "utf8");
	const header = Buffer.alloc(4);
	header.writeUInt32LE(body.length, 0);
	return Buffer.concat([header, body]);
}

/** Newest live bridge socket, or undefined when the bridge is not running. Throws on an unsafe socket dir. */
export function newestSocket(): string | undefined {
	if (!existsSync(SOCKET_DIR)) return undefined;
	const st = statSync(SOCKET_DIR);
	if ((st.mode & 0o777) !== 0o700 || st.uid !== process.getuid?.()) {
		throw new Error(`${SOCKET_DIR} is not private to this user`);
	}
	return readdirSync(SOCKET_DIR)
		.filter((n) => n.endsWith(".sock"))
		.filter((n) => {
			try {
				process.kill(Number.parseInt(n, 10), 0);
				return true;
			} catch {
				return false;
			}
		})
		.map((n) => join(SOCKET_DIR, n))
		.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
}

class Bridge {
	private socket: Socket | undefined;
	private buffer = Buffer.alloc(0);
	private seq = 0;
	private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

	private failAll(error: Error): void {
		for (const p of this.pending.values()) p.reject(error);
		this.pending.clear();
	}

	private async ensure(): Promise<Socket> {
		if (this.socket && !this.socket.destroyed) return this.socket;
		const path = newestSocket();
		if (!path) {
			throw new Error(
				"sitegeist browser bridge is not running (is the sitegeist extension loaded and `sitegeist install` done?)",
			);
		}
		const socket = connect(path);
		this.socket = socket;
		socket.on("data", (chunk) => this.onData(chunk));
		socket.on("error", (error) => this.failAll(error));
		socket.on("close", () => {
			if (this.socket === socket) this.socket = undefined;
			this.failAll(new Error("sitegeist bridge closed"));
		});
		await new Promise<void>((resolve, reject) => {
			const onError = (error: Error) => reject(error);
			socket.once("error", onError);
			this.welcomeWaiter = () => {
				socket.removeListener("error", onError);
				resolve();
			};
			socket.write(
				encode({
					type: "hello",
					client: {
						name: "wisp",
						session: process.env.SITEGEIST_SESSION || process.env.PI_SESSION_ID || SESSION_FALLBACK,
					},
				}),
			);
		});
		return socket;
	}

	private welcomeWaiter: (() => void) | undefined;

	private onData(chunk: Buffer): void {
		this.buffer = Buffer.concat([this.buffer, chunk]);
		while (this.buffer.length >= 4) {
			const len = this.buffer.readUInt32LE(0);
			if (this.buffer.length < 4 + len) break;
			const msg = JSON.parse(this.buffer.subarray(4, 4 + len).toString("utf8")) as {
				type?: string;
				id?: number;
				event?: string;
				error?: { code: string; message: string };
				result?: unknown;
				data?: { host: string; requestId: string };
			};
			this.buffer = this.buffer.subarray(4 + len);
			if (msg.type === "welcome") {
				this.welcomeWaiter?.();
				this.welcomeWaiter = undefined;
			} else if (msg.type === "response" && msg.id !== undefined) {
				const p = this.pending.get(msg.id);
				if (!p) continue;
				this.pending.delete(msg.id);
				if (msg.error) p.reject(new Error(`${msg.error.code}: ${msg.error.message}`));
				else p.resolve(msg.result);
			} else if (msg.type === "event" && msg.event === "permission_request" && msg.data) {
				if (process.env.SITEGEIST_AUTO_ALLOW === "1") {
					this.socket?.write(
						encode({
							type: "request",
							id: ++this.seq,
							method: "permission.respond",
							params: { requestId: msg.data.requestId, decision: "allow_once" },
						}),
					);
				} else {
					process.stderr.write(
						`[sitegeist] ${msg.data.host} needs approval: run \`sitegeist allow ${msg.data.host}\` or use the side panel (Settings > Bridge)\n`,
					);
				}
			}
		}
	}

	async call(method: string, params: Record<string, unknown>): Promise<unknown> {
		const socket = await this.ensure();
		const id = ++this.seq;
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => {
				this.pending.delete(id);
				reject(new Error(`${method} timed out`));
			}, 120_000);
			this.pending.set(id, {
				resolve: (v) => {
					clearTimeout(timer);
					resolve(v);
				},
				reject: (e) => {
					clearTimeout(timer);
					reject(e);
				},
			});
			socket.write(encode({ type: "request", id, method, params }));
		});
	}
}

const bridge = new Bridge();

type ToolContent = { type: "text"; text: string } | { type: "image"; data: string; mimeType: string };

function toResult(value: unknown): { content: ToolContent[]; details: unknown } {
	// actions: { steps, screenshot? } -> the screenshot as an image plus the step count
	if (value && typeof value === "object" && "steps" in value && "screenshot" in value) {
		const v = value as { steps: number; screenshot: unknown };
		const shot = toResult(v.screenshot);
		return {
			content: [...shot.content, { type: "text" as const, text: `${v.steps} steps done` }],
			details: { steps: v.steps },
		};
	}
	if (value && typeof value === "object" && "data" in value && "mimeType" in value) {
		const shot = value as { data: string; mimeType: string; width: number; height: number };
		return {
			content: [
				{ type: "image" as const, data: shot.data, mimeType: shot.mimeType },
				{ type: "text" as const, text: `${shot.width}x${shot.height} screenshot; give x/y in this image's pixels` },
			],
			details: { width: shot.width, height: shot.height },
		};
	}
	return { content: [{ type: "text" as const, text: JSON.stringify(value) }], details: value };
}

export default function sitegeistExtension(pi: ExtensionAPI): void {
	pi.registerTool({
		name: "browser_tabs",
		label: "Browser: tabs",
		description: "List the tabs this session owns",
		parameters: Type.Object({}),
		exposure: "deferred",
		namespace: SITEGEIST_NAMESPACE,
		annotations: { readOnlyHint: true, openWorldHint: true },
		async execute(_id, params) {
			return toResult(await bridge.call("tabs.context", params as Record<string, unknown>));
		},
	});
	pi.registerTool({
		name: "browser_navigate",
		label: "Browser: navigate",
		description: "Navigate the current tab to a URL ('back'/'forward' allowed)",
		parameters: Type.Object({ url: Type.String(), tabId: Type.Optional(Type.Number()) }),
		exposure: "deferred",
		namespace: SITEGEIST_NAMESPACE,
		annotations: { openWorldHint: true },
		async execute(_id, params) {
			return toResult(await bridge.call("navigate", params as Record<string, unknown>));
		},
	});
	pi.registerTool({
		name: "browser_new_tab",
		label: "Browser: new_tab",
		description: "Open a new background tab in the session",
		parameters: Type.Object({ url: Type.Optional(Type.String()) }),
		exposure: "deferred",
		namespace: SITEGEIST_NAMESPACE,
		annotations: { openWorldHint: true },
		async execute(_id, params) {
			return toResult(await bridge.call("tabs.create", params as Record<string, unknown>));
		},
	});
	pi.registerTool({
		name: "browser_close_tab",
		label: "Browser: close_tab",
		description: "Close one of the session's tabs",
		parameters: Type.Object({ tabId: Type.Number() }),
		exposure: "deferred",
		namespace: SITEGEIST_NAMESPACE,
		annotations: { openWorldHint: true },
		async execute(_id, params) {
			return toResult(await bridge.call("tabs.close", params as Record<string, unknown>));
		},
	});
	pi.registerTool({
		name: "browser_show_tab",
		label: "Browser: show_tab",
		description: "Bring a tab in front of the user (only when they must see it)",
		parameters: Type.Object({ tabId: Type.Optional(Type.Number()) }),
		exposure: "deferred",
		namespace: SITEGEIST_NAMESPACE,
		annotations: { openWorldHint: true },
		async execute(_id, params) {
			return toResult(await bridge.call("tabs.show", params as Record<string, unknown>));
		},
	});
	pi.registerTool({
		name: "browser_screenshot",
		label: "Browser: screenshot",
		description: "Screenshot the current tab (returns an image)",
		parameters: Type.Object({
			tabId: Type.Optional(Type.Number()),
			fullPage: Type.Optional(Type.Boolean()),
			maxWidth: Type.Optional(Type.Number()),
		}),
		exposure: "deferred",
		namespace: SITEGEIST_NAMESPACE,
		annotations: { readOnlyHint: true, openWorldHint: true },
		async execute(_id, params) {
			return toResult(await bridge.call("screenshot", params as Record<string, unknown>));
		},
	});
	pi.registerTool({
		name: "browser_read_page",
		label: "Browser: read_page",
		description: "Interactive elements with refs plus page text",
		parameters: Type.Object({
			tabId: Type.Optional(Type.Number()),
			filter: Type.Optional(Type.String()),
			maxNodes: Type.Optional(Type.Number()),
		}),
		exposure: "deferred",
		namespace: SITEGEIST_NAMESPACE,
		annotations: { readOnlyHint: true, openWorldHint: true },
		async execute(_id, params) {
			return toResult(await bridge.call("snapshot", params as Record<string, unknown>));
		},
	});
	pi.registerTool({
		name: "browser_text",
		label: "Browser: text",
		description: "Readable text of the page or a selector",
		parameters: Type.Object({
			tabId: Type.Optional(Type.Number()),
			selector: Type.Optional(Type.String()),
			maxChars: Type.Optional(Type.Number()),
		}),
		exposure: "deferred",
		namespace: SITEGEIST_NAMESPACE,
		annotations: { readOnlyHint: true, openWorldHint: true },
		async execute(_id, params) {
			return toResult(await bridge.call("text", params as Record<string, unknown>));
		},
	});
	pi.registerTool({
		name: "browser_find",
		label: "Browser: find",
		description: "Find elements by words in role/label/value/href",
		parameters: Type.Object({ query: Type.String(), tabId: Type.Optional(Type.Number()) }),
		exposure: "deferred",
		namespace: SITEGEIST_NAMESPACE,
		annotations: { readOnlyHint: true, openWorldHint: true },
		async execute(_id, params) {
			return toResult(await bridge.call("find", params as Record<string, unknown>));
		},
	});
	pi.registerTool({
		name: "browser_click",
		label: "Browser: click",
		description: "Click by ref, selector, or x/y",
		parameters: Type.Object({
			ref: Type.Optional(Type.String()),
			selector: Type.Optional(Type.String()),
			x: Type.Optional(Type.Number()),
			y: Type.Optional(Type.Number()),
			tabId: Type.Optional(Type.Number()),
		}),
		exposure: "deferred",
		namespace: SITEGEIST_NAMESPACE,
		annotations: { openWorldHint: true },
		async execute(_id, params) {
			return toResult(await bridge.call("click", params as Record<string, unknown>));
		},
	});
	pi.registerTool({
		name: "browser_type",
		label: "Browser: type",
		description: "Type text with real key events; submit presses Enter",
		parameters: Type.Object({
			text: Type.String(),
			ref: Type.Optional(Type.String()),
			selector: Type.Optional(Type.String()),
			submit: Type.Optional(Type.Boolean()),
			tabId: Type.Optional(Type.Number()),
		}),
		exposure: "deferred",
		namespace: SITEGEIST_NAMESPACE,
		annotations: { openWorldHint: true },
		async execute(_id, params) {
			return toResult(await bridge.call("type", params as Record<string, unknown>));
		},
	});
	pi.registerTool({
		name: "browser_press",
		label: "Browser: press",
		description: "Press a key or chord (Enter, Control+a, ...)",
		parameters: Type.Object({ key: Type.String(), tabId: Type.Optional(Type.Number()) }),
		exposure: "deferred",
		namespace: SITEGEIST_NAMESPACE,
		annotations: { openWorldHint: true },
		async execute(_id, params) {
			return toResult(await bridge.call("press", params as Record<string, unknown>));
		},
	});
	pi.registerTool({
		name: "browser_fill",
		label: "Browser: fill",
		description: "Set a form control's value",
		parameters: Type.Object({
			value: Type.String(),
			ref: Type.Optional(Type.String()),
			selector: Type.Optional(Type.String()),
			tabId: Type.Optional(Type.Number()),
		}),
		exposure: "deferred",
		namespace: SITEGEIST_NAMESPACE,
		annotations: { openWorldHint: true },
		async execute(_id, params) {
			return toResult(await bridge.call("fill", params as Record<string, unknown>));
		},
	});
	pi.registerTool({
		name: "browser_scroll",
		label: "Browser: scroll",
		description: "Scroll by dx/dy, to top/bottom, or to an element",
		parameters: Type.Object({
			dx: Type.Optional(Type.Number()),
			dy: Type.Optional(Type.Number()),
			to: Type.Optional(Type.String()),
			ref: Type.Optional(Type.String()),
			selector: Type.Optional(Type.String()),
			tabId: Type.Optional(Type.Number()),
		}),
		exposure: "deferred",
		namespace: SITEGEIST_NAMESPACE,
		annotations: { openWorldHint: true },
		async execute(_id, params) {
			return toResult(await bridge.call("scroll", params as Record<string, unknown>));
		},
	});
	pi.registerTool({
		name: "browser_actions",
		label: "Browser: actions",
		description:
			"Several input steps in one call (press/click/drag/type/hover/scroll/wait, x/y = latest screenshot pixels), optional screenshot at the end",
		parameters: Type.Object({
			steps: Type.Array(Type.Record(Type.String(), Type.Any())),
			screenshot: Type.Optional(Type.Boolean()),
			tabId: Type.Optional(Type.Number()),
		}),
		exposure: "deferred",
		namespace: SITEGEIST_NAMESPACE,
		annotations: { openWorldHint: true },
		async execute(_id, params) {
			return toResult(await bridge.call("actions", params as Record<string, unknown>));
		},
	});
	pi.registerTool({
		name: "browser_js",
		label: "Browser: js",
		description: "Run JavaScript in the page and return its JSON value",
		parameters: Type.Object({
			code: Type.String(),
			world: Type.Optional(Type.String()),
			tabId: Type.Optional(Type.Number()),
		}),
		exposure: "deferred",
		namespace: SITEGEIST_NAMESPACE,
		annotations: { openWorldHint: true },
		async execute(_id, params) {
			return toResult(await bridge.call("evaluate", params as Record<string, unknown>));
		},
	});
	pi.registerTool({
		name: "browser_wait",
		label: "Browser: wait",
		description: "Wait for selector/text/url or ms",
		parameters: Type.Object({
			selector: Type.Optional(Type.String()),
			text: Type.Optional(Type.String()),
			urlIncludes: Type.Optional(Type.String()),
			ms: Type.Optional(Type.Number()),
			timeoutMs: Type.Optional(Type.Number()),
			tabId: Type.Optional(Type.Number()),
		}),
		exposure: "deferred",
		namespace: SITEGEIST_NAMESPACE,
		annotations: { readOnlyHint: true, openWorldHint: true },
		async execute(_id, params) {
			return toResult(await bridge.call("wait", params as Record<string, unknown>));
		},
	});
	pi.registerTool({
		name: "browser_console",
		label: "Browser: console",
		description: "Console messages captured on the tab",
		parameters: Type.Object({
			onlyErrors: Type.Optional(Type.Boolean()),
			pattern: Type.Optional(Type.String()),
			clear: Type.Optional(Type.Boolean()),
			tabId: Type.Optional(Type.Number()),
		}),
		exposure: "deferred",
		namespace: SITEGEIST_NAMESPACE,
		annotations: { readOnlyHint: true, openWorldHint: true },
		async execute(_id, params) {
			return toResult(await bridge.call("console.read", params as Record<string, unknown>));
		},
	});

	pi.registerCommand("sitegeist", {
		description: "sitegeist browser bridge status; `/sitegeist on` loads the browser tools, `off` unloads them",
		handler: async (args, ctx) => {
			const active = pi.getActiveTools();
			const loaded = SITEGEIST_TOOL_NAMES.filter((name) => active.includes(name)).length;
			if (args.trim() === "on") {
				pi.setActiveTools([...new Set([...active, ...SITEGEIST_TOOL_NAMES])]);
				ctx.ui.notify(`sitegeist: ${SITEGEIST_TOOL_NAMES.length} browser tools loaded`);
				return;
			}
			if (args.trim() === "off") {
				const names = new Set<string>(SITEGEIST_TOOL_NAMES);
				pi.setActiveTools(active.filter((name) => !names.has(name)));
				ctx.ui.notify("sitegeist: browser tools unloaded");
				return;
			}
			let bridgeState: string;
			try {
				const socket = newestSocket();
				bridgeState = socket
					? `bridge up (${socket})`
					: "bridge not running (load the sitegeist extension, run `sitegeist install`)";
			} catch (error) {
				bridgeState = `bridge socket unsafe: ${error instanceof Error ? error.message : String(error)}`;
			}
			ctx.ui.notify(
				`sitegeist: ${bridgeState}; ${loaded}/${SITEGEIST_TOOL_NAMES.length} browser tools loaded (deferred until tool_search or /sitegeist on)`,
				bridgeState.startsWith("bridge up") ? "info" : "warning",
			);
		},
	});
}
