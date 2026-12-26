# AGENTS.md — Vein Framework

Vein is an **agent-first, human-ergonomic** backend framework on Blood `v0.0.23` (`#d1b78d0b`) with explicit capability ceilings, RFC 10008 HTTP `QUERY`, first-class SSE & RFC 6455 WebSockets, OpenAPI `3.2.0`, CRI-safe structured logging, W3C/OTLP tracing, and built-in 5-stage graceful shutdown.

## Core Laws

1. **Agent-first, human-second ergonomics & zero `v0.1.0` bloat (`ADR-019`)** — enforce strict explicit-over-implicit discipline *inside* `pkg/vein/*` internals, while providing low-ceremony, pit-of-success consumer APIs *outside*. **Never oversimplify via hidden magic:** every consumer helper MUST have static, inspectable `needs`/`fails` in `blood map --sig 'vein.*'`, with **one canonical API per task**. Leave zero dead, duplicate, test-only, or "better-implemented-later" code in `v0.1.0` (defer `v0.2+` features like GraphQL/gRPC seams, stateful multi-replica `QueryHandleStore`, and `vein db` until their backing tracks exist).
2. **Track latest Blood (`ADR-001`)** — zero back-compat shims; fix call sites directly; keep OpenAPI `3.2.0` only.
3. **Pragmatic standards-first (`ADR-015`)** — follow Blood's `std`, first-party `pkg/*`, and `blood guide style`/`naming` lexicon first; adopt normative specs where they delete code, fix bugs/security, or pass validators (RFC 9110/9111/10008/9457/9651/9745/7493/6455, WHATWG SSE, OpenAPI `3.2.0` / JSON Schema `2020-12`, W3C Trace Context/Baggage, OTel SDK, CRI) and skip low-ROI bloat.
4. **Maximize Blood power** — build only what Blood lacks; reuse `std` and `pkg/*` (`@derive(std.Json)`, `std.json.Writer`, `pkg/config`, `http.{ProblemDetails, MethodSet, SseHub, ws_decode_frame, ws_encode_frame, HttpStream, WsConn}`, `otel.Baggage`, `cli.Spec`, `Signals.Test`, `SecureMap`).
5. **Never trade correctness, security, or Blood idioms for speed** — optimize via zero-RC buffers, static dispatch, `CompiledRoutes`, and `OffloadGate`, never by skipping validation, `scope_key`, handle owner checks, `Origin` allowlists, encoding, or telemetry.
6. **Built-in graceful shutdown (`ADR-006`, `ADR-017`)** — `vein.http` owns the 5-stage shutdown lifecycle + `shareable service ServerLifecycle` (draining HTTP, SSE, WebSockets with `1001 Going Away`, OTLP spans, and async logs in order).
7. **Pure core & zero SQL deps (`ADR-002`)** — `pkg/vein/core/package.blood` MUST remain `caps: []` and `deps: []` (`verify` in `test_deps` only); zero SQL/Redis deps inside `vein.*` (`vein-cli` depends only on `vein.core`).

## Required Reading & Official Tracker

Consult these sources before designing or changing APIs, architecture, or behavior:

