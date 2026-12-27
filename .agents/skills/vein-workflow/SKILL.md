---
name: vein-workflow
description: End-to-end Vein development workflow combining GitHub Issues/PRs, the Elephant-Goldfish Model (EGM) for specs, fresh-context vein-reviewer diff reviews, finish gates, and tagged releases. Use when picking up an issue, designing a feature, opening a PR, or cutting a Vein release.
---

# Vein End-to-End Workflow

Adapted for Antigravity from the **Elephant-Goldfish Model** (`google/elephant-goldfish-model`, Apache-2.0) and decoupled workflow patterns in `mattpocock/skills` (MIT). Reads repo configuration from [`.agents/workflow.md`](../../workflow.md).

## 1. Design & Spec (`needs-spec` -> `agent-ready`)

Use for new features, Phase 4 protocols (`vein.grpc`, `vein.gql`), or architectural changes:

1. **Explore & challenge:** Run `/egm-brainstorm` (or `/grill-me`) with `docs/PHILOSOPHY.md` and `docs/DECISIONS.md` in context.
2. **Draft spec:** Run `/egm-draft` to write `docs/designs/<slug>.md` (see `docs/designs/README.md`).
3. **Goldfish review:** Run `/egm-review` so fresh zero-context reviewers expose unstated assumptions, missing failure modes, and ADR conflicts.
4. **Resolve findings:** Run `/egm-resolve` until trade-offs are settled; record any new/superseded ADR in `docs/DECISIONS.md`.
5. **Slice into GitHub Issues:** Break the accepted spec into dependency-ordered vertical slices via `gh issue create`:
   - Attach the right Milestone, `type:*`, `area:*`, and `agent-ready` labels.
   - Include link to `docs/designs/<slug>.md`, concrete acceptance criteria, and `Depends on #N`.

## 2. Execute an Issue (`work-issue`)

1. **Inspect:** `gh issue view <n>` and confirm labels/dependencies (`blocked` items stop here). Load `.agents/skills/vein-dev/SKILL.md` for Vein coding/testing rules.
2. **Branch:** Create a branch off `main` (`git checkout -b feat/<slug>` or `fix/<slug>`). Never commit directly to `main`.
3. **Implement with seam-first tests:**
   - For bugs: write a failing regression test first.
   - For features: inspect `blood map --sig 'vein.*'` first, reuse `std`/`pkg/*`, implement one canonical API, and write contract + failure-mode + security tests.
   - Inner loop: `./scripts/check.sh fast pkg/vein/<pkg>`.
4. **Regenerate & finish gates:**
   - If `examples/*/schema.blood` or `cmd/vein-cli/` changed: `./scripts/regen.sh`.
   - Run `./scripts/check.sh` and `./scripts/security-check.sh [pr|deep]`.
5. **Fresh-context Goldfish PR review:**
   - Invoke the `vein-reviewer` subagent (`.agents/agents/vein-reviewer.md`) with the diff (`git diff main...HEAD`), issue number, and spec path.
   - Fix all **Critical** findings (and sensible **Recommended** ones) and re-run finish gates if code changed.
6. **Open PR & wait for review:**
   - Push the branch (`git push -u origin <branch>`).
   - Open PR via `gh pr create --base main` using `.github/pull_request_template.md` and `Closes #<n>`.
   - Wait for CI (`Check & Test (linux-x86_64)`, `Check & Test (linux-arm64)`, `Check & Test (macos-arm64)` + `Security (ASan / UBSan / Fuzz)`) and `@lednhatkhanh` review before merging. Never use `gh pr merge --admin`.

## 3. Cut a Release (`vX.Y.Z`)

1. Create branch `release/vX.Y.Z` via PR updating:
   - `cmd/vein-cli/main.blood` (`pub const VEIN_VERSION: str = "X.Y.Z"`)
   - `cmd/vein-cli/cli_tests.blood` (version assertion)
   - `CHANGELOG.md` (`## [X.Y.Z] - YYYY-MM-DD` section)
   - `ROADMAP.md` (`## Current Status` & Milestone link)
2. Merge the release-prep PR after CI passes and `@lednhatkhanh` reviews.
3. On updated `main`, create and push an annotated tag:
   ```bash
   git tag -a vX.Y.Z -m "Vein vX.Y.Z"
   git push origin vX.Y.Z
   ```
4. `.github/workflows/release.yml` automatically verifies version/changelog match, runs full + deep security gates, builds/smoke-tests `linux-x86_64`, `linux-arm64` (`BLOOD_CPU=generic`) & `macos-arm64` `vein-cli` archives, attests build provenance, and publishes the GitHub Release. (`v0.*` and hyphenated tags such as `-rc.1` / `-alpha.1` auto-mark `--prerelease`.)

## 4. Drift & Hygiene

- Run `/egm-drift-report` periodically against `docs/designs/` and `docs/DECISIONS.md`.
- Keep `blood lint --dead` at `0` dead defs and review `"only tests use it"`.
