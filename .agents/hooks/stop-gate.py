#!/usr/bin/env python3
import json
import os
import subprocess
import sys


def main():
    try:
        payload = json.load(sys.stdin)
    except Exception:
        print("{}")
        return

    if payload.get("continuationActive"):
        print("{}")
        return
    if payload.get("terminationReason") != "NO_TOOL_CALL":
        print("{}")
        return

    repo_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

    try:
        status = subprocess.run(
            ["git", "status", "--porcelain"],
            cwd=repo_root,
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
    except Exception:
        print("{}")
        return

    if status.returncode != 0:
        print("{}")
        return

    changed = False
    for line in status.stdout.splitlines():
        if len(line) < 4:
            continue
        path = line[3:].strip()
        if " -> " in path:
            path = path.split(" -> ", 1)[1]
        if path.endswith(".blood") or path.endswith(".json"):
            changed = True
            break

    if not changed:
        print("{}")
        return

    checks = [
        ("fmt-check", [os.path.join(repo_root, "scripts", "fmt-check.sh")]),
        ("blood check", ["blood", "check"]),
    ]
    for label, cmd in checks:
        try:
            res = subprocess.run(
                cmd,
                cwd=repo_root,
                capture_output=True,
                text=True,
                timeout=10,
                check=False,
            )
        except Exception:
            continue
        if res.returncode != 0:
            err = ((res.stderr or "") + "\n" + (res.stdout or "")).strip()
            snippet = err[:600]
            print(
                json.dumps(
                    {
                        "decision": "continue",
                        "reason": (
                            f"Vein stop-gate failed ({label}): {snippet}. "
                            "Fix the errors and run ./scripts/check.sh before stopping."
                        ),
                    }
                )
            )
            return

    print("{}")


if __name__ == "__main__":
    main()