- **GitHub Issues & Milestones (`lednhatkhanh/vein`)** — **Live post-`v0.1.0` task tracker** (`gh issue list`, `gh issue view <n>`, PRs with `Closes #<n>`).
- [ROADMAP.md](file:///Users/klausle/workspace/vein/ROADMAP.md) — **Strategic roadmap & milestone index** linking to GitHub Milestones & Issues (never create shadow `TODO.md` files).
- [docs/designs/README.md](file:///Users/klausle/workspace/vein/docs/designs/README.md) — EGM-reviewed design specs (`docs/designs/<slug>.md`).
- [docs/PHILOSOPHY.md](file:///Users/klausle/workspace/vein/docs/PHILOSOPHY.md) — 7 core principles & **mandatory 10-point pre-change checklist**.
- [docs/DECISIONS.md](file:///Users/klausle/workspace/vein/docs/DECISIONS.md) — Settled Architecture Decision Records (`ADR-001`–`ADR-020`).
- [PLAN.md](file:///Users/klausle/workspace/vein/PLAN.md) & [README.md](file:///Users/klausle/workspace/vein/README.md) — Architecture reference, package `caps` table, and CLI index.
- [.agents/workflow.md](file:///Users/klausle/workspace/vein/.agents/workflow.md), [.agents/skills/vein-workflow/SKILL.md](file:///Users/klausle/workspace/vein/.agents/skills/vein-workflow/SKILL.md) & [.agents/agents/vein-reviewer.md](file:///Users/klausle/workspace/vein/.agents/agents/vein-reviewer.md) — Repo workflow config, EGM + GitHub PR runbook & fresh-context Goldfish diff reviewer.
- [skills/vein/SKILL.md](file:///Users/klausle/workspace/vein/skills/vein/SKILL.md) (`<= 250` lines) & [.agents/skills/vein-dev/SKILL.md](file:///Users/klausle/workspace/vein/.agents/skills/vein-dev/SKILL.md) — Consumer cheat sheet & contributor runbook.
- [docs/spike-notes.md](file:///Users/klausle/workspace/vein/docs/spike-notes.md) — Empirical Blood `v0.0.23` mechanics & pitfalls.

## Security Boundary

Terminate TLS + HTTP/2/HTTP/3 (and edge JWT/`forward_auth`) externally (Caddy, Envoy `v1.40+`, nginx) and forward HTTP/1.1 over local TCP or `BoundServer.bind_unix`. Never depend on unaudited `pkg/tls`, `pkg/tls.io`, `pkg/http.tls`, `pkg/jwt`, `pkg/bls`, `pkg/kzg`, `pkg/merkle`, `pkg/secp256k1`, `std.hash` BLAKE3, `run_tls*`, or cryptographic `std.crypto.*` primitives. Allowed exceptions: `std.crypto.SipKey`, `std.crypto.Secret`, `std.crypto.SecretBytes`, `std.crypto.Wipe`. Wrapping auth layers (`ProxyAuth`) MUST cover all 4 `Dispatcher` ingress hooks (`dispatch_inline`, `dispatch_worker`, `dispatch_sse`, `on_ws_upgrade`), and WebSocket `WsOptions.allowed_origins` MUST be explicit (never `"*"`).

## Agent Work-Loop

1. **Inspect before editing** — prefer signature queries over reading whole files:
   - `blood map --sig 'vein.*'`
   - `blood show --docs <symbol>`
   - `blood guide <topic>` (`std`, `language`, `ownership`, `effects`, `testing`, `naming`, `traps`)
2. **Fast inner loop** — after editing a package:
   - `./scripts/check.sh fast pkg/vein/<pkg>` (runs `fmt-check.sh` + targeted `blood test`)
3. **Formatting & hygiene** (`blood fmt` is not yet implemented in Blood `0.0.23`):
   - `./scripts/fmt-check.sh [--fix]` (enforces LF, 4-space indent, no trailing whitespace, single EOF newline, no `/* */` comments, and duplicate-key-free JSON)
4. **Regenerate artifacts** — after editing `examples/*/schema.blood` or `cmd/vein-cli/`:
   - `./scripts/regen.sh`
5. **Finish gate (mandatory before completing any task or opening a PR)**:
   - `./scripts/check.sh` (runs `fmt-check`, `blood check`, `blood lint`, `blood lint --dead`, `blood test`, builds `vein-cli`, `notes-api`, `realtime-chat`, `tasks-api` & `vein-docs` + `--export-static` smoke check, runs `vein doctor --strict`, and verifies zero OpenAPI/registry/Caddyfile drift)
   - `./scripts/security-check.sh` (runs `--asan`, `--ubsan`, and VM `--fuzz` on `pkg/vein/http` and `pkg/vein/log`)
6. **PR-only delivery & review (`main` is protected)**:
   - Always work on a branch (`feat/`, `fix/`, `refactor/`, `docs/`, `chore/`, `release/`) and open a PR with `Closes #<n>`. Never push directly to `main` or run `gh pr merge --admin` (blocked by `.agents/hooks/guard-git-main.py` and GitHub Rulesets).
   - Run the read-only `vein-reviewer` subagent (`.agents/agents/vein-reviewer.md`) on `git diff main...HEAD` before requesting `@lednhatkhanh` review & merge.
   - Releases are cut by merging a release-prep PR (`cmd/vein-cli/main.blood`, `cli_tests.blood`, `CHANGELOG.md`) and pushing annotated tag `vX.Y.Z` (triggers `.github/workflows/release.yml`).

## Code & Style Rules

- **Lexicon lint (`blood-lint.json`: `{"lexicon": true}`)**: no package stutter, name errors `Error` (never `*Err`), spell out `Options`/`Config`/`Context`, follow `as_`/`to_`/`into_`/`from_*`.
- **Visibility**: mark exported items/fields `pub`, internal helpers/fields `priv`.
- **Logging**: never use `dbg()` or raw prints inside `pkg/vein/*`; use `std.Log` + `vein.log.Redactor` (never log `QUERY`, SSE, or WebSocket payload bodies).
- **Linear teardown**: release every linear/shared handle (`Harness`, `QueryCache`, `MemoryCollector`, `RealtimeHandle`, `LifecycleHandle`, `WsSender`, `WsHub`, `AsyncWriter`/`AsyncDrain`, `Shared<Mutex<T>>`, `SharedBatchProcessor`, `log.Ring.Buffer`, `WorkerPool`, `BoundServer`, `HttpStream`, `WsConn`, `TempDir`) via `defer` or `errdefer` (`Shared.release_mutex_with` when mutex-wrapped).
- **Untrusted keys**: use `std.SecureMap.with_key` or `std.SipHash.sip_hash` pre-hash (never unseeded `std.Map`).
- **Workspace grants**: list each transitive dependency package once in `workspace.blood` `grants`.
- **Blood `v0.0.23` pitfalls**: see [skills/vein/SKILL.md](file:///Users/klausle/workspace/vein/skills/vein/SKILL.md) and `blood guide traps`.

## Generated Files (Do Not Hand-Edit)

- `examples/notes-api/registry.json`
- `examples/notes-api/openapi.json`
- `examples/realtime-chat/registry.json`
- `examples/realtime-chat/openapi.json`
- `examples/tasks-api/registry.json`
- `examples/tasks-api/openapi.json`

A `PreToolUse` hook denies direct edits to these files. Change their sources and run `./scripts/regen.sh`.

## Meaningful Testing Policy

- Test **contracts, invariants, failure modes, security boundaries, and bug regressions** — never write filler getter tests.
- Prefer `verify.property` (`vein.core`), deterministic layers (`MemFs`, `Clock.Test`, `Stdio.Capture`, `Env.Test`, `Random.Fixed`, `Signals.Test`), `vein.test.Harness` + `with_app` (both `Inline` and `Worker` lanes), and loopback TCP/`/tmp` Unix helpers (`open_sse_*`, `connect_ws_*`) for live SSE/WS streaming.
- Never use `sleep`; on macOS keep Unix socket test paths short under `/tmp` (`TempDir.new_in("/tmp", "vs")`).
- Keep `blood lint --dead` at **0 dead definitions**, and audit its `"only tests use it"` list so test-only wrappers without a real consumer use case are deleted rather than kept alive by self-justifying unit tests.

## Docs Sync

When changing public APIs, CLI flags, architecture, or roadmap items:
- Update the linked GitHub Issue/PR (`Closes #<n>`); keep [ROADMAP.md](file:///Users/klausle/workspace/vein/ROADMAP.md) aligned at the milestone level (no duplicate live checkboxes).
- Update [docs/DECISIONS.md](file:///Users/klausle/workspace/vein/docs/DECISIONS.md) for any new/superseded architectural decision (`docs/PHILOSOPHY.md` if principles change).
- Update [README.md](file:///Users/klausle/workspace/vein/README.md) (packages/CLI), [PLAN.md](file:///Users/klausle/workspace/vein/PLAN.md) (architecture/risks), and [skills/vein/SKILL.md](file:///Users/klausle/workspace/vein/skills/vein/SKILL.md) (`<= 250` lines).
