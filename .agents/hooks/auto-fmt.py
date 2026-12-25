#!/usr/bin/env python3
import json
import os
import subprocess
import sys

IGNORED_SEGMENTS = {".git", ".blood", "target"}


def main():
    try:
        payload = json.load(sys.stdin)
    except Exception:
        print("{}")
        return

    tool_call = payload.get("toolCall") or {}
    args = tool_call.get("args") or {}
    raw_path = args.get("Path") or args.get("path") or ""
    if not raw_path or not os.path.isfile(raw_path):
        print("{}")
        return

    _, ext = os.path.splitext(raw_path)
    if ext not in (".blood", ".sh"):
        print("{}")
        return

    repo_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
    abs_path = os.path.abspath(raw_path)
    if not abs_path.startswith(repo_root + os.sep):
        print("{}")
        return

    rel = os.path.relpath(abs_path, repo_root)
    if any(part in IGNORED_SEGMENTS for part in rel.split(os.sep)):
        print("{}")
        return

    fmt_script = os.path.join(repo_root, "scripts", "fmt-check.sh")
    if os.path.isfile(fmt_script):
        try:
            subprocess.run(
                [fmt_script, "--fix", abs_path],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=8,
                check=False,
            )
        except Exception:
            pass

    print("{}")


if __name__ == "__main__":
    main()
