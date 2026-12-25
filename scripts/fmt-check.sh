#!/usr/bin/env bash
set -euo pipefail

# Blood v0.0.23 does not ship `blood fmt` yet. This script enforces repo
# formatting/hygiene rules on .blood/.sh files and strict duplicate-key-free
# JSON parsing on .json files.

cd "$(dirname "$0")/.."

python3 - "$@" <<'PY'
import json
import os
import sys

IGNORED_DIRS = {".git", ".blood", "target"}
TEXT_EXTS = {".blood", ".sh"}
JSON_EXTS = {".json"}

args = sys.argv[1:]
fix_mode = False
targets = []
for a in args:
    if a == "--fix":
        fix_mode = True
    else:
        targets.append(a)


def iter_files(paths):
    if not paths:
        paths = ["."]
    seen = set()
    for p in paths:
        if not os.path.exists(p):
            continue
        if os.path.isfile(p):
            norm = os.path.normpath(p)
            if norm not in seen:
                seen.add(norm)
                yield norm
            continue
        for root, dirs, files in os.walk(p):
            dirs[:] = sorted(d for d in dirs if d not in IGNORED_DIRS)
            for name in sorted(files):
                norm = os.path.normpath(os.path.join(root, name))
                if norm not in seen:
                    seen.add(norm)
                    yield norm


def has_block_comment(line):
    in_str = False
    escaped = False
    i = 0
    n = len(line)
    while i < n:
        ch = line[i]
        if in_str:
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == '"':
                in_str = False
            i += 1
            continue
        if ch == '"':
            in_str = True
            i += 1
            continue
        if ch == "/" and i + 1 < n:
            nxt = line[i + 1]
            if nxt == "/":
                return False
            if nxt == "*":
                return True
        i += 1
    return False


def no_dup_pairs_hook(pairs):
    obj = {}
    for k, v in pairs:
        if k in obj:
            raise ValueError(f"duplicate JSON key '{k}'")
        obj[k] = v
    return obj


def fix_text(content, ext):
    content = content.replace("\r\n", "\n").replace("\r", "\n")
    lines = content.split("\n")
    # Preserve whether original was non-empty
    if content == "":
        return ""
    # Strip trailing empty entry created by trailing newline
    if lines and lines[-1] == "":
        lines = lines[:-1]
    fixed_lines = []
    for line in lines:
        if ext == ".blood":
            # Replace leading tabs with 4 spaces
            idx = 0
            while idx < len(line) and line[idx] == "\t":
                idx += 1
            if idx > 0:
                line = ("    " * idx) + line[idx:]
        line = line.rstrip(" \t")
        fixed_lines.append(line)
    return "\n".join(fixed_lines) + "\n"


errors = []
checked = 0

for path in iter_files(targets):
    _, ext = os.path.splitext(path)
    if ext not in TEXT_EXTS and ext not in JSON_EXTS:
        continue
    checked += 1
    try:
        raw = open(path, "rb").read()
    except OSError as exc:
        errors.append(f"{path}:1: cannot read file: {exc}")
        continue

    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError as exc:
        errors.append(f"{path}:1: invalid UTF-8: {exc}")
        continue

    if ext in JSON_EXTS:
        if fix_mode:
            fixed = text.replace("\r\n", "\n").replace("\r", "\n")
            if fixed and not fixed.endswith("\n"):
                fixed = fixed + "\n"
            elif fixed.endswith("\n\n"):
                fixed = fixed.rstrip("\n") + "\n"
            if fixed != text:
                with open(path, "wb") as f:
                    f.write(fixed.encode("utf-8"))
                text = fixed
                raw = fixed.encode("utf-8")
        try:
            json.loads(text, object_pairs_hook=no_dup_pairs_hook)
        except ValueError as exc:
            errors.append(f"{path}:1: invalid JSON: {exc}")
        if b"\r" in raw:
            errors.append(f"{path}:1: CRLF/CR line ending found (expected LF)")
        if text and not text.endswith("\n"):
            errors.append(f"{path}:1: missing trailing newline")
        elif text.endswith("\n\n"):
            errors.append(f"{path}:1: extra blank line at EOF")
        continue

    # .blood and .sh files
    if fix_mode:
        new_text = fix_text(text, ext)
        if new_text != text:
            with open(path, "wb") as f:
                f.write(new_text.encode("utf-8"))
            text = new_text
            raw = new_text.encode("utf-8")

    if b"\r" in raw:
        errors.append(f"{path}:1: CRLF/CR line ending found (expected LF)")

    lines = text.splitlines()
    for lineno, line in enumerate(lines, 1):
        if ext == ".blood" and "\t" in line:
            errors.append(f"{path}:{lineno}: tab character found in .blood file (use 4 spaces)")
        if line.endswith(" ") or line.endswith("\t"):
            errors.append(f"{path}:{lineno}: trailing whitespace")
        if ext == ".blood" and has_block_comment(line):
            errors.append(f"{path}:{lineno}: C-style /* block comment forbidden in Blood (use // or ///)")

    if text and not text.endswith("\n"):
        errors.append(f"{path}:{len(lines) or 1}: missing trailing newline")
    elif text.endswith("\n\n"):
        errors.append(f"{path}:{len(lines)}: extra blank line at EOF")

if errors:
    for err in errors:
        print(err, file=sys.stderr)
    sys.exit(1)

print(f"ok: fmt-check ({checked} files)")
PY
