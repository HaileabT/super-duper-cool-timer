#!/usr/bin/env bash
# htimer launcher: installs what is missing, finds a free port, starts the app and opens it
# in your default browser as soon as the server answers.
#
#   ./install.sh              install deps + build if needed, start, open browser
#   ./install.sh --dev        run the dev server instead of the production build
#   ./install.sh --no-open    don't open a browser
#   ./install.sh --port 4000  start looking for a free port at 4000 (default 3000)
#   ./install.sh --link       also add an app-menu launcher (Linux) / ~/bin/htimer command
set -euo pipefail

cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")"
ROOT="$PWD"

MODE=start OPEN=1 PORT=3000 LINK=0
while [ $# -gt 0 ]; do
  case "$1" in
    --dev) MODE=dev ;;
    --no-open) OPEN=0 ;;
    --link) LINK=1 ;;
    --port) PORT="${2:?--port needs a number}"; shift ;;
    -h|--help) sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
  shift
done

say() { printf '\033[1m▸ %s\033[0m\n' "$*"; }
die() { printf '\033[31m✗ %s\033[0m\n' "$*" >&2; exit 1; }

# ── environment ────────────────────────────────────────────────────────────
detect_desktop() {
  case "$(uname -s)" in
    Darwin) echo "macOS"; return ;;
    MINGW*|MSYS*|CYGWIN*) echo "Windows (Git Bash)"; return ;;
  esac
  if grep -qi microsoft /proc/version 2>/dev/null; then echo "WSL"; return; fi
  local d="${XDG_CURRENT_DESKTOP:-${DESKTOP_SESSION:-}}"
  if [ -n "$d" ]; then echo "$d"; return; fi
  if [ -n "${WAYLAND_DISPLAY:-}${DISPLAY:-}" ]; then echo "unknown desktop"; return; fi
  echo "headless"
}
DESKTOP="$(detect_desktop)"
say "Desktop: $DESKTOP"

command -v node >/dev/null || die "Node.js is required (the app uses node:sqlite, so Node 22.5 or newer)."
command -v npm >/dev/null || die "npm is required."
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
NODE_MINOR="$(node -p 'process.versions.node.split(".")[1]')"
if [ "$NODE_MAJOR" -lt 22 ] || { [ "$NODE_MAJOR" -eq 22 ] && [ "$NODE_MINOR" -lt 5 ]; }; then
  die "Node $(node -v) is too old for node:sqlite; install Node 22.5+."
fi

# ── browser opener, chosen per desktop ─────────────────────────────────────
open_url() {
  local url="$1"
  case "$DESKTOP" in
    macOS) open "$url" ;;
    "Windows (Git Bash)") start "" "$url" 2>/dev/null || cmd.exe /c start "" "$url" ;;
    WSL) { command -v wslview >/dev/null && wslview "$url"; } || cmd.exe /c start "" "$url" 2>/dev/null || explorer.exe "$url" ;;
    *)
      # xdg-open follows the desktop's default-browser setting (GNOME, KDE, XFCE, Cinnamon, MATE, LXQt, Sway...)
      if command -v xdg-open >/dev/null; then xdg-open "$url"
      elif command -v gio >/dev/null; then gio open "$url"
      elif command -v kde-open >/dev/null; then kde-open "$url"
      elif command -v gnome-open >/dev/null; then gnome-open "$url"
      elif [ -n "${BROWSER:-}" ]; then "$BROWSER" "$url"
      else return 1; fi ;;
  esac >/dev/null 2>&1
}

# ── dependencies + build ───────────────────────────────────────────────────
if [ ! -d node_modules ] || [ package.json -nt node_modules ] || [ package-lock.json -nt node_modules ]; then
  say "Installing dependencies"
  npm install --no-audit --no-fund
  touch node_modules
fi

if [ "$MODE" = start ]; then
  stale=0
  if [ ! -f .next/BUILD_ID ]; then stale=1
  elif [ -n "$(find app lib public package.json next.config.ts -newer .next/BUILD_ID -type f -print -quit 2>/dev/null)" ]; then stale=1; fi
  if [ "$stale" = 1 ]; then
    say "Building"
    npm run build
  fi
fi

# ── free port ──────────────────────────────────────────────────────────────
port_busy() {
  if command -v ss >/dev/null; then ss -ltn "sport = :$1" 2>/dev/null | grep -q LISTEN
  elif command -v lsof >/dev/null; then lsof -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1
  else (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; fi
}
while port_busy "$PORT"; do PORT=$((PORT + 1)); [ "$PORT" -lt 65000 ] || die "no free port found"; done
URL="http://localhost:$PORT"

# ── optional launcher ──────────────────────────────────────────────────────
if [ "$LINK" = 1 ]; then
  mkdir -p "$HOME/bin"
  printf '#!/usr/bin/env bash\nexec "%s/install.sh" "$@"\n' "$ROOT" > "$HOME/bin/htimer"
  chmod +x "$HOME/bin/htimer"
  say "Command installed: ~/bin/htimer (make sure ~/bin is on your PATH)"
  if [ "$(uname -s)" = Linux ] && [ -n "${XDG_DATA_HOME:-$HOME/.local/share}" ]; then
    apps="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
    mkdir -p "$apps"
    cat > "$apps/htimer.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=htimer
Comment=Timer with progress tracking
Exec=$ROOT/install.sh
Path=$ROOT
Terminal=true
Categories=Utility;
EOF
    say "App-menu entry added: $apps/htimer.desktop"
  fi
fi

# ── run ────────────────────────────────────────────────────────────────────
say "Starting htimer on $URL"
if [ "$OPEN" = 1 ]; then
  (
    for _ in $(seq 1 240); do
      if (exec 3<>"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null; then
        open_url "$URL" || echo "Open $URL in your browser (no opener found for: $DESKTOP)"
        exit 0
      fi
      sleep 0.25
    done
  ) &
fi

# `next` picks up the port from -p; exec so Ctrl+C stops the server directly
exec npm run "$MODE" -- -p "$PORT"
