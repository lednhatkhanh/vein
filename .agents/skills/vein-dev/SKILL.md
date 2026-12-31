---
name: vein-dev
description: Contribute to the Vein framework itself — add agent-first APIs/packages, fix bugs with regression tests, write meaningful Vein tests, manage generated artifacts, and run finish gates.
---

# Vein Framework Contributor Runbook

Use this skill when modifying `pkg/vein/*`, `cmd/vein-cli/`, or `examples/*`. For *consuming* Vein in an app, see `skills/vein/SKILL.md`.

## Before Designing or Editing

1. Walk through the **mandatory 10-point pre-change checklist** in `docs/PHILOSOPHY.md` — optimize for **coding agents #1, humans #2** (`ADR-019`: explicit inside `pkg/vein/*`, low-ceremony & statically inspectable `needs`/`fails` outside, one canonical API per task, zero hidden magic or dead `v0.2+` placeholders).
2. Check settled ADRs in `docs/DECISIONS.md` (`ADR-001`–`ADR-026`; record a new ADR or mark an old one superseded/refined if changing a settled decision).
3. Check the linked GitHub Issue (`gh issue view <n>`) and `.agents/workflow.md` — for `needs-spec` features, run the EGM flow (`/egm-brainstorm` -> `/egm-draft` -> `/egm-review` -> `/egm-resolve`) in `docs/designs/` first. Never create shadow `TODO.md` files.

## Adding or Simplifying an API

1. Inspect existing signatures first: `blood map --sig 'vein.<pkg>.*'`. Delete superseded/duplicate aliases immediately (`ADR-001`, `ADR-019`) so `blood map --sig` stays compact for agents.
2. Verify Blood `std`/`pkg/*` reuse and normative RFC/OpenAPI `3.2.0`/JSON Schema/OTel/CRI/RFC 6455/SSE spec compliance (`ADR-015`, `ADR-017`).
3. Respect capability ceilings in `package.blood` (`vein.core` stays `caps: []` and `deps: []`; `vein-cli` depends only on `vein.core`; zero SQL/Redis deps in `vein.*`). List each transitive grant in `workspace.blood` **once**.
4. Follow `blood-lint.json` `{"lexicon": true}`: `pub` on exports, `priv` on internals, no package stutter, `Error` not `*Err`, spell out `Options`/`Config`/`Context`.
5. Release every linear/shared handle (`RealtimeHandle`, `LifecycleHandle`, `WsSender`, `WsHub`, `AsyncWriter`/`AsyncDrain`, `QueryCache`, `MemoryCollector`, `Shared<Mutex<T>>`) deterministically (`Shared.release_mutex_with` when mutex-wrapped).
6. Add meaningful contract + error-path tests so `blood lint --dead` remains at `0` dead definitions.

## Fixing a Bug

1. Write a failing regression test first in the matching `*_tests.blood` file.
2. Keep a single source of truth (e.g., `vein.core.openapi_json` shared by `vein.http` and `vein-cli`, `routes_from_registry` matching `Registry`, single-sourced `templates/production-proxy/`).
3. If `examples/*` registry/OpenAPI outputs are affected, run `./scripts/regen.sh`.
4. Verify with `./scripts/check.sh fast <target>`, then `./scripts/check.sh`.

## Writing Meaningful Tests

| Package | Preferred Test Setup |
|---|---|
| `vein.core` | Pure tests + `verify.property`; avoid `str.clear()` (demotes pure tests to `HostEffectful`). |
| `vein.config` | `Env.Test` + `MemFs`; test `VEIN_ENV` profile precedence, all-errors-at-once validation, `NonEmptySecret` redaction, and `explain_sources`. |
| `vein.log` | `Clock.Fixed` + `new_sink_state()` / `new_async_sink()` + `log.Ring.Buffer` (`Stdio.Capture`); test priority drops, ANSI/C1/UTF-8/secret/`QUERY` redaction, and `<= 14 KiB` CRI truncation. |
| `vein.trace` | `Clock.Test` + `Tracer.Memory` / `Tracer.Batch` + `http.Client.Stub`; test `otel.Baggage`, probe unsampling, and bounded `flush_traces_bounded` (Stage 5a before Stage 5b `AsyncDrain`). |
| `vein.http` | Socket-free `CompiledRoutes`/`AdapterExchangeCompiled` + live ephemeral TCP (`port: 0`) & `/tmp` Unix sockets (`TempDir.new_in("/tmp", "vs")`) with `Signals.Test` for HTTP, `QUERY`, SSE (`SseHub`), WebSockets (`WsHub`, `1002`/`1007`/`1009`/`1001` drain), and graceful shutdown. |
| `vein.test` | `Harness` + `with_app` (`TestExchange` runs both `Inline` & `Worker` lanes) + loopback `open_sse_*` / `connect_ws_*` (`realtime.blood`). |
| `vein-cli` | `MemFs` + `Stdio.Capture` + `Env.Test` + `Clock.Fixed`; keep `doctor --strict` free of heuristic false positives (`doctor.blood` uses exact repo-relative self-exclusions). |
| `examples/*` | `notes-api` (`Harness` + `with_app` + `QueryCache` + `Client.Stub`), `realtime-chat` (loopback TCP SSE `GET`/`QUERY` + WS `WsHub` fan-out + `SIGTERM` `1001` drain), and `tasks-api` (`sql.sqlite` `shareable service` + `ProxyAuth` scopes + `QueryCache` + OpenAPI `{id}`/`query_params`). |

## Finish Gate & PR Workflow

Run `./scripts/check.sh` (`fmt-check.sh`, `blood --json check`, `blood lint`, `blood lint --dead`, `blood test`, builds `vein-cli`/`notes-api`/`realtime-chat`/`tasks-api`/`auth-api`/`vein-docs` + `--export-static` smoke check, `vein doctor --strict --json`, `package.lock` hermeticity, and OpenAPI/registry drift checks) and `./scripts/security-check.sh [pr|deep]` (`--asan`, `--ubsan`, VM `--fuzz` on `pkg/vein/http`, `pkg/vein/log`, `pkg/vein/auth`, `pkg/vein/config`, and `pkg/vein/trace`, plus `--tsan` and `--release` in `deep`). Before opening a PR, invoke the read-only `vein-reviewer` subagent (`.agents/agents/vein-reviewer.md`) on `git diff main...HEAD`, then follow `.agents/skills/vein-workflow/SKILL.md` to open a PR with `Closes #<n>`. Keep `skills/vein/SKILL.md` `<= 250` lines.
