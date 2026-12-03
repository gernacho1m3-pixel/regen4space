#!/usr/bin/env bash
set -euo pipefail

FORCE=0
for arg in "$@"; do
  case "$arg" in
    --force) FORCE=1 ;;
    --help|-h)
      echo "Usage: bash install.sh [--force]"
      echo "Installs Regen4 Space in the current Termux environment."
      exit 0
      ;;
  esac
done

R4_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$R4_DIR"

say()  { printf '  %s\n' "$*"; }
ok()   { printf '  \033[32m✓\033[0m %s\n' "$*"; }
warn() { printf '  \033[33m!\033[0m %s\n' "$*"; }
die()  { printf '  \033[31m✗\033[0m %s\n' "$*" >&2; exit 1; }

ask_yes() {
  local prompt="$1" default="${2:-n}" reply
  [ -t 0 ] || return 1
  printf '  %s ' "$prompt"
  read -r reply || true
  reply="${reply:-$default}"
  case "$reply" in y|Y|yes|YES) return 0 ;; *) return 1 ;; esac
}

install_cloudflared() {
  command -v cloudflared >/dev/null 2>&1 && return 0
  if [ "$IS_TERMUX" -ne 1 ]; then
    return 1
  fi
  if command -v pkg >/dev/null 2>&1; then
    say "Trying the Termux package repository…"
    pkg install -y cloudflared >/dev/null 2>&1 && return 0
  fi
  command -v curl >/dev/null 2>&1 || pkg install -y curl >/dev/null 2>&1 || return 1
  local arch asset dest
  arch="$(uname -m)"
  case "$arch" in
    aarch64|arm64) asset="cloudflared-linux-arm64" ;;
    armv7l|armv8l|arm) asset="cloudflared-linux-arm" ;;
    x86_64|amd64) asset="cloudflared-linux-amd64" ;;
    i686|i386) asset="cloudflared-linux-386" ;;
    *) warn "Unsupported CPU architecture for cloudflared: $arch"; return 1 ;;
  esac
  dest="${PREFIX:-$HOME/.local}/bin/cloudflared"
  mkdir -p "$(dirname "$dest")" || return 1
  say "Downloading $asset…"
  curl -fL --retry 2 "https://github.com/cloudflare/cloudflared/releases/latest/download/$asset" -o "$dest" || return 1
  chmod +x "$dest" || return 1
  return 0
}

echo ""
echo "  REGEN4 SPACE"
echo "  Android Server Platform installer"
echo ""

IS_TERMUX=0
if [ -n "${PREFIX:-}" ] && [[ "$PREFIX" == *com.termux* ]]; then
  IS_TERMUX=1
fi

if [ "$IS_TERMUX" -eq 0 ] && [ "$FORCE" -ne 1 ]; then
  warn "This installer is designed for Termux on Android."
  warn "Re-run with --force to continue in an unsupported environment."
  exit 1
fi

if [ "$IS_TERMUX" -eq 1 ]; then
  ok "Termux environment detected"
  if ! command -v pkg >/dev/null 2>&1; then
    die "The pkg command is unavailable. Update Termux and try again."
  fi
else
  warn "Continuing outside Termux (unsupported)."
fi

if [ "$IS_TERMUX" -eq 1 ]; then
  MISSING=()
  for cmd in node npm git; do
    command -v "$cmd" >/dev/null 2>&1 || MISSING+=("$cmd")
  done
  if [ "${#MISSING[@]}" -gt 0 ]; then
    warn "Missing dependencies: ${MISSING[*]}"
    say "Installing Node.js and git with pkg…"
    pkg update -y >/dev/null 2>&1 || true
    pkg install -y nodejs-lts git || pkg install -y nodejs git || die "Could not install Node.js and git."
  fi
fi

command -v node >/dev/null 2>&1 || die "Node.js is required but was not found."
command -v npm >/dev/null 2>&1 || die "npm is required but was not found."
command -v git >/dev/null 2>&1 || warn "git was not found; installing apps from source will be unavailable."

NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
if [ "$NODE_MAJOR" -lt 18 ]; then
  if [ "$IS_TERMUX" -eq 1 ]; then
    warn "Node.js $NODE_MAJOR is too old. Installing the current Node.js package…"
    pkg install -y nodejs-lts || pkg install -y nodejs || true
    NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
  fi
  [ "$NODE_MAJOR" -ge 18 ] || die "Regen4 Space requires Node.js 18 or newer."
fi
ok "Node.js $(node -v) detected"

say "Creating directories…"
mkdir -p config core data/logs data/cache data/state data/apps public
ok "Project directories ready"

if [ ! -f config/settings.json ]; then
  cp config/settings.example.json config/settings.json
  chmod 600 config/settings.json
  ok "Created config/settings.json"
else
  warn "Existing config/settings.json kept unchanged"
fi

say "Installing dependencies…"
if [ "$IS_TERMUX" -eq 1 ]; then
  npm install --omit=dev --no-audit --no-fund
else
  npm install --omit=dev --no-audit --no-fund
fi
ok "Dependencies installed"

chmod +x Regen4 install.sh
if [ -n "${PREFIX:-}" ] && [ -d "$PREFIX/bin" ]; then
  ln -sf "$R4_DIR/Regen4" "$PREFIX/bin/Regen4"
  ok "Regen4 command registered in $PREFIX/bin"
elif [ -d "$HOME/.local/bin" ]; then
  ln -sf "$R4_DIR/Regen4" "$HOME/.local/bin/Regen4"
  ok "Regen4 command registered in $HOME/.local/bin"
else
  warn "Could not register the Regen4 command automatically."
  say "Add $R4_DIR to PATH and run ./Regen4"
fi

if [ "$IS_TERMUX" -eq 1 ] && [ ! -d "/storage/emulated/0" ]; then
  warn "Shared storage is not visible yet."
  say "Regen4's file manager can manage shared files only after Android grants storage access."
  if command -v termux-setup-storage >/dev/null 2>&1 && ask_yes "Run termux-setup-storage now? [y/N]" n; then
    termux-setup-storage || true
    say "Grant the permission in Android, then restart Termux or re-run install.sh if needed."
  else
    say "Run 'termux-setup-storage' later to enable shared storage in the File Manager."
  fi
fi

if ! command -v cloudflared >/dev/null 2>&1; then
  warn "cloudflared is not installed. Cloudflare Tunnel mode stays unavailable until it is installed."
  if ask_yes "Install cloudflared now? [y/N]" n; then
    if install_cloudflared; then
      ok "cloudflared installed: $(cloudflared --version 2>/dev/null | head -n1 || echo 'available')"
    else
      warn "Automatic cloudflared installation did not succeed."
      say "See README.md → Cloudflare Tunnel for manual installation and setup."
    fi
  else
    say "You can install it later; see README.md → Cloudflare Tunnel."
  fi
fi

if [ -d data/state ]; then
  say "Existing runtime state in data/state was left untouched."
fi

echo ""
echo "  Installation complete."
echo ""
echo "  Start Regen4 Space with:"
echo ""
printf '      \033[38;2;163;230;53mRegen4\033[0m\n'
echo ""
echo "  Then open the dashboard and create the administrator account."
echo "  Project: $R4_DIR"
echo ""
