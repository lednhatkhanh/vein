---
name: vein-dev
description: Contribute to the Vein framework itself — add APIs/packages, fix bugs with regression tests, write meaningful Vein tests, manage generated artifacts, and run finish gates.
---

# Vein Framework Contributor Runbook

Use this skill when modifying `pkg/vein/*`, `cmd/vein-cli/`, or `examples/notes-api/`. For *consuming* Vein in an app, see `skills/vein/SKILL.md`.

## Before Designing or Editing

1. Walk through the **mandatory 9-point pre-change checklist** in `docs/PHILOSOPHY.md`.
2. Check settled ADRs in `docs/DECISIONS.md` (record a new ADR or supersede an old one if changing a settled decision).
3. Check `ROADMAP.md` (`## Current Status` and active task ID) — it is the **official roadmap & execution tracker** (never create shadow `TODO.md` files).

## Adding an API or Package

1. Inspect existing signatures first: `blood map --sig 'vein.<pkg>.*'`.
2. Verify Blood `std`/`pkg/*` reuse and normative RFC/OpenAPI/JSON Schema/OTel/CRI spec compliance (`ADR-015`).
3. Respect capability ceilings in `package.blood` (`vein.core` stays `caps: []` and `deps: []`). Add any new transitive grant to `workspace.blood` **once** (duplicates are rejected).
4. Follow `blood-lint.json` `{"lexicon": true}`: `pub` on exports, `priv` on internals, no package stutter, `Error` not `*Err`, spell out `Options`/`Config`/`Context`.
5. Add a meaningful test exercising the new contract (and error paths) so `blood lint --dead` remains at 0 dead definitions.

## Fixing a Bug

1. Write a failing regression test first in the matching `*_tests.blood` file.
2. Keep a single source of truth in library code (e.g., `vein.core.openapi_json` shared by `vein.http` and `vein-cli`); never duplicate parsers or renderers in `cmd/vein-cli/`.
3. If `examples/notes-api` outputs are affected, run `./scripts/regen.sh`.
4. Verify with `./scripts/check.sh fast <target>`, then `./scripts/check.sh`.

## Writing Meaningful Tests

| Package | Preferred Test Setup |
|---|---|
| `vein.core` | Pure tests + `verify.property`; avoid `str.clear()` (demotes pure tests to `HostEffectful`). |
| `vein.log` | `Clock.Fixed` + `new_sink_state()` + `log.Ring.Buffer` (or `Stdio.Capture` for `Sink`); test ANSI/C1/UTF-8/secret/`QUERY` redaction, non-finite floats, spans, and CRI truncation. |
| `vein.trace` | `Clock.Test` + `Tracer.Memory` + `http.Client.Stub` (incl. `StubRoute.err`); test `otel.Baggage`/`parse_tracestate`; release `MemoryCollector` and `Shared` mutexes via `defer`. |
| `vein.http` | `Clock.Test`, `Random.Fixed`, `CompiledRoutes`, `AdapterExchangeCompiled`/`AdapterWorkerCompiled` + `http.TestServer`, `Signals.Test`, `TempDir.new_in("/tmp", "vs")`, `std.json.Cursor` parsing on OpenAPI/Problem Details. |
| `vein.test` | `Harness` + `with_app` + `TestExchange` (dispatches both `Inline` and `Worker` lanes); test negative assertion paths and `ServerLifecycle` readiness. |
| `vein-cli` | `MemFs()` + `Stdio.Capture` + `Env.Test` + `Clock.Fixed`; name fixture files distinctly (`doctor.blood` uses exact repo-relative self-exclusions). |
| `notes-api` | `Harness` + `with_app` + `app.query_json` + `http.Client.Stub`; release `QueryCache`, `NotesState`, and `HandleMapState` via `defer`. |

## Finish Gate & Troubleshooting

Run `./scripts/check.sh`. It runs in order:

1. `./scripts/fmt-check.sh` — fixes: `./scripts/fmt-check.sh --fix` (JSON duplicate keys must be fixed in code).
2. `blood --json check` — typecheck & ownership.
3. `blood lint` — style, lexicon, `needless_clone`, `unused_needs`, `empty_catch_swallow`, `silent_try_discard`.
4. `blood lint --dead` — must report 0 dead definitions.
5. `blood test` — all workspace tests.
6. Build `vein-cli` & `notes-api`, run `vein doctor --strict --json`, and verify zero drift on `examples/notes-api/{registry.json,openapi.json}` (including `--export-openapi`).

After `./scripts/check.sh` passes, update `ROADMAP.md` (`## Current Status`, Milestone Summary progress, and task checkboxes), update `README.md` if user-facing packages/CLI changed, and add/update an ADR in `docs/DECISIONS.md` if an architectural decision changed.
