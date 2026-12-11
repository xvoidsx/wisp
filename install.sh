#!/bin/sh
# wisp installer — curl -fsSL https://raw.githubusercontent.com/xvoidsx/wisp/main/install.sh | sh
#
# Downloads the wisp release tarball for this machine, installs it under
# ~/.local/share/wisp, and puts a launcher at ~/.local/bin/wisp.
#
# Why not a bare binary in ~/.local/bin? The bun-compiled binary resolves
# package.json (piConfig name/configDir -> "wisp" / ~/.wisp), theme/,
# assets/ and export-html/ NEXT TO THE EXECUTABLE (src/config.ts
# getPackageDir). A lone binary would identify as pi, use ~/.pi, and lose
# its themes. So the whole wisp/ directory ships together and ~/.local/bin/wisp
# is a tiny launcher that execs the real binary in place.
#
# Idempotent: re-running upgrades in place and never touches existing
# ~/.wisp/agent settings, sessions, or extensions.
#
# Env overrides:
#   WISP_VERSION   release tag to install (default: latest release)
#   WISP_REPO      GitHub repo (default: xvoidsx/wisp)
#   WISP_PREFIX    install root (default: ~/.local/share/wisp)
#   WISP_BIN_DIR   launcher dir (default: ~/.local/bin)
set -eu

REPO="${WISP_REPO:-xvoidsx/wisp}"
PREFIX="${WISP_PREFIX:-$HOME/.local/share/wisp}"
BIN_DIR="${WISP_BIN_DIR:-$HOME/.local/bin}"
AGENT_DIR="$HOME/.wisp/agent"

say() { printf '%s\n' "$*"; }
die() { printf 'wisp install: %s\n' "$*" >&2; exit 1; }

command -v curl >/dev/null 2>&1 || die "curl is required"
command -v tar >/dev/null 2>&1 || die "tar is required"

case "$(uname -s)" in
	Linux) ;;
	*) die "wisp v0 ships Linux binaries only (got $(uname -s))" ;;
esac
case "$(uname -m)" in
	x86_64 | amd64) PLATFORM="linux-x64" ;;
	aarch64 | arm64) PLATFORM="linux-arm64" ;;
	*) die "unsupported architecture: $(uname -m)" ;;
esac

if [ -n "${WISP_VERSION:-}" ]; then
	BASE="https://github.com/$REPO/releases/download/$WISP_VERSION"
else
	BASE="https://github.com/$REPO/releases/latest/download"
fi
ARCHIVE="wisp-$PLATFORM.tar.gz"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT INT TERM

say "Downloading $ARCHIVE from $REPO${WISP_VERSION:+ ($WISP_VERSION)}..."
curl -fsSL "$BASE/$ARCHIVE" -o "$TMP/$ARCHIVE" ||
	die "download failed: $BASE/$ARCHIVE (no release yet? set WISP_VERSION to an existing tag)"

# Verify against the release SHA256SUMS when available; a mismatch is fatal,
# a missing sums file (older release) is only a warning.
if curl -fsSL "$BASE/SHA256SUMS" -o "$TMP/SHA256SUMS" 2>/dev/null; then
	if command -v sha256sum >/dev/null 2>&1; then
		(cd "$TMP" && grep " $ARCHIVE\$" SHA256SUMS | sha256sum -c - >/dev/null) ||
			die "checksum verification failed for $ARCHIVE"
		say "Checksum verified."
	else
		say "warning: sha256sum not found, skipping checksum verification" >&2
	fi
else
	say "warning: no SHA256SUMS in release, skipping checksum verification" >&2
fi

tar -xzf "$TMP/$ARCHIVE" -C "$TMP"
[ -x "$TMP/wisp/wisp" ] || die "archive did not contain wisp/wisp"

# Swap the install dir atomically-ish: stage beside the target, then rename.
mkdir -p "$(dirname "$PREFIX")" "$BIN_DIR"
STAGE="$PREFIX.new.$$"
rm -rf "$STAGE"
mv "$TMP/wisp" "$STAGE"
rm -rf "$PREFIX.old"
[ -d "$PREFIX" ] && mv "$PREFIX" "$PREFIX.old"
mv "$STAGE" "$PREFIX"
rm -rf "$PREFIX.old"
chmod +x "$PREFIX/wisp"

# Launcher (not a symlink: process.execPath must point inside $PREFIX so the
# binary finds its sibling package.json/theme/assets).
cat >"$BIN_DIR/wisp" <<EOF
#!/bin/sh
exec "$PREFIX/wisp" "\$@"
EOF
chmod +x "$BIN_DIR/wisp"

# Agent dir skeleton. Sitegeist needs no file here — it is a built-in
# extension compiled into the binary (builtin:sitegeist, deferred tools).
# The extensions/ dir exists for user extensions; a standalone
# \`sitegeist pi-extension ~/.wisp/agent/extensions\` copy placed there
# replaces the built-in one. Theme is likewise built in; themes/ is for
# user themes. Existing files are never overwritten.
mkdir -p "$AGENT_DIR/extensions" "$AGENT_DIR/themes" "$AGENT_DIR/sessions"

# Seed the local Ollama preset (xvoidsx-lfm3) only when absent — never
# overwrite a user's models/settings.
if [ ! -f "$AGENT_DIR/models.json" ]; then
	cat >"$AGENT_DIR/models.json" <<'JSON'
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
JSON
	say "Seeded $AGENT_DIR/models.json (ollama / xvoidsx-lfm3:1.7b-32k)"
fi
if [ ! -f "$AGENT_DIR/settings.json" ]; then
	cat >"$AGENT_DIR/settings.json" <<'JSON'
{
  "defaultProvider": "ollama",
  "defaultModel": "xvoidsx-lfm3:1.7b-32k",
  "defaultThinkingLevel": "off"
}
JSON
	say "Seeded $AGENT_DIR/settings.json"
fi

say "Installed wisp to $PREFIX (launcher: $BIN_DIR/wisp)"
case ":$PATH:" in
	*":$BIN_DIR:"*) ;;
	*) say "note: $BIN_DIR is not on your PATH — add it to run \`wisp\` directly" ;;
esac
"$BIN_DIR/wisp" --version || die "installed binary failed its --version smoke test"
say "Run \`wisp\` to start. Browser tools: /sitegeist (needs the sitegeist extension + \`sitegeist install\`)."
