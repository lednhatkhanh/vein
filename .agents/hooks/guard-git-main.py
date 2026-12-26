#!/usr/bin/env python3
"""Antigravity PreToolUse hook enforcing Vein's PR-only workflow on `main`.

Blocks direct pushes to `main`/`master` (including bare `git push` while HEAD is
on `main`/`master`, or force-pushes to `main`/`master`) and blocks
`gh pr merge --admin` so CI checks and maintainer review are never bypassed.
"""
import json
import re
import shlex
import subprocess
import sys


PROTECTED_BRANCHES = {"main", "master"}


def deny(reason: str) -> None:
    print(json.dumps({"decision": "deny", "reason": reason}))
    sys.exit(0)


def allow() -> None:
    print(json.dumps({"decision": "allow"}))
    sys.exit(0)


def split_shell_segments(cmd: str) -> list[str]:
    # Split on top-level command separators while keeping quoted strings intact.
    segments = []
    cur = []
    quote = None
    escape = False
    i = 0
    n = len(cmd)
    while i < n:
        ch = cmd[i]
        if escape:
            cur.append(ch)
            escape = False
            i += 1
            continue
        if quote:
            cur.append(ch)
            if ch == "\\" and quote == '"':
                escape = True
            elif ch == quote:
                quote = None
            i += 1
            continue
        if ch in ("'", '"'):
            quote = ch
            cur.append(ch)
            i += 1
            continue
        if ch == "\\":
            escape = True
            cur.append(ch)
            i += 1
            continue
        if ch in (";", "\n"):
            segments.append("".join(cur))
            cur = []
            i += 1
            continue
        if ch in ("&", "|"):
            if i + 1 < n and cmd[i + 1] == ch:
                segments.append("".join(cur))
                cur = []
                i += 2
                continue
            segments.append("".join(cur))
            cur = []
            i += 1
            continue
        cur.append(ch)
        i += 1
    if cur:
        segments.append("".join(cur))
    return segments


def current_branch(cwd: str) -> str:
    try:
        res = subprocess.run(
            ["git", "rev-parse", "--abbrev-ref", "HEAD"],
            cwd=cwd or None,
            capture_output=True,
            text=True,
            timeout=3,
            check=False,
        )
        if res.returncode == 0:
            return res.stdout.strip()
    except Exception:
        pass
    return ""


def refspec_targets_protected(refspec: str, head_branch: str) -> bool:
    if refspec.startswith("+"):
        refspec = refspec[1:]
    if ":" in refspec:
        src, dst = refspec.split(":", 1)
        dst_norm = re.sub(r"^refs/heads/", "", dst.strip())
        if dst_norm in PROTECTED_BRANCHES:
            return True
        if dst_norm == "" and src.strip() in PROTECTED_BRANCHES:
            return True
        return False
    norm = re.sub(r"^refs/heads/", "", refspec.strip())
    if norm in PROTECTED_BRANCHES:
        return True
    if norm == "HEAD" and head_branch in PROTECTED_BRANCHES:
        return True
    return False


def check_git_push(tokens: list[str], cwd: str) -> None:
    # Skip leading env vars / git global flags to find `git push`.
    idx = 0
    while idx < len(tokens) and "=" in tokens[idx] and not tokens[idx].startswith("-"):
        idx += 1
    if idx >= len(tokens) or tokens[idx] != "git":
        return
    idx += 1
    while idx < len(tokens) and tokens[idx].startswith("-"):
        flag = tokens[idx]
        idx += 1
        if flag in ("-C", "-c", "--git-dir", "--work-tree", "--namespace") and idx < len(tokens):
            if flag == "-C":
                cwd = tokens[idx]
            idx += 1
    if idx >= len(tokens) or tokens[idx] != "push":
        return

    push_args = tokens[idx + 1 :]
    if "--dry-run" in push_args or "-n" in push_args:
        return

    has_force = False
    has_all = False
    has_mirror = False
    positionals = []
    skip_next = False
    for tok in push_args:
        if skip_next:
            skip_next = False
            continue
        if tok == "--":
            continue
        if tok in ("-o", "--push-option", "--repo", "--receive-pack", "--exec"):
            skip_next = True
            continue
        if tok in ("-f", "--force") or tok.startswith("--force-with-lease"):
            has_force = True
            continue
        if tok == "--all":
            has_all = True
            continue
        if tok == "--mirror":
            has_mirror = True
            continue
        if tok.startswith("-"):
            # Combined short flags such as -fu
            if re.match(r"^-[a-zA-Z]*f[a-zA-Z]*$", tok):
                has_force = True
            if re.match(r"^-[a-zA-Z]*n[a-zA-Z]*$", tok):
                return
            continue
        positionals.append(tok)

    if has_all or has_mirror:
        deny(
            "Direct push via --all/--mirror can update protected branch `main`. "
            "Push a feature branch (e.g. `git push -u origin feat/<slug>`) and open a PR."
        )

    head_branch = current_branch(cwd)
    # positionals: [] or [remote] -> bare push; [remote, refspec...]
    refspecs = positionals[1:] if len(positionals) >= 2 else []

    if not refspecs:
        if head_branch in PROTECTED_BRANCHES:
            deny(
                f"Direct push to protected branch `{head_branch}` is blocked. "
                "Create a feature branch (`git checkout -b <type>/<slug>`), push it, and open a PR."
            )
        return

    for ref in refspecs:
        if refspec_targets_protected(ref, head_branch):
            qualifier = "Force-pushing" if has_force else "Pushing"
            deny(
                f"{qualifier} directly to protected branch `main` is blocked. "
                "Push a feature branch and open a PR for CI and @lednhatkhanh review."
            )


def check_gh_pr_merge(tokens: list[str]) -> None:
    idx = 0
    while idx < len(tokens) and "=" in tokens[idx] and not tokens[idx].startswith("-"):
        idx += 1
    if idx + 2 >= len(tokens):
        return
    if tokens[idx] == "gh" and tokens[idx + 1] == "pr" and tokens[idx + 2] == "merge":
        if "--admin" in tokens[idx + 3 :]:
            deny(
                "`gh pr merge --admin` bypasses branch protection and required review. "
                "Wait for CI and let @lednhatkhanh review and merge the PR."
            )


def main() -> None:
    try:
        payload = json.load(sys.stdin)
    except Exception:
        allow()

    tool_call = payload.get("toolCall") or {}
    args = tool_call.get("args") or {}
    cmd = args.get("CommandLine") or args.get("command") or ""
    cwd = payload.get("cwd") or ""
    if not cmd:
        allow()

    for segment in split_shell_segments(cmd):
        segment = segment.strip()
        if not segment:
            continue
        try:
            tokens = shlex.split(segment)
        except ValueError:
            # Best-effort fallback when shell snippet has unclosed quotes
            if re.search(r"\bgit\s+push\b.*\b(main|master)\b", segment):
                deny("Direct push to protected branch `main` is blocked. Use a feature branch and PR.")
            if re.search(r"\bgh\s+pr\s+merge\b.*--admin\b", segment):
                deny("`gh pr merge --admin` is blocked. Let @lednhatkhanh review and merge the PR.")
            continue
        if not tokens:
            continue
        check_git_push(tokens, cwd)
        check_gh_pr_merge(tokens)

    allow()


if __name__ == "__main__":
    main()
