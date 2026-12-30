#!/bin/sh
set -eu
umask 022
cd "$(dirname "$0")"
version=0.1.3
uuid=emoji-picker@andrea.local
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT HUP INT TERM
root="$work/package"
target="$root/usr/share/gnome-shell/extensions/$uuid"
mkdir -p "$target/schemas" "$root/DEBIAN" dist
cp extension/metadata.json extension/extension.js extension/model.js extension/emoji-data.py extension/prefs.js extension/stylesheet.css "$target/"
cp extension/schemas/*.xml "$target/schemas/"
glib-compile-schemas --strict "$target/schemas"
cat > "$root/DEBIAN/control" <<CONTROL
Package: gnome-emoji-picker
Version: $version
Section: gnome
Priority: optional
Architecture: all
Maintainer: Studio Baguette
Depends: gnome-shell (>= 48~), gnome-shell (<< 49~), python3, python3-gi, gir1.2-ibus-1.0, ibus-data, unicode-data, fonts-noto-color-emoji
Description: Keyboard-friendly GNOME emoji picker
 A top panel emoji selector with search, keyboard navigation, customizable
 shortcut, frequently used emojis and automatic insertion.
CONTROL
dpkg-deb --root-owner-group --build "$root" "dist/gnome-emoji-picker_${version}_all.deb"
