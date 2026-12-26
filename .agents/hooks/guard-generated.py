#!/usr/bin/env python3
import json
import os
import sys

GENERATED_SUFFIXES = (
    "examples/auth-api/openapi.json",
    "examples/auth-api/registry.json",
    "examples/notes-api/openapi.json",
    "examples/notes-api/registry.json",
    "examples/realtime-chat/openapi.json",
    "examples/realtime-chat/registry.json",
    "examples/tasks-api/openapi.json",
    "examples/tasks-api/registry.json",
)


def main():
    try:
        payload = json.load(sys.stdin)
    except Exception:
        print(json.dumps({"decision": "allow"}))
        return

    tool_call = payload.get("toolCall") or {}
    args = tool_call.get("args") or {}
    raw_path = args.get("Path") or args.get("path") or ""
    if not raw_path:
        print(json.dumps({"decision": "allow"}))
        return

    norm = os.path.normpath(raw_path).replace("\\", "/")
    for suffix in GENERATED_SUFFIXES:
        if norm == suffix or norm.endswith("/" + suffix):
            print(
                json.dumps(
                    {
                        "decision": "deny",
                        "reason": (
                            f"{suffix} is a generated artifact; edit the matching "
                            "examples/<app>/schema.blood or cmd/vein-cli/ "
                            "and run ./scripts/regen.sh instead."
                        ),
                    }
                )
            )
            return

    print(json.dumps({"decision": "allow"}))


if __name__ == "__main__":
    main()
