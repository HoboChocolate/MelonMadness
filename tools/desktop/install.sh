#!/usr/bin/env bash
# Melon Madness - puts the game in the applications menu.
#
#   bash tools/desktop/install.sh              install for this user
#   bash tools/desktop/install.sh --uninstall  take it back out
#
# Everything goes under ~/.local/share, so this needs no root and touches
# nothing outside your own account. The menu entry points at wherever this
# copy of the game currently sits, so run it again if you move the folder.

set -euo pipefail

HERE="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
GAME="$(cd "$HERE/../.." && pwd)"
LAUNCH="$HERE/launch.sh"

APPS="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
ICONS="${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor"
ENTRY="$APPS/melon-madness.desktop"
SIZES="16 24 32 48 64 128 256 512"

refresh() {
  command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$APPS" 2>/dev/null || true
  command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -f -t "$ICONS" 2>/dev/null || true
}

if [ "${1:-}" = "--uninstall" ]; then
  rm -f "$ENTRY"
  for size in $SIZES; do
    rm -f "$ICONS/${size}x${size}/apps/melon-madness.png"
  done
  refresh
  echo "Removed the Melon Madness menu entry and its icons."
  exit 0
fi

if [ ! -f "$GAME/index.html" ]; then
  echo "This does not look like the game folder: $GAME" >&2
  exit 1
fi

# the icons, at every size the desktop might ask for
missing=0
for size in $SIZES; do
  src="$HERE/melon-madness-${size}.png"
  if [ ! -f "$src" ]; then missing=1; continue; fi
  mkdir -p "$ICONS/${size}x${size}/apps"
  cp "$src" "$ICONS/${size}x${size}/apps/melon-madness.png"
done
if [ "$missing" = "1" ]; then
  echo "Some icon sizes were missing. Redraw them with:" >&2
  echo "    python3 $HERE/make-icon.py" >&2
fi

chmod +x "$LAUNCH"

mkdir -p "$APPS"
sed "s|__LAUNCH__|$LAUNCH|g" "$HERE/melon-madness.desktop" > "$ENTRY"
chmod +x "$ENTRY"

refresh

echo "Melon Madness is in your applications menu."
echo "  game    $GAME"
echo "  entry   $ENTRY"
echo "  icons   $ICONS/<size>/apps/melon-madness.png"
echo
echo "Right-click the menu entry for \"Open in its own window\" if you would"
echo "rather play without tabs and an address bar around it."
echo "To remove it:  bash $HERE/install.sh --uninstall"
