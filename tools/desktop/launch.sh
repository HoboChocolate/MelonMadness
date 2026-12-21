#!/usr/bin/env bash
# Melon Madness - opens the local copy of the game in a browser.
#
#   ./launch.sh           open it in your normal browser
#   ./launch.sh --app     open it in a window of its own, with no tabs or
#                         address bar, if a Chromium-based browser is about
#
# Scores and settings are kept by the browser that opens the page, so
# sticking with your normal one keeps the high score table you already have.
# Point MELON_MADNESS_DIR at another copy of the game to run that instead.

set -euo pipefail

HERE="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
GAME="${MELON_MADNESS_DIR:-$(cd "$HERE/../.." && pwd)}"
PAGE="$GAME/index.html"

if [ ! -f "$PAGE" ]; then
  MESSAGE="Melon Madness is not where this launcher expects it:
  $PAGE

Move the game back, or set MELON_MADNESS_DIR to wherever it lives
and run tools/desktop/install.sh again."
  echo "$MESSAGE" >&2
  # a launcher started from a menu has nowhere to print, so say it on screen
  if command -v zenity >/dev/null 2>&1; then
    zenity --error --no-wrap --title="Melon Madness" --text="$MESSAGE" || true
  elif command -v notify-send >/dev/null 2>&1; then
    notify-send "Melon Madness" "Can't find the game at $PAGE" || true
  fi
  exit 1
fi

URL="file://$PAGE"

open_app_window() {
  for browser in chromium chromium-browser google-chrome google-chrome-stable \
                 brave-browser vivaldi-stable microsoft-edge-stable; do
    if command -v "$browser" >/dev/null 2>&1; then
      exec "$browser" --app="$URL" --class=melon-madness --name=melon-madness
    fi
  done
  echo "No Chromium-based browser found; opening normally instead." >&2
}

open_normally() {
  # whatever the desktop already uses, so the game keeps its saved scores
  if [ -n "${BROWSER:-}" ] && command -v "${BROWSER%% *}" >/dev/null 2>&1; then
    exec $BROWSER "$URL"
  fi
  if command -v xdg-open >/dev/null 2>&1; then
    exec xdg-open "$URL"
  fi
  for browser in firefox firefox-esr chromium chromium-browser google-chrome; do
    if command -v "$browser" >/dev/null 2>&1; then
      exec "$browser" "$URL"
    fi
  done
  echo "Couldn't find a browser to open $URL" >&2
  exit 1
}

if [ "${1:-}" = "--app" ]; then
  open_app_window
fi
open_normally
