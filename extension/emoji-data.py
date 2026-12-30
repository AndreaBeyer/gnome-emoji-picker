#!/usr/bin/python3
"""Read the installed Unicode emoji list and French IBus annotations locally."""
import json
import re
from pathlib import Path

def key(emoji):
    return emoji.replace("\ufe0f", "")

def main():
    translations = {}
    try:
        import gi
        gi.require_version("IBus", "1.0")
        from gi.repository import IBus
        for data in IBus.EmojiData.load("/usr/share/ibus/dicts/emoji-fr.dict"):
            translations[key(data.get_emoji())] = (
                data.get_description() or "", data.get_annotations() or []
            )
    except (ImportError, ValueError, OSError, TypeError):
        pass
    entries = []
    group = ""
    for line in Path("/usr/share/unicode/emoji/emoji-test.txt").read_text().splitlines():
        if line.startswith("# group: "):
            group = line[9:]
        match = re.match(r"^([0-9A-F ]+)\s*;\s*(fully-qualified|component)\s*#\s*\S+\s+E[0-9.]+\s+(.+)$", line)
        if not match:
            continue
        emoji = "".join(chr(int(cp, 16)) for cp in match[1].split())
        english = match[3]
        name, tags = translations.get(key(emoji), ("", []))
        entries.append({"emoji": emoji, "group": group, "name": name or english,
                        "search": " ".join([name, english, *tags])})
    if not entries:
        raise RuntimeError("No emoji data found")
    print(json.dumps(entries, ensure_ascii=False))

if __name__ == "__main__":
    main()
