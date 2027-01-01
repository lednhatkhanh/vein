# Vein Design Documents (EGM Specs)

This directory stores specification documents drafted and reviewed using the **Elephant-Goldfish Model (EGM)** before splitting larger features (such as `vein.grpc` and `vein.gql` for `v0.2.0`) into vertical-slice GitHub Issues.

## Lifecycle

| Status | Meaning | Next Action |
|---|---|---|
| `Draft` | Being authored via `/egm-brainstorm` / `/egm-draft` | Run `/egm-review` (fresh-context Goldfish review) |
| `Goldfish Reviewed` | Blind spots and risks captured | Run `/egm-resolve` with `@lednhatkhanh` |
| `Accepted` | Trade-offs settled; ADRs updated in `docs/DECISIONS.md` | Slice into `agent-ready` GitHub Issues |
| `Implemented` | All linked issues merged to `main` | Periodically verify with `/egm-drift-report` |

## File Naming & Minimum Sections

Name files `docs/designs/<slug>.md` (lowercase kebab-case, e.g. `vein-grpc.md`). Every design doc should state:

1. **Status & Linked Milestone / Issues**
2. **Problem & Non-Goals**
3. **Proposed Design** (public API, capability ceilings `caps`, DAG impact, security boundary)
4. **Failure Modes & Edge Cases**
5. **Alternatives Considered**
6. **Rollout / Vertical Slice Plan** (maps 1:1 to GitHub Issues)

## Index

| Spec | Status | Target Milestone | Linked Issues |
|---|---|---|---|
| [site-docs-polish.md](./site-docs-polish.md) | `Implemented` | `v0.1.1 — Docs Polish & Post-Launch` | `#1` |
| [sql-baseline.md](./sql-baseline.md) | `Implemented` | `Backlog — Future Tracks` | `#10` |
| [vein-auth.md](./vein-auth.md) | `Implemented` | `v0.1.1 — Docs Polish & Post-Launch` | `#17`, `#18`, `#19` |
| [vein-v020-boundary.md](./vein-v020-boundary.md) | `Implemented` | `v0.2.0 — Framework Boundary, Multi-Pod Caching & Standard Web Ergonomics` | `#25`, `#26`, `#27`, `#28`, `#29` |
| [vein-v020-stabilization.md](./vein-v020-stabilization.md) | `Implemented` | `v0.2.0 — Framework Boundary, Multi-Pod Caching & Standard Web Ergonomics` | `#38`, `#39`, `#40`, `#41` |
| [vein-v030-roadmap.md](./vein-v030-roadmap.md) | `Implemented` | `v0.3.0 — Blood 0.0.26 Upgrade, Unified Request Decoding, Core HTTP/OpenAPI Fixes & Governance` | `#53`, `#54`, `#55`, `#56`, `#57`, `#58` |
| [vein-v040-roadmap.md](./vein-v040-roadmap.md) | `Implemented` | `v0.4.0 — Blood 0.0.28 Upgrade, ADR-026 Security Boundary & Stopgap Retirement` | `#69`, `#70`, `#71`, `#72` |
| [vein-v050-roadmap.md](./vein-v050-roadmap.md) | `Implemented` | `v0.5.0 — Everyday HTTP, Startup DX & /readyz Checks` | `#85`, `#79`, `#81` |
