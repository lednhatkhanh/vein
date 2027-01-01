# Vein Workflow Configuration

Repo-specific configuration for Antigravity workflows, the Elephant-Goldfish Model (EGM), and reusable engineering skills. Inspired by the decoupled repo-config pattern from `mattpocock/skills` (MIT).

## Repository & Issue Tracker

- **Repository:** `lednhatkhanh/vein`
- **Issue Tracker:** GitHub Issues & Milestones (`gh issue`, `gh pr`, `gh api`)
- **Default Branch:** `main` (protected — PR-only, linear history, CI required, `@lednhatkhanh` review)
- **PR Closing Convention:** Include `Closes #<n>` in PR descriptions
- **Code Owner:** `@lednhatkhanh` (`.github/CODEOWNERS`)

## Milestones & Label Conventions

- **Milestones:**
  - `v0.1.1 — Docs Polish & Post-Launch` (closed)
  - `v0.2.0 — Framework Boundary, Multi-Pod Caching & Standard Web Ergonomics` (closed)
  - `v0.3.0 — Blood 0.0.26 Upgrade, Unified Decoding, Core HTTP/OpenAPI & Governance` (`#53`–`#58`, closed)
  - `v0.4.0 — Blood 0.0.28 Upgrade, ADR-026 Security Boundary & Stopgap Retirement` (`#69`–`#72`, closed)
  - `v0.5.0 — Blood 0.0.30 Upgrade, Everyday HTTP, Startup DX & /readyz Checks` (`#85`, `#79`, `#81`, shipped)
  - `v0.6.0 — Outbound HTTP Safety & BFF Client Ergonomics` (`#80`, `needs-spec`)
  - `v0.7.0 — Background Workers, Scheduled Jobs & Shared Runtime` (`#78`, `needs-spec`)
  - `Backlog — Future Tracks` (`vein.grpc` `#2`, `vein.gql` `#5`, Redis `#10`)
- **Type labels:** `type:feature`, `type:bug`, `type:refactor`, `type:docs`, `type:ci`, `type:security`
- **Area labels:** `area:core`, `area:http`, `area:log`, `area:trace`, `area:config`, `area:cli`, `area:test`, `area:site`, `area:grpc`, `area:gql`
- **Workflow labels:**
  - `needs-spec` — run EGM brainstorm/draft/Goldfish review before coding
  - `agent-ready` — spec & acceptance criteria complete; ready for branch + PR
  - `blocked` — waiting on upstream Blood or dependency issue
  - `post-0.1.0` — deferred past `v0.1.0`

## Architectural Memory

- **Design Specs (EGM):** `docs/designs/<slug>.md` (see `docs/designs/README.md`)
- **ADRs:** `docs/DECISIONS.md` (`ADR-001`–`ADR-027`)
- **Principles & 10-Point Gate:** `docs/PHILOSOPHY.md`
- **Strategic Roadmap:** `ROADMAP.md` (links to GitHub Milestones & Issues; do not duplicate live checkboxes)
- **Blood Mechanics & Pitfalls:** `docs/spike-notes.md` and `skills/vein/SKILL.md` (`<= 250` lines)
- **Contributor Runbook:** `.agents/skills/vein-dev/SKILL.md`
- **Fresh-Context Diff Reviewer:** `.agents/agents/vein-reviewer.md`

## Verification Gates

- **Format check / fix:** `./scripts/fmt-check.sh [--fix]`
- **Fast inner loop:** `./scripts/check.sh fast pkg/vein/<pkg>`
- **Regenerate artifacts:** `./scripts/regen.sh`
- **Full finish gate (CI):** `./scripts/check.sh`
- **Security suite (CI):** `./scripts/security-check.sh [pr|deep]`

## Branch & Release Policy

- **Branch naming:** `feat/<slug>`, `fix/<slug>`, `refactor/<slug>`, `docs/<slug>`, `chore/<slug>`, `release/vX.Y.Z`
- **Never push directly to `main`** (enforced by both GitHub Ruleset and `.agents/hooks/guard-git-main.py`).
- **Releases:** Merge a release-prep PR updating `cmd/vein-cli/main.blood` (`pub const VEIN_VERSION`), `cmd/vein-cli/cli_tests.blood`, `CHANGELOG.md`, and `ROADMAP.md`, then push annotated tag `vX.Y.Z` to trigger `.github/workflows/release.yml`.
