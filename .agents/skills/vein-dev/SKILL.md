---
name: vein-dev
description: Contribute to the Vein framework itself — add APIs/packages, fix bugs with regression tests, write meaningful Vein tests, manage generated artifacts, and run finish gates.
---

# Vein Framework Contributor Runbook

Use this skill when modifying `pkg/vein/*`, `cmd/vein-cli/`, or `examples/notes-api/`. For *consuming* Vein in an app, see `skills/vein/SKILL.md`.

## Adding an API or Package

1. Inspect existing signatures first: `blood map --sig 'vein.<pkg>.*'`.
2. Respect capability ceilings in `package.blood` (`vein.core` stays `caps: []` and `deps: []`). Add any new transitive grant to `workspace.blood` **once** (duplicates are rejected).
3. Follow `blood-lint.json` `{"lexicon": true}`: `pub` on exports, `priv` on internals, no package stutter, `Error` not `*Err`, spell out `Options`/`Config`/`Context`.
4. Add a meaningful test exercising the new contract (and error paths) so `blood lint --dead` remains at 0 dead definitions.

## Fixing a Bug

1. Write a failing regression test first in the matching `*_tests.blood` file.
2. Check whether the logic is duplicated between library and CLI (e.g., `pkg/vein/http/openapi.blood` and `cmd/vein-cli/openapi.blood`). Fix both.
3. If `examples/notes-api` outputs are affected, run `./scripts/regen.sh`.
4. Verify with `./scripts/check.sh fast <target>`, then `./scripts/check.sh`.

## Writing Meaningful Tests

| Package | Preferred Test Setup |
|---|---|
| `vein.core` | Pure tests + `verify.property`; avoid `str.clear()` (demotes pure tests to `HostEffectful`). |
| `vein.log` | `Clock.Fixed` + `log.Ring.Buffer` (or `Stdio.Capture` for `Sink`); test ANSI/secret/QUERY redaction and CRI truncation. |
| `vein.trace` | `Clock.Test` + `Tracer.Memory` + `http.Client.Stub` (incl. `StubRoute.err`); release `MemoryCollector` and `Shared` mutexes via `defer`. |
| `vein.http` | `Clock.Test`, `Random.Fixed`, `AdapterExchange` + `http.TestServer`, `std.json.Cursor` parsing on OpenAPI/Problem Details. |
| `vein.test` | `Harness` + `with_app` + `TestExchange` (dispatches both `Inline` and `Worker` lanes); test negative assertion paths. |
| `vein-cli` | `MemFs()` + `Stdio.Capture` + `Env.Test` + `Clock.Fixed`; name fixture files distinctly (note `doctor.blood` skips `cli_tests.blood` by name). |
| `notes-api` | `Harness` + `with_app` + `app.query_json` + `http.Client.Stub`; release `QueryCache`, `NotesState`, and `HandleMapState` via `defer`. |

## Finish Gate & Troubleshooting

Run `./scripts/check.sh`. It runs in order:

1. `./scripts/fmt-check.sh` — fixes: `./scripts/fmt-check.sh --fix` (JSON duplicate keys must be fixed in code).
2. `blood --json check` — typecheck & ownership.
3. `blood lint` — style, lexicon, `needless_clone`, `unused_needs`, `empty_catch_swallow`, `silent_try_discard`.
4. `blood lint --dead` — must report 0 dead definitions.
5. `blood test` — all workspace tests.
6. Build `vein-cli` & `notes-api`, run `vein doctor --strict --json`, and verify zero drift on `examples/notes-api/{registry.json,generated_wrappers.blood,openapi.json}`.
