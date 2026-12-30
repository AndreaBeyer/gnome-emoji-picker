#!/bin/sh
set -eu
umask 022
cd "$(dirname "$0")"
uuid=emoji-picker@andrea.local
target="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$uuid"
mkdir -p "$target/schemas"
stage=$(mktemp -d "$target/.update.XXXXXX")
trap 'rm -rf "$stage"' EXIT HUP INT TERM
mkdir "$stage/schemas"
cp extension/metadata.json extension/extension.js extension/model.js extension/emoji-data.py extension/prefs.js extension/stylesheet.css "$stage/"
cp extension/schemas/*.xml "$stage/schemas/"
glib-compile-schemas --strict "$stage/schemas"
# GSettings maps the compiled schema into memory. Replacing it by atomic
# rename preserves the old inode for a running Shell until the next login.
for file in "$stage"/schemas/*; do mv -f "$file" "$target/schemas/"; done
for file in "$stage"/*; do
    if [ -f "$file" ]; then mv -f "$file" "$target/"; fi
done
printf '%s\n' 'Extension installed. Log out and back in to load the new version.'
