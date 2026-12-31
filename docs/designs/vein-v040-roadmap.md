# Vein v0.4.0 — Blood 0.0.28 Upgrade, Security Boundary Update & Stopgap Retirement

*   **Author:** Khanh Le (@lednhatkhanh)
*   **Status:** Accepted
*   **Date:** 2026-12-30
*   **Linked Milestone / Issues:** `v0.4.0 — Blood 0.0.28 Upgrade, ADR-026 Security Boundary, Stopgap Retirement & gRPC` (`#69`, `#70`, `#71`, `#72` — Track 1 of `v0.4.0`; `vein.grpc` `#2`–`#4` follows before any `v0.4.0` release is cut)

--------------------------------------------------------------------------------

## Overview

Vein `v0.3.0` is pinned to Blood `0.0.26` (`#26b18274`, store vintage `#33f2e756`) across 7 library packages (`vein.core`, `vein.config`, `vein.log`, `vein.trace`, `vein.http`, `vein.auth`, `vein.test`), `cmd/vein-cli`, 4 reference examples, `benchmarks/vein`, and `site/`. Blood `0.0.27` and `0.0.28` (`#43475fb3`, store vintage `#b6a0044a`) introduce three major changes that affect Vein:

*   Transitive capability propagation: `tls.Tls` is now required by `http.{Duplex,Socket,WsConn,Client}`, `grpc.*`, `otel.grpc.*`, `redis.*`, and `sql.pg.*`; `crypto.Crypto` is now required by `pkg/jwt`, `pg`, and `sql.pg`.
*   Manifest, compiler, and lint tightenings: mandatory `Grant.source`, `sql.sqlite` `.Random`, `otel.Locality`, `otel.resource_from_env()` merging `Resource.standard()`, Blood `0.0.27`'s `fork`/`scope` `service_wiring` rule (rejecting `fork` calls that reference stateful or cleanup-bearing layers provided inside the same `scope`), and expanded `blood lint` checks (`unwired_export` on entry packages, `banned_knob_name` on `priv` items/services/traits).
*   Upstream library additions: native `http.FileOptions.dotfiles` policy (default `.Forbid`) and `(early)` (Blood's unstable package tag) unaudited AWS-LC FFI packages (`crypto.awslc`, `tls.awslc`) replacing removed OpenSSL bindings.

This design scopes Vein `v0.4.0` around four objectives executed across **5 sequential slices** (`Slice 0` through `Slice 4`):

1.  **Move directly from Blood `0.0.26` to Blood `0.0.28` with zero backward-compatibility shims ([`ADR-001`](../DECISIONS.md#adr-001-track-latest-blood--zero-backward-compatibility)):** Update workspace manifests, `package.lock`, `.github/actions/setup-blood/action.yml`, `vein new` scaffolds, `scripts/check.sh`, `site/`, and docs together. Fix the silent `build_resource_from_env` telemetry regression caused by Blood `0.0.27`'s `Resource.standard()` merge, migrate `parent_is_remote` to `parent_locality: otel.Locality`, wire `sql.sqlite` `.Random`, and resolve `0.0.27`/`0.0.28` `blood lint` findings.
2.  **Update Vein's security boundary (`ADR-026`) and harden `vein doctor --strict`:** Accommodate Blood `0.0.27`'s `tls.Tls` and `crypto.Crypto` propagation without weakening external TLS termination ([`ADR-009`](../DECISIONS.md#adr-009-external-tls-termination--surgical-unaudited-crypto-ban)) or forcing `tls` boilerplate onto plaintext apps. Pending Slice 0 Probe 1, absorb `provide { tls.Disabled }` inside `pkg/vein/http`, thread `needs { crypto.Crypto }` publicly on `pkg/vein/auth/jwt.blood` (keeping `password.blood` on `std.crypto.argon2id`, refining [`ADR-023`](../DECISIONS.md#adr-023-pluggable-core-auth-seams--quarantined-pre-audit-veinauth)), replace `vein doctor --strict` substring denylists with stateless lexical allowlists plus uniform `grants:` checks on `workspace.blood` and `package.blood`, and hard-ban `(early)` unaudited FFI `crypto.awslc` and `tls.awslc`.
3.  **Retire upstream-fixed stopgaps and obsolete workarounds after Slice 0 probes ([`ADR-024`](../DECISIONS.md#adr-024-v020-four-layer-boundary-value-adding-wrapper-rule--opt-in-otlp), [`ADR-025`](../DECISIONS.md#adr-025-v030-blood-0026-upgrade-wait-for-upstream-governance-unified-decoding--core-httpopenapi-fixes)):** Delete `has_dotfile_segment` and the redundant `vein.http.serve_static` wrapper if Probe 3 confirms Blood `0.0.28`'s `http.serve_file` (`FileOptions.dotfiles: .Forbid`) covers all dotfile/encoding/symlink cases. Retire `build_otlp_config_from_env` if Probe 4 confirms upstream rejects empty/whitespace endpoints. Reject `https://` OTLP endpoints upfront at `ServiceRuntime.init` and, pending Probe 4, restore total-timeout-bounded steady-state OTLP retries while preserving bounded Stage 5a (the OTLP trace-flush stage in Vein's 5-stage graceful shutdown) flushing.
4.  **Maintain Wait-for-Upstream discipline (`ADR-025`):** Defer major new feature tracks (`vein.grpc`, `vein.gql`, multi-replica Redis) and all `(early)` Blood packages (`mcp.http`, `otel.http.LogSink`, `pkg/metrics`, `pkg/ratelimit`, `pkg/redis`, `crypto.awslc`, `tls.awslc`) so `v0.4.0` remains narrow and free of speculative Layer 2 wrappers.

### Domain & Runtime Terms

| Term | Status | Definition |
| --- | --- | --- |
| `tls.Tls` / `tls.Disabled` | changed (Blood `0.0.27`) | Blood's swappable TLS service interface and its fail-closed, zero-crypto layer (`tls.Disabled`) that refuses TLS handshakes with `tls.Error.Disabled`. Required in `needs` by `http.{Duplex,Socket,WsConn,Client}`, `grpc.*`, `otel.grpc.*`, `redis.*`, and `sql.pg.*`. |
| `http.Tls` / `http.TlsNone` | existing (Blood `0.0.26`) | Legacy `pkg/http` TLS service and disabled layer still used by `http.HttpStream` SSE helpers in `vein.test` (probed in Slice 0 to confirm retention in Blood `0.0.28`). |
| `crypto.Crypto` / `crypto.Unaudited` | changed (Blood `0.0.27`) | Blood's swappable crypto service interface and its pure-Blood, zero-FFI pre-audit layer (`crypto.Unaudited`). Required in `needs` by `pkg/jwt`, `pg`, and `sql.pg`. |
| `crypto.awslc` / `tls.awslc` | added (Blood `0.0.28`) | `(early)` unaudited AWS-LC FFI packages replacing removed `crypto.openssl`/`tls.openssl`. Backed by remote static C archives downloaded from `anoma.ly` on build/test and unsupported on `linux-*-musl`. Hard-banned in Vein `v0.4.0`. |
| `Grant.source` | changed (Blood `0.0.27`) | Mandatory `.Blood` or `.Git { url, path? }` field on every root `Grant` entry in `workspace.blood` and standalone `package.blood`. Blood also forbids declaring both a direct `Dep` and a `Grant` for the same package. |
| `otel.Locality` | changed (Blood `0.0.27`) | Enum (`Unknown`, `Local`, `Remote`) replacing `parent_is_remote: bool` on `otel.Span` and `otel.SpanData`. |
| `otel.Resource.standard()` | changed (Blood `0.0.27`) | Default OTel resource attributes (`service.name="unknown_service"`, `telemetry.sdk.{name,language,version}`) now merged beneath `otel.resource_from_env()`. |
| `otel.USER_AGENT` | added (Blood `0.0.28`) | Default `User-Agent: OTel-OTLP-Exporter-blood/0.0.28` header sent automatically by `otel.http` when no caller header is present. |
| `http.DotfilePolicy` | added (Blood `0.0.27`) | Enum (`Forbid`, `WellKnown`, `Allow`) on `http.FileOptions.dotfiles` (default `.Forbid`), making `http.open_static_file` and `http.serve_file` reject dot-prefixed segments beneath root by default. |
| `pre_audit_vein_auth` | existing (`ADR-023`) | Non-fatal advisory warning (exit `0` under `vein doctor --strict`) emitted on manifests depending on opt-in pre-audit `vein.auth`. |
| `pre_audit_blood_crypto` | proposed (`ADR-026`) | Non-fatal advisory warning (exit `0` under `vein doctor --strict`) emitted once per non-core `package.blood` manifest declaring exact `Dep { name: "crypto" }` (such as consumers of `vein.auth`, `sql.pg`, or `pg`). |

## The Problem

Vein `v0.3.0` faces six concrete breakage, security, and telemetry defects on Blood `0.0.28`:

1.  **Broken build, lockfile, CI, and offline smoke tests on Blood `0.0.28`:** Default checkouts on Blood `0.0.28` fail compilation and `blood pkg lock`. `workspace.blood`, `cmd/vein-cli/scaffold.blood`, and `scripts/check.sh`'s `demo-ws` (temporary offline smoke workspace) omit required `Grant.source` fields; `.github/actions/setup-blood/action.yml` rejects any version other than `0.0.26`; `sql.sqlite` gained `.Random` in `caps` and `needs` across `examples/tasks-api` and `examples/auth-api`; `otel.Span.parent_is_remote` was replaced by `parent_locality: otel.Locality` across 9 test sites; and Blood `0.0.27`/`0.0.28` expanded `blood lint` (`unwired_export` on entry packages with `main`/`entry`, and `banned_knob_name` flagging `Ctx`/`Ctrl`/`Err`/`Opts`/`Cfg` on `priv` types, services, and traits).
2.  **Transitive `tls.Tls` propagation affects plaintext consumer APIs:** Blood `0.0.27` added `needs { tls.Tls }` to `http.Duplex.*` (used by `pkg/vein/http/ws.blood` inside `run_ws_session`), `http.Socket.*`, `http.WsConn.*`, and `http.Client.*`. Propagating `needs { tls.Tls }` outward through `ServiceRuntime.serve()` would force every ordinary plaintext Vein app (`vein new`, examples, `site/`, `benchmarks/vein`) to declare `Dep { name: "tls" }` and wire `provide { tls.Disabled }` in `main.blood`.
3.  **Security boundary collision and denylist bypasses in `vein doctor --strict`:** `cmd/vein-cli/doctor.blood` currently hard-bans `"tls"`, `"crypto"`, and `"crypto.Unaudited"`, which breaks `vein.http`, `vein.test`, `vein.auth`, `examples/auth-api`, and any Layer 3 `sql.pg` app on Blood `0.0.28`. Relaxing the manifest ban under the existing substring denylist opens bypasses (`Dep { name: "tls", rename: "t" }`, `Dep { name: "http", rename: "h" }`, direct calls to `tls.Client`/`tls.Server`/`tls.ServerKey.expose_secret`, custom `layer` implementations of `tls.Tls` or `crypto.Crypto`, and unaudited transitive FFI grants in `workspace.blood` and standalone `package.blood`). The denylist also omits Blood `0.0.28`'s new `crypto.awslc`/`tls.awslc` packages and retains 5 removed `0.0.26` patterns (`3` removed `http`/`tls` patterns plus `2` removed `openssl` patterns).
4.  **Silent `unknown_service` telemetry regression in `vein.trace`:** Blood `0.0.27` changed `otel.resource_from_env()` to merge over `Resource.standard()`, which always populates `service.name="unknown_service"`. Existing `pkg/vein/trace/batch.blood` (`build_resource_from_env`) treats `"unknown_service"` as a configured service name and silently ignores `fallback_service_name`, while `pkg/vein/trace/trace_tests.blood` only checks attribute-key presence and passes falsely.
5.  **Redundant `serve_static` stopgap creates a 404-format oracle and blocks `/.well-known/`:** `pkg/vein/http/extract.blood`'s `has_dotfile_segment` stopgap fails dotfiles with `vein.core.not_found` (`RFC 9457 JSON` `404` + `error_code="not_found"`) while non-existent regular files return plain `http.serve_file` `404` (`error_code=""`). It also blocks callers from opting into Blood `0.0.27`'s `http.FileOptions { dotfiles: .WellKnown }`. Once upstream `http.serve_file` enforces `.Forbid` by default, `vein.http.serve_static` has zero remaining `fail` sites or Layer 2 value under `ADR-024`.
6.  **Obsolete steady-state OTLP retry clamping and unvalidated `https://` OTLP endpoints:** `pkg/vein/http/runtime.blood` forces `max_retries = 0u32` during steady-state OTLP export because Blood `0.0.26`'s timeout applied per attempt (Blood `0.0.27` changed `otel.http.Config.timeout` to cap total export duration across retries with full jitter, to be verified in Probe 4). Meanwhile, `ServiceRuntime.init` fails fast on `grpc://`, userinfo, and empty OTLP endpoints, yet lets `https://` — which cannot succeed under `tls.Disabled` — start the exporter loop and fail repeatedly at runtime.

## Goals

*   **`Slice 0` — Empirical Blood `0.0.28` spike:** Run Probes 1–6 against Blood `0.0.28` and record every result in [`docs/spike-notes.md`](../spike-notes.md) before finalizing Slices 1–2.
*   **`Slice 1` — Atomic Blood `0.0.28` baseline + `ADR-026` doctor/scaffold/CI parity:** Ship one atomic PR so `./scripts/check.sh` passes at merge:
    *   Upgrade `workspace.blood`, `package.lock` (zero `awslc`/`allow_ffi` entries), `.github/actions/setup-blood/action.yml` (verified 3-platform SHA-256s), and affected `package.blood` manifests directly to Blood `0.0.28`.
    *   Absorb `provide { tls.Disabled }` inside `pkg/vein/http/ws.blood` (pending Probe 1) so `ServiceRuntime.serve()` stays `tls`-free; thread `needs { crypto.Crypto }` publicly on `pkg/vein/auth/jwt.blood` (keeping `password.blood` on `std.crypto.argon2id`).
    *   Add `std.sys.Random` across `sql.sqlite` manifests and store functions/layers, migrate all 9 `parent_is_remote` sites to `parent_locality: otel.Locality`, fix `build_resource_from_env` with exact-value tests, and resolve all `0.0.27`/`0.0.28` `blood lint` findings.
    *   Update `cmd/vein-cli/doctor.blood` (`ADR-026` stateless lexical allowlists, `grants:` checks on `workspace.blood` and `package.blood`, `rename:` bans on `tls`/`crypto`/`http`, AWS-LC hard-ban messages, and once-per-manifest `pre_audit_blood_crypto` advisories), `cmd/vein-cli/scaffold.blood`, `scripts/check.sh` (including `awslc`/`allow_ffi` lockfile check and `demo-ws`), and `cmd/vein-cli/cli_tests.blood`.
*   **`Slice 2` — Stopgap/wrapper retirement and OTLP updates:**
    *   Contingent on Probe 3, delete `has_dotfile_segment` and `vein.http.serve_static` (calling `http.serve_file` directly at `site/app.blood` while preserving `Cache-Control` `FileOptions`).
    *   Fail fast on `https://` OTLP endpoints at `ServiceRuntime.init`; contingent on Probe 4, retire `build_otlp_config_from_env` if upstream rejects empty/whitespace endpoints and restore steady-state OTLP retries capped at `otlp_shutdown_timeout_ms / 2` on the background channel while keeping `rt.otlp_config` at full `otlp_shutdown_timeout_ms` (and `max_retries = 0u32`) for Stage 5a `flush_traces_bounded`.
    *   Update [`docs/upstream-blood.md`](../upstream-blood.md) Sections 1.1, 1.2, 1.4, 2.1, and 4.
*   **`Slice 3` — `ADR-026`, docs/guides/`site/` sync & finish gates:** Record `ADR-026` in [`docs/DECISIONS.md`](../DECISIONS.md) (updating Summary Index cross-links on `ADR-001`, `ADR-009`, `ADR-023`, `ADR-024`, `ADR-025`); deduplicate symbol lists in [`docs/PHILOSOPHY.md`](../PHILOSOPHY.md) §3 and `AGENTS.md`; sync `SECURITY.md`, `PLAN.md`, `README.md`, `ROADMAP.md`, `skills/vein/SKILL.md` (`<= 250` lines), `cmd/vein-cli/guide.blood`, `.agents/`, `.github/ISSUE_TEMPLATE/bug.yml`, and `site/` + `site_tests.blood` (Blood `0.0.28` / `ADR-026` / `http.serve_file`); pass `./scripts/regen.sh`, `./scripts/check.sh`, and `./scripts/security-check.sh pr`.
*   **`Slice 4` — Release-prep PR & tag (`v0.4.0`, deferred until after `vein.grpc` `#2`–`#4` lands):** Update `VEIN_VERSION` to `"0.4.0"`, update `CHANGELOG.md`, `ROADMAP.md`, `cli_tests.blood`, and all `site/` `v0.3.0 -> v0.4.0` release strings (`site/{layout,pages,home_view,site_tests}.blood`, `site/content/{index,quickstart,upgrading,packages,guides,cli-testing,agent-setup}.md`), run `./scripts/security-check.sh deep` on the Slice 4 `release/v0.4.0` PR before merging, and cut tag `v0.4.0`.

## Non-Goals

*   **Major new feature tracks:** `vein.grpc` (`M4.1`, `#2`–`#4`), `vein.gql` (`M4.2`, `#5`–`#9`), multi-replica Redis (`#10`), and `vein.mcp` over `(early)` `mcp.http` (see [Alternative A](#alternative-a-bundling-veingrpc-m41-or-an-opt-in-veinmcp-adapter-into-v040)).
*   **In-process TLS termination and AWS-LC FFI adoption (`tls.awslc`, `crypto.awslc`, `tls.Unaudited`, `http.tls`, `http.h3`, `quic`):** Deferred until Blood completes external crypto/TLS audits and supports musl and offline builds (see [Alternative B](#alternative-b-adopting-cryptoawslc--tlsawslc-or-allowing-opt-in-behind-a-warning)).
*   **Wrapping `(early)` Blood packages (`otel.http.LogSink`, `pkg/metrics`, `pkg/ratelimit`, `pkg/redis`, `pkg/mcp.*`):** Deferred under `ADR-025`'s Wait-for-Upstream rule.
*   **Layer 2 workarounds for unshipped Blood primitives:** `http.BodyPlan.Spool`/`Pipe` multipart uploads, raw multi-value `http.Request` header lookup (`pkg/vein/http/headers.blood` stays as an active `STOP-GAP(blood)`), and `blood fmt` (`scripts/fmt-check.sh` stays active).
*   **Cross-file workspace dependency resolution in `vein doctor`, encapsulating `crypto.Unaudited` inside `vein.auth`, or migrating `password.blood` onto `crypto.Crypto`:** Excluded to preserve inspectable `needs`, avoid breaking password/session-only callers, and keep `doctor.blood` stateless (see [Alternative D](#alternative-d-encapsulating-provide--cryptounaudited--internally-inside-pkgveinauthjwtblood), [Alternative E](#alternative-e-migrating-pkgveinauthpasswordblood-from-stdcryptoargon2id-to-needs--cryptocrypto-), and [Alternative F](#alternative-f-cross-file-packageworkspace-dependency-resolution-in-cmdvein-clidoctorblood)).

## Open Questions

Six empirical Blood `0.0.28` probes run in **Slice 0** (recorded in [`docs/spike-notes.md`](../spike-notes.md)) before finalizing Slices 1–2:

*   **Probe 1 (`tls.Tls` caps, `fork` compatibility, standalone `Package` `Grant`s & `http.TlsNone`):**
    *   Does `Dep { name: "tls", source: .Blood }` with `caps: []` compile when referencing only `tls.Tls`/`tls.Disabled`, or does Blood `0.0.28` require `caps: [.Fs]`?
    *   Does `provide { tls.Disabled }` inside `run_ws_session` pass Blood `0.0.27`'s `fork` `service_wiring` check, and does `http.DetachedConn.close()` (called from `server.blood` outside `run_ws_session`) require `tls.Tls`?
    *   Do `http.Tls` and `http.TlsNone` remain unchanged in Blood `0.0.28` for `vein.test`'s SSE helpers?
    *   Lock and check a genuine standalone `Package` manifest (outside a workspace, because `scripts/check.sh` strips `grants:` in `demo-ws`) to verify the exact `Grant` list for `scaffold.blood`, root `workspace.blood`, and `demo-ws/workspace.blood` — and check whether `test_deps` triggers the "no `Grant` for a direct dep" rule.
*   **Probe 2 (`crypto.Crypto` exact sites, `shareable`, `std.crypto.argon2id` & VM `--fuzz`):**
    *   Confirm all `pkg/vein/auth` (including `build_signing_key`) and `examples/auth-api` call sites requiring `needs { crypto.Crypto }`, confirm `crypto.Crypto` is a `shareable service` (required by `shareable` `JwtAuth` and `AuthApiDispatcher`), confirm `std.crypto.argon2id` and `std.crypto.sha256` remain unchanged, and confirm `blood test --fuzz 200 --tag fuzz pkg/vein/auth` passes under `--engine vm` with `provide { crypto.Unaudited }`.
*   **Probe 3 (`http.serve_file` dotfile encoding, `path_param` & symlink coverage):**
    *   Against a real temp directory containing `.env`, `.hidden/x`, `.well-known/security.txt`, and a symlink targeting `.env`, verify whether Blood `0.0.28`'s `http.serve_file` (default `http.FileOptions {}`, `dotfiles: .Forbid`) returns `404` for all 7 test paths (`.env`, `.hidden/x`, `./.env`, `%2eenv`, `%2Eenv`, `%252eenv`, `%5c.env`), `a\.env`, `.well-known/x`, and dotfile symlinks across both raw `http.serve_file` and the `path_param<str>` -> `http.serve_file` pipeline. Confirm `FileOptions { dotfiles: .WellKnown }` serves `/.well-known/security.txt` while blocking `.env`.
*   **Probe 4 (`otel.http` empty endpoint, `jitter` `needs`, total timeout, `USER_AGENT` & `resource_from_env`):**
    *   Does `otel.http.Config.from_env(.Traces)` still default explicitly set `""` or `"   "` `OTEL_EXPORTER_OTLP[_TRACES]_ENDPOINT` to `http://127.0.0.1:4318` (deciding whether `pkg/vein/http/otlp.blood`'s guard retires)?
    *   Does `otel.http.Exporter.flush_shared_batch` statically require `std.sys.Random` in `needs`, export at most one batch per call, and bound total duration across retry backoff sleeps via `timeout`?
    *   Do all `http.Client.Stub` tests in `pkg/vein/http/http_tests.blood` pass with Blood `0.0.28`'s automatic `User-Agent: OTel-OTLP-Exporter-blood/0.0.28` header?
    *   How does Blood `0.0.28` `otel.resource_from_env()` handle optional whitespace (OWS, space/tab)-only `OTEL_SERVICE_NAME="   "` (both alone and alongside `OTEL_RESOURCE_ATTRIBUTES="service.name=from-attrs"`), and does `otel.Resource.merge` replace `service.name="unknown_service"` in place without duplicating keys?
*   **Probe 5 (Still-blocked upstream primitives):**
    *   Confirm `http.BodyPlan.Spool` runtime lane and `cli.Attrs.choices` runtime enforcement remain unshipped/informational in Blood `0.0.28` so [`docs/upstream-blood.md`](../upstream-blood.md) stays accurate.
*   **Probe 6 (Full `0.0.28` check/lint/offline-demo sweep & CI archive SHA-256s):**
    *   Capture every `blood check`, `blood lint` (`unwired_export`, `banned_knob_name` across all `site/` and entry files), `blood lint --dead`, ownership-settling (mutated owning locals initialized from borrowed `str` or constants requiring `.clone()`), `@interior_mut` (owned interior-mutable copy rejection), and `demo-ws` `blood pkg lock --offline` diagnostic, and fetch verified Blood `0.0.28` archive SHA-256 checksums for `linux-x86_64`, `linux-arm64`, and `macos-arm64`.

## Critical User Journeys (CUJs)

### CUJ 1: Plaintext Service Author Builds and Runs on Blood `0.0.28` Without `tls` Boilerplate

*   **Given:** A Vein `v0.4.0` workspace (or a standalone project generated by `vein new demo` after Slice 4) running on Blood `0.0.28`, using `ServiceRuntime.serve()` with HTTP, `QUERY`, SSE, and WebSockets behind a Layer 0 (external) reverse proxy.
*   **When:** The developer runs `./scripts/check.sh`, `./scripts/security-check.sh pr`, and starts a plaintext service (`examples/notes-api`, `examples/realtime-chat`, `examples/tasks-api`, or `vein new demo`).
*   **Then:** Pending Probe 1, the consumer's `package.blood` declares no production (`deps`) `"tls"` dependency and `main.blood` requires zero `provide { tls.Disabled }`; `examples/tasks-api` compiles with `sql.sqlite` `.Random`; `blood check`, `blood lint` (`0` findings), `blood lint --dead` (`0` dead definitions), `blood test`, `vein openapi --check`, and the offline `vein new demo` smoke test pass without network fetches. `vein doctor --strict` exits `0` with zero warnings on standalone plaintext projects (`vein new demo`, `notes-api`, `realtime-chat`, `tasks-api`) and exits `0` across the full Vein workspace with only the expected `examples/auth-api` pre-audit advisories.

### CUJ 2: Security Audit Enforces `ADR-026` Across Plaintext, Auth, Postgres, and Banned AWS-LC/TLS Code

*   **Given:** Projects audited by `vein doctor --strict`:
    *   (a) A plaintext app using `tls.Disabled` for outbound `http.Client` or `sql.pg`.
    *   (b) `examples/auth-api` or a Layer 3 `sql.pg` app declaring exact `Dep { name: "crypto" }` + `provide { crypto.Unaudited }`.
    *   (c) A core `pkg/vein/*` package (other than `pkg/vein/auth`) or `cmd/vein-cli` declaring `Dep { name: "crypto" }` or referencing `crypto.Unaudited`.
    *   (d) Any `package.blood`, `workspace.blood` `grants`, or `.blood` source referencing `crypto.awslc`, `tls.awslc`, `tls.Unaudited`, `tls.Server`, a custom `layer` implementing `tls.Tls` or `crypto.Crypto`, `Dep { name: "tls"|"crypto"|"http", rename: ... }`, or `crypto.aes_gcm.*` / `crypto.Crypto.<op>` outside `pkg/vein/auth`.
*   **When:** The operator or CI runs `vein doctor --strict --json`.
*   **Then:** Case (a) passes with exit `0` and zero warnings. Case (b) passes with exit `0` while emitting a single manifest-level non-fatal advisory (`pre_audit_blood_crypto`, alongside `pre_audit_vein_auth` if depending on `vein.auth`, with `severity: "warning"` and message noting `--strict` exits `0`). Cases (c) and (d) fail with exit `2` (`unaudited_dep`, `unaudited_tls`, or `unaudited_crypto`), with `crypto.awslc`/`tls.awslc` diagnostics explaining the `(early)` unaudited FFI/musl/external-TLS rationale and pointing to `tls.Disabled` + Layer 0 proxy (or `crypto.Unaudited`).

### CUJ 3: Operator Traces Services on Blood `0.0.28` Without Silent `unknown_service` Drift or Doomed `https://` Loops

*   **Given:** A Vein `v0.4.0` service using `ServiceRuntime.serve_with_otlp()` with `fallback_service_name = "orders-api"` and `provide { tls.Disabled }`.
*   **When:** The service runs with:
    *   (a) `OTEL_SERVICE_NAME` and `OTEL_RESOURCE_ATTRIBUTES` unset (or OWS-only `OTEL_SERVICE_NAME="   "`).
    *   (b) Explicit `OTEL_RESOURCE_ATTRIBUTES="service.name=from-attrs"`.
    *   (c) Explicit `OTEL_SERVICE_NAME="from-env"`.
    *   (d) A transient collector 503 during steady-state export followed by `SIGTERM` Stage 5a flush.
    *   (e) An operator misconfiguring `OTEL_EXPORTER_OTLP_ENDPOINT="https://collector.internal:4318"`.
*   **Then:** Cases (a), (b), and (c) emit exactly one `service.name` attribute matching `"orders-api"`, `"from-attrs"`, and `"from-env"` respectively while preserving `telemetry.sdk.*` attributes, and span tests verify `parent_locality == .Remote` vs. `.Local`. Case (d) retries transient steady-state errors within `otlp_shutdown_timeout_ms / 2` (pending Probe 4) while Stage 5a flush retains the full `otlp_shutdown_timeout_ms` ceiling with `max_retries = 0u32`. Case (e) fails fast at `ServiceRuntime.init` (exit `1`) with an actionable stderr error noting `tls.Disabled` and advising a local `http://` collector or Layer 0 proxy.

### CUJ 4: Static File Serving Enforces Default Dotfile Blocking Without a 404 Oracle

*   **Given:** `site/` (`vein-docs`) or any Vein service serving static assets directly via Blood `0.0.28`'s `http.serve_file` (after Probe 3 confirms upstream coverage and `has_dotfile_segment` + `vein.http.serve_static` are deleted).
*   **When:** Clients request `.env`, `.hidden/x`, `%2eenv`, `%252eenv`, `%5c.env`, a missing regular file `/missing.txt`, and `/.well-known/security.txt` (both with default `http.FileOptions {}` and with explicit `http.FileOptions { dotfiles: .WellKnown }`).
*   **Then:** Default `http.FileOptions {}` returns uniform `404` responses across all dotfile probes and missing regular files (eliminating the prior JSON-vs-plain `404` oracle), while explicit `FileOptions { dotfiles: .WellKnown }` serves `/.well-known/security.txt` and continues blocking `.env`.

## Technical Plan (Architecture)

Vein `v0.4.0` preserves the four-layer boundary ([`ADR-024`](../DECISIONS.md#adr-024-v020-four-layer-boundary-value-adding-wrapper-rule--opt-in-otlp): Layer 0 external edge proxy, Layer 1 Blood `std`/`pkg/*`, Layer 2 Vein framework, Layer 3 user app), `vein.core` purity (`caps: []`, `deps: []`), `vein.trace`'s 3-capability ceiling (`[.Clock, .Random, .Env]`), `vein-cli`'s `.Process`-free 4-capability ceiling (`[.Fs, .Env, .Stdio, .Clock]`), and zero SQL/Redis dependencies inside `pkg/vein/*` ([`ADR-002`](../DECISIONS.md#adr-002-zero-cap-pure-veincore-bottom-up-dag--sql-free-boundary)).

### Capability Ceilings & DAG Delta

| Package / Manifest | `caps` / `test_caps` / `toolchain` Delta | `deps` / `grants` / DAG Delta |
| --- | --- | --- |
| `vein.core` | Unchanged (`[]` / `[]`) | Unchanged (`[]`) |
| `vein.config` | Unchanged (`[.Env, .Fs]`) | Unchanged |
| `vein.log` | Unchanged (`[.Stdio, .Fs, .Env, .Clock, .Scheduler]`) | Unchanged |
| `vein.trace` | Unchanged (`[.Clock, .Random, .Env]`) | Unchanged; fixes `build_resource_from_env` and migrates test assertions to `otel.Locality` |
| `vein.http` | Unchanged (already declares `.Fs` within 8 caps) | Adds direct `Dep { name: "tls", source: .Blood, caps: [.Fs] }` (narrow to `caps: []` if Probe 1 permits) strictly for internal `provide { tls.Disabled }` inside `ws.blood`; deletes `has_dotfile_segment` and `serve_static` (pending Probe 3) |
| `vein.auth` | Unchanged | Adds direct `Dep { name: "crypto", source: .Blood }` (`caps: []`) for `pkg/jwt`'s `needs { crypto.Crypto }`; `password.blood` stays on `std.crypto.argon2id` |
| `vein.test` | Unchanged (already declares `.Fs` within 8 caps) | Adds direct `Dep { name: "tls", source: .Blood, caps: [.Fs] }` (or `caps: []` per Probe 1) for `http.Socket`/`http.WsConn` helpers |
| `cmd/vein-cli` | Unchanged (`[.Fs, .Env, .Stdio, .Clock]`) | Unchanged (`[vein.core]`) |
| `examples/tasks-api` | Unchanged (already declares `.Random`) | Widens `sql.sqlite` dep `caps` to `[.Clock, .Fs, .Random, .Stdio]`; adds `std.sys.Random` to `needs` on `init_db` and `TaskStore.Sqlite` |
| `examples/auth-api` | Unchanged (already declares `.Random`) | Widens `sql.sqlite` dep `caps` to `[.Clock, .Fs, .Random, .Stdio]`; adds `Dep { name: "crypto", source: .Blood }`; adds `std.sys.Random` to 3 store items and `crypto.Crypto` / outer `provide { crypto.Unaudited }` to `AuthApiDispatcher`, `main.blood`, and tests |
| `examples/realtime-chat` | Unchanged | Adds `Dep { name: "tls", source: .Blood, caps: [.Fs] }` (or `caps: []` per Probe 1) in `test_deps` for `realtime_tests.blood` (`http.WsConn` + `provide { tls.Disabled }`); production `deps` and `main.blood` stay `tls`-free |
| `examples/notes-api`, `site/`, `benchmarks/vein` | Unchanged | Zero `"tls"` or `"crypto"` deps; `site/app.blood` calls `http.serve_file` directly while preserving `Cache-Control` `FileOptions` (pending Probe 3) |
| `workspace.blood` & `scripts/check.sh` (`demo-ws`) | `toolchain: "0.0.28"` | Adds `source: .Blood` to every `Grant`; adds `.Random` to `Grant { via: ["sql.sqlite", "bsqlite"], ... }`; drops `Grant { via: ["http", "tls"], ... }` because `tls` is now a direct workspace dep of `vein.http`/`vein.test` (keeps `Grant { via: ["http", "tls.io"], source: .Blood, caps: [.Fs, .Net] }`) |
| Standalone `cmd/vein-cli/scaffold.blood` & `expected_grants` | `toolchain: "0.0.28"` (`VEIN_VERSION` bumped to `"0.4.0"` in Slice 4) | Adds `source: .Blood` to every `Grant`; aligns `tls` transitive grant (`via: ["vein.http", "tls"]` or `["http", "tls"]`) with Probe 1 output so consumer `package.blood` stays `tls`-free |

### 1. `tls.Tls` Absorption Boundary & Zero-`tls` Plaintext Services

Blood `0.0.27` added `needs { tls.Tls }` to `http.Duplex.*`, `http.Socket.*`, `http.WsConn.*`, and `http.Client.{Live,Host,Reactor}` (while `http.BoundServer.run*` and `http.HttpStream.*` do not require `tls.Tls`). Vein isolates `tls.Tls` at the narrowest plaintext boundaries:

```text
Layer 0 Reverse Proxy (Caddy / Envoy / nginx) — terminates TLS, HTTP/2, HTTP/3
  |  (HTTP/1.1 plaintext over loopback TCP or Unix socket)
  v
ServiceRuntime.serve()  [zero `tls.Tls` in needs; zero `tls` dep in consumer app]
  |
  +-- HTTP / QUERY / SSE  --> http.BoundServer.run* (no `tls.Tls`)
  +-- WebSocket upgrade   --> pkg/vein/http/ws.blood :: run_ws_session (no `fork`)
                                |
                                +-- provide { tls.Disabled } {
                                      http.Duplex.from_detached(...)
                                      WS frame loop & close
                                    }  <-- plaintext seal (pending Probe 1)

Explicit Outbound / Test / DB Callers (provide `tls.Disabled` at composition root):
  - ServiceRuntime.serve_with_otlp()  [caller provides `http.Client` (`http.Client.Host` + `tls.Disabled` in prod, `http.Client.Stub` in tests)]
  - pkg/vein/test/realtime.blood      [WS helpers declare `needs { tls.Tls }`; tests provide `tls.Disabled` alongside `http.TlsNone` for SSE]
  - Layer 3 `sql.pg` / `pg` / `redis` [app provides `tls.Disabled` + Layer 0 DB proxy / sidecar]
```

*   **Inside `pkg/vein/http/ws.blood`:** `run_ws_session` takes a detached plaintext socket (`WsHandover`), creates `http.Duplex.from_detached`, and contains no `fork`. Pending Probe 1 (verifying `fork` `service_wiring` and `http.DetachedConn.close()`), wrapping its body in `provide { tls.Disabled } { ... }` satisfies `http.Duplex.{read,write,close}` internally without leaking `needs { tls.Tls }` into `ServiceRuntime.serve()` or any plaintext app manifest (exact private helpers in Detailed Plan Item 6).
*   **Why `ServiceRuntime.serve_with_otlp()` leaves `tls.Disabled` to the caller:** `serve_with_otlp()` takes `needs { http.Client }` so production callers wire `http.Client.Host` (which requires `tls.Tls`) while deterministic tests inject `http.Client.Stub` without touching the network.
*   **Inside `pkg/vein/test/realtime.blood`:** `connect_ws_tcp`, `connect_ws_unix`, `expect_ws_text`, `expect_ws_binary`, and `expect_ws_closed` add `tls.Tls` to `needs` because callers directly invoke `ws.send_text`/`ws.abort` on the returned `http.WsConn`. Test entrypoints provide `tls.Disabled` alongside `http.TlsNone` (Blood `pkg/http`'s legacy `http.Tls` disabled layer still used by `HttpStream` SSE clients, verified in Probe 1).
*   **Direct-dep vs. `Grant` rule:** Because Blood `0.0.27` rejects declaring both a direct `Dep` and a `Grant` for the same package, root `workspace.blood` and `scripts/check.sh`'s `demo-ws/workspace.blood` drop `Grant { via: ["http", "tls"], ... }` once `vein.http`/`vein.test` depend on `tls` directly, while keeping `Grant { via: ["http", "tls.io"], source: .Blood, caps: [.Fs, .Net] }`. Standalone `vein new` projects do not depend on `tls` directly, so `scaffold.blood` carries the exact standalone `Grant` verified by Probe 1.

### 2. `ADR-026` Three-Tier Security Boundary & Stateless `vein doctor --strict`

`ADR-026` refines `ADR-001`, `ADR-009`, `ADR-023`, `ADR-024`, and `ADR-025` for Blood `0.0.28` using a three-tier enforcement model: **Tier 1 (Clean Allowlist — exit `0`, zero warnings)**, **Tier 2 (Pre-Audit Advisory — exit `0`, warning)**, and **Tier 3 (Hard-Banned — exit `2`)**. `cmd/vein-cli/doctor.blood` replaces substring denylists for `tls.*`/`crypto.*` with stateless lexical allowlists plus uniform target-based `grants:` auditing across both `workspace.blood` and standalone `package.blood`:

```text
vein doctor --strict
  |
  +-- package.blood (`deps` & `test_deps`, parsed per `Dep { ... }` brace block)
  |     |-- `rename:` on `tls` | `crypto` | `http`                 --> Tier 3: EXIT 2 (`unaudited_dep`)
  |     |-- `crypto.awslc` | `tls.awslc`                           --> Tier 3: EXIT 2 (`unaudited_dep`, AWS-LC message)
  |     |-- `tls.*`, `crypto.*`, `http.tls`, `http.h3`, `quic`,
  |     |   `bls`, `kzg`, `merkle`, `secp256k1`                    --> Tier 3: EXIT 2 (`unaudited_dep`)
  |     |-- exact `"jwt"` outside `pkg/vein/auth`                  --> Tier 3: EXIT 2 (`unaudited_dep`)
  |     |-- exact `"crypto"` in core `pkg/vein/*` (not auth) or
  |     |   `cmd/vein-cli`                                         --> Tier 3: EXIT 2 (`unaudited_dep`)
  |     |-- exact `"crypto"` in `pkg/vein/auth`                    --> Tier 1: EXIT 0 (silent)
  |     |-- exact `"crypto"` in non-core package                   --> Tier 2: EXIT 0 (`pre_audit_blood_crypto` warning)
  |     |-- `"vein.auth"` consumer dep                             --> Tier 2: EXIT 0 (`pre_audit_vein_auth` warning)
  |     +-- exact `"tls"`                                          --> Tier 1: EXIT 0 (clean; `.blood` allowlist governs usage)
  |
  +-- workspace.blood AND standalone package.blood (`grants:`, evaluated per `Grant` block on `target = via[last]` + `allow_ffi`)
  |     |-- `crypto.awslc` | `tls.awslc`                           --> Tier 3: EXIT 2 (`unaudited_dep`, AWS-LC message)
  |     |-- other `crypto.*` | `tls.*` (except exact `"tls.io"`),
  |     |   `http.tls`, `http.h3`, `quic`/`quic.*`, `bls`, `kzg`,
  |     |   `merkle`, `secp256k1`, `"jwt"`, core `package.blood`
  |     |   `"crypto"`, or `allow_ffi: true` on any crypto/TLS     --> Tier 3: EXIT 2 (`unaudited_dep`)
  |     +-- non-FFI transitive `"tls"`, `"tls.io"`, or non-core
  |         `"crypto"` (regardless of `via[0]`)                    --> Tier 1: EXIT 0 (supports `http`, `sql.pg`, `grpc`, `redis`)
  |
  +-- *.blood source files (comments, string literals, and char literals stripped once per line)
        |-- `tls.<Ident>` where Ident not in {`Tls`, `Disabled`, `Error`} --> Tier 3: EXIT 2 (`unaudited_tls`; AWS-LC msg for `tls.awslc`)
        |-- custom `layer` implementing `tls.Tls` or `crypto.Crypto`
        |   (exempting `pkg/vein/auth/*_tests.blood` for `crypto.Crypto`) --> Tier 3: EXIT 2 (`unaudited_tls` / `unaudited_crypto`)
        |-- `crypto.awslc.*` | `crypto.openssl.*`                         --> Tier 3: EXIT 2 (`unaudited_crypto`; AWS-LC msg for `crypto.awslc`)
        |-- `crypto.<Ident>` inside `pkg/vein/auth`:
        |     +-- all non-`awslc`/non-`openssl` tokens                    --> Tier 1: EXIT 0 (quarantined)
        |-- `crypto.<Ident>` outside `pkg/vein/auth`:
        |     |-- bare `crypto.Crypto` (not `crypto.Crypto.<op>`)         --> Tier 1: EXIT 0 (service type in `needs`)
        |     |-- `crypto.Error`                                          --> Tier 1: EXIT 0 (passive error type)
        |     |-- `crypto.Unaudited` inside core `pkg/vein/*`/`vein-cli`  --> Tier 3: EXIT 2 (`unaudited_crypto`)
        |     |-- `crypto.Unaudited` in non-core package                  --> Tier 1: EXIT 0 (manifest emits `pre_audit_blood_crypto` once)
        |     +-- any other `crypto.<Ident>` or `crypto.Crypto.<op>`      --> Tier 3: EXIT 2 (`unaudited_crypto`)
        |-- active `pkg/http` TLS hooks (13 hooks in Detailed Plan Item 15) --> Tier 3: EXIT 2 (`unaudited_tls`)
        +-- `std.crypto.*` (except `SipKey`/`Secret`/`SecretBytes`/
            `Wipe`), `Secret.ed25519_*`, `std.hash.Blake3`                --> Tier 3: EXIT 2 (`unaudited_crypto` / `unaudited_blake3`)
```

#### `vein doctor` Rule-to-Code & Severity Mapping

| Rule Category | `code` | Non-`--strict` `severity` | `--strict` `severity` | `--strict` Exit |
| --- | --- | --- | --- | --- |
| Banned dep, `rename:` on `tls`/`crypto`/`http`, banned `grants:` entry (incl. `crypto.awslc`/`tls.awslc` with AWS-LC message) | `unaudited_dep` | `warning` | `error` | `2` |
| Disallowed `tls.<Ident>`, custom `tls.Tls` layer, active `pkg/http` TLS hooks | `unaudited_tls` | `warning` | `error` | `2` |
| Disallowed `crypto.<Ident>`, `crypto.Crypto.<op>`, custom `crypto.Crypto` layer, core `crypto.Unaudited`, raw `std.crypto.*`, `Secret.ed25519_*` | `unaudited_crypto` | `warning` | `error` | `2` |
| `std.hash.Blake3` / `blake3(` | `unaudited_blake3` | `warning` | `error` | `2` |
| Non-core exact `Dep { name: "crypto" }` (emitted once per manifest) | `pre_audit_blood_crypto` | `warning` | `warning` | `0` |
| Consumer `Dep { name: "vein.auth" }` (emitted once per manifest) | `pre_audit_vein_auth` | `warning` | `warning` | `0` |

*   **Shared lexical sanitization & custom-layer tracking:** Each `.blood` line strips single-quoted char literals, double-quoted string literals, and trailing `//` comments once before scanning, and requires non-identifier, non-dot (`prev != '.'`) left boundaries to prevent false positives on `my_tls.foo` or `cfg.tls.enabled`. Custom `layer` implementations of `tls.Tls` or `crypto.Crypto` are caught across single- and multi-line headers via a compact single-file line-state tracker (`in_layer_header` -> `in_layer_services` on `:` -> exit on `needs` or `{`), exempting only `pkg/vein/auth/*_tests.blood` for `: crypto.Crypto` so Slice 1's failing-layer unit test passes `vein doctor --strict` (exact state machine in Detailed Plan Item 15).
*   **Tailored AWS-LC message:** On any `crypto.awslc` or `tls.awslc` hit, `Diagnostic.message` states the exact engineering reason (`(early)` unaudited Blood bindings, remote C FFI static archive download from `anoma.ly`, unsupported on `linux-*-musl`, external TLS termination boundary) and points to `tls.Disabled` + Layer 0 proxy (or `crypto.Unaudited` for `vein.auth`/`sql.pg`).
*   **Retired `0.0.26` patterns & manifest parsing:** Remove all 7 replaced/dead `0.0.26` source patterns (listed in Detailed Plan Item 15), replace substring checks for `"vein.auth"` with parsed `deps`/`test_deps` inspection, and include `(advisory; --strict exits 0)` in `pre_audit_blood_crypto` and `pre_audit_vein_auth` messages.

### 3. `vein.auth` `crypto.Crypto` Surface

*   `pkg/vein/auth/jwt.blood` threads `needs { crypto.Crypto }` across its JWT key-setup, signing, verification, and `JwtAuth` functions/layers (exact symbol list in Detailed Plan Item 7). The new `jwt.Error.Crypto(crypto.Error)` variant maps to `VerifyJwtFailure.Invalid("invalid token")` inside verification (which `JwtAuth` turns into `vein.http.AuthOutcome.Rejected { reason: .InvalidCredentials, ... }`), `vein.core.invalid_input("invalid_jwt_key", ...)` in key setup, and `vein.core.internal("jwt_sign_failed")` in signing, without leaking internal crypto details.
*   `examples/auth-api/app.blood` (`AuthApiDispatcher`) adds `crypto.Crypto` to `needs`; `examples/auth-api/main.blood`, `examples/auth-api/auth_tests.blood`, and `pkg/vein/auth/auth_tests.blood` (including its `@tag("fuzz")` test) provide `crypto.Unaudited` at the outer `provide` scope covering `JwtConfig.init`.
*   `pkg/vein/auth/password.blood` (`std.crypto.argon2id`) and `pkg/vein/auth/session.blood` (`std.crypto.sha256`) stay unchanged; `ADR-026`, `vein guide auth`, and `skills/vein/SKILL.md` document per-primitive `needs` (`JwtAuth` needs `crypto.Crypto`; `PasswordHasher` and `SessionAuth` do not).

### 4. OTel Telemetry Fixes, Fail-Fast `https://` OTLP Validation, Steady-State Retries & `sql.sqlite` `.Random`

*   **`pkg/vein/trace/batch.blood` (`build_resource_from_env`):** Delegate all environment parsing strictly to Blood's `otel.resource_from_env()` (zero manual parsing of `OTEL_SERVICE_NAME` or `OTEL_RESOURCE_ATTRIBUTES` in Layer 2). Inspect the returned `service.name` attribute and, when `!fallback_service_name.trim().is_empty()`, replace it in place (or via `otel.Resource.merge` if Probe 4 confirms deduplication) with `fallback_service_name` only when `service.name` is missing, whitespace-only (`v.trim().is_empty()`), or `"unknown_service"`, without duplicating `service.name` while preserving `telemetry.sdk.*`.

    `pkg/vein/trace/trace_tests.blood` asserts exact `service.name` value and single-entry count across unset env, OWS-only `OTEL_SERVICE_NAME="   "`, `OTEL_RESOURCE_ATTRIBUTES`, explicit `OTEL_SERVICE_NAME`, and empty `fallback_service_name=""`.
*   **`otel.Span.parent_locality`:** Migrate all 9 `parent_is_remote` assertions (7 in `pkg/vein/trace/trace_tests.blood`, 2 in `pkg/vein/http/http_tests.blood`) to `parent_locality == .Remote` / `.Local`.
*   **Fail-fast `https://` OTLP validation & budget-partitioned steady-state retries:**
    *   In `ServiceRuntime.init` (when `enable_otlp: true`), add a case-insensitive `https://` check on the resolved OTLP endpoint that exits `1` with an actionable stderr message explaining `tls.Disabled` and advising a local `http://` collector or Layer 0 proxy (matching existing `grpc://`/userinfo/empty-endpoint startup validation).
    *   Contingent on Probe 4 confirming `otel.http.Config.timeout` bounds total retry duration and `flush_shared_batch` exports at most one batch per call: keep `rt.otlp_config` clamped to full `otlp_shutdown_timeout_ms` at `ServiceRuntime.init` (so Stage 5a `flush_traces_bounded` retains the full shutdown budget while keeping `max_retries = 0`), remove the `max_retries = 0` clamp from steady-state config clamping, and cap only the steady-state background exporter copy sent to the export loop at `otlp_shutdown_timeout_ms / 2` so an uninterruptible steady-state retry inside `Task.join_ok` cannot starve Stage 5a. If Probe 4 shows `flush_shared_batch` statically requires `std.sys.Random`, thread `std.sys.Random` into `ServiceRuntime.serve_with_otlp` and its OTLP helpers (callers already provide `std.sys.Random` for `ServiceRuntime.init`); if `timeout` does not bound retry sleeps, retain `max_retries = 0`.
*   **`sql.sqlite` `.Random`:** Add `.Random` to `workspace.blood`'s `bsqlite` `Grant`, `examples/{tasks-api,auth-api}/package.blood`, and `needs { std.sys.Random }` on the 5 SQLite store functions/layers across `examples/tasks-api/store.blood` and `examples/auth-api/store.blood`.

### 5. Stopgap & Wrapper Retirement and Lint / Doc Cleanup

*   **Dotfile stopgap & `vein.http.serve_static` (`pkg/vein/http/extract.blood`):** Contingent on Probe 3 confirming Blood `0.0.28`'s `http.serve_file` (`FileOptions.dotfiles: .Forbid` default) blocks all 7 dotfile/encoding paths, backslashes, and symlinks across both raw and `path_param<str>` pipelines:
    *   Delete `segments_have_dotfile`, `has_dotfile_segment`, and `vein.http.serve_static` (closing the RFC 9457 JSON vs. plain `404` oracle and removing a 1-line wrapper per `ADR-024` and `ADR-001`).
    *   Update `site/app.blood` to call `http.serve_file` directly while preserving its `Cache-Control` `http.FileOptions`.
    *   Update HTTP and security tests to verify uniform `404` behavior under `.Forbid` and explicit `.WellKnown` opt-in.
    *   *Fallback if Probe 3 finds an upstream encoding gap:* Retain `serve_static` with only the minimal `// STOP-GAP(blood)` guard covering the verified gap.
*   **Empty OTLP endpoint stopgap (`pkg/vein/http/otlp.blood`):** Delete `build_otlp_config_from_env` if Probe 4 confirms upstream `otel.http.Config.from_env(.Traces)` rejects explicitly set `""` and `"   "` endpoints (migrating call sites directly to `otel.http.Config.from_env(.Traces)`); otherwise retain the 10-line `priv` guard and regression tests.
*   **Retained active stopgaps:** `pkg/vein/http/headers.blood` (raw multi-value header scanner) and `scripts/fmt-check.sh` (`blood fmt` still unshipped) remain tracked in [`docs/upstream-blood.md`](../upstream-blood.md).
*   **`blood lint` cleanup:** Resolve any `unwired_export` diagnostics on entry packages (`cmd/vein-cli`, `examples/*`, `benchmarks/vein`, `site/`) and any `banned_knob_name` hits surfaced in Probe 6.
*   **Doc deduplication & SQL wiring recipes:** Slim duplicated 18-symbol denylist blocks in [`docs/PHILOSOPHY.md`](../PHILOSOPHY.md) §3 and `AGENTS.md` (`## Security Boundary`) to reference `cmd/vein-cli/doctor.blood` as the executable rule source documented in `ADR-026` and `SECURITY.md`. Update [`PLAN.md`](../../PLAN.md) and [`docs/PHILOSOPHY.md`](../PHILOSOPHY.md) Principle 1 for `serve_static` removal, and add copy-pasteable `sql.sqlite` (`.Random`) and `sql.pg` (`tls.Disabled` + `crypto.Unaudited`) recipes to `cmd/vein-cli/guide.blood` and `skills/vein/SKILL.md`.

## Risks & Limits

| Risk / Limit | Impact | Mitigation / Fallback |
| --- | --- | --- |
| **Probe 1 rejects `provide { tls.Disabled }` inside `run_ws_session` (or `DetachedConn.close()` requires `tls.Tls`)** | Invalidates zero-`tls` `ServiceRuntime.serve()` goal unless handled cleanly. | Fallback 1: hoist `provide { tls.Disabled }` to `serve_{tcp,unix}_core` outside `scope`. Fallback 2: propagate `needs { tls.Tls }` on `serve_*` and add `Dep { name: "tls" }` + `provide { tls.Disabled }` to `scaffold.blood` and examples. |
| **Stateless lexical scanner limits in `cmd/vein-cli/doctor.blood`** | Bare locals literally named `tls` or `crypto` (e.g., `tls.enabled`) can trigger false positives; expressions inside `"${...}"` interpolated strings are stripped with the string literal; zero-cap transitive deps without `grants` are not visible in manifests alone. | Strip char literals, string literals, and inline `//` comments once per line; check `!is_ident_byte(prev) && prev != '.'` boundaries; enforce `! grep -E 'awslc\|allow_ffi' package.lock` (or `allow_ffi:\s*true` if Blood `0.0.28` emits `allow_ffi: false`) in `scripts/check.sh`. |
| **Uninterruptible steady-state OTLP retries during `SIGTERM`** | An in-flight retry backoff inside `Task.join_ok` could delay Stage 5a `flush_traces_bounded` if uncapped. | Keep `rt.otlp_config` at full `otlp_shutdown_timeout_ms` for Stage 5a while capping only the steady-state channel copy at `otlp_shutdown_timeout_ms / 2`; fall back to `max_retries = 0u32` if Probe 4 shows `timeout` does not bound sleeps; thread `std.sys.Random` through `ServiceRuntime.serve_with_otlp` if `flush_shared_batch` statically requires it. |
| **Transient `vein new` mismatch between Slice 1 and Slice 4** | Between merging Slice 1 (`toolchain: "0.0.28"`) and cutting Slice 4 (`tag: "v0.4.0"`), `scaffold.blood` emits `toolchain: "0.0.28"` paired with `tag: "v0.3.0"`. | CI tests against local workspace `pkg/vein/*` in `demo-ws`; keep `v0.4.0` unreleased until Slice 4 bumps `VEIN_VERSION` and cuts tag `v0.4.0`. |

## Non-Functional Requirements

*   **Security & Privacy:** External TLS/H2/H3 termination (`ADR-009`) stays enforced; pending Probe 1, `run_ws_session` seals plaintext server WebSockets with `tls.Disabled` inside `vein.http`; `vein doctor --strict` hard-bans `crypto.awslc`, `tls.awslc`, `rename:` aliasing on `tls`/`crypto`/`http`, custom `tls.Tls`/`crypto.Crypto` layers, disallowed `tls.*`/`crypto.<op>` calls, and banned FFI grants across `workspace.blood` and standalone `package.blood`; `jwt.Error.Crypto` never leaks internal key or token material; OTLP failure logs keep URL credentials sanitized via `bound_otlp_error_detail`.
*   **Performance & Offline Build Hermeticity:** `provide { tls.Disabled }` inside `run_ws_session` is a stateless layer provided once per WebSocket session (not per frame). `package.lock` contains zero `awslc` or `allow_ffi: true` entries (verified by `scripts/check.sh`), preserving offline `blood pkg lock --offline`, `linux-*-musl` portability, and CI builds without remote native-archive downloads.
*   **Rollout & Rollback:** Because Blood `0.0.27` bumped `CACHE_FORMAT` (`43 -> 47`), `SIG_HASH_DOMAIN` (`v16 -> v17`), and `Grant` syntax (`source:` mandatory), **Slice 1** (`workspace.blood`, `.github/actions/setup-blood/action.yml`, manifests, `package.lock`, compile fixes, `doctor.blood`, `scaffold.blood`, `scripts/check.sh`, and `cli_tests.blood`) lands as one atomic PR that passes `./scripts/check.sh` end-to-end. Rolling back locally requires `git revert`, switching Blood back to `0.0.26` (`blood toolchain use 0.0.26`), and running `blood load .` to rebuild local stores. `VEIN_VERSION` stays `"0.3.0"` until Slice 4 so `.github/workflows/release.yml` tag checks stay aligned.

## Alternatives Considered

### Alternative A: Bundling `vein.grpc` (`M4.1`) or an Opt-In `vein.mcp` Adapter into `v0.4.0`

*   **Pros:** Ships a new transport (`pkg/grpc` is non-`(early)` and gained `Deflate`/`Zstd` + `tls.Disabled` in Blood `0.0.27`, and `pkg/mcp` shipped `mcp.http` Streamable HTTP in `0.0.27`/`0.0.28`) in the same minor release as the Blood `0.0.28` bump.
*   **Cons:** Mixing a new protocol surface into a compiler/capability migration widens review blast radius, delays getting the workspace onto Blood `0.0.28`, and wrapping `(early)` `mcp.http` violates `ADR-025`'s Wait-for-Upstream rule (as `mcp.*` APIs changed across both `0.0.27` and `0.0.28`).
*   **Reason for Rejection:** Keeping `v0.4.0` scoped to the Blood `0.0.28` upgrade, `ADR-026` security boundary update, and stopgap retirement minimizes migration risk; `vein.grpc` (`#2`–`#4`) and a stabilized `mcp.http` adapter belong in dedicated follow-on milestones.

### Alternative B: Adopting `crypto.awslc` / `tls.awslc` (or Allowing Opt-In Behind a Warning)

*   **Pros:** Uses AWS-LC C implementations for Argon2/TLS 1.3 and avoids pure-Blood `crypto.Unaudited` CPU cost.
*   **Cons:** Blood `0.0.28` `UPGRADE.md` explicitly warns that all crypto and TLS packages and bindings remain unaudited and not for production; both `crypto.awslc` and `tls.awslc` are marked `(early)`; linking them downloads remote C FFI static archives from `anoma.ly` on build/test (degrading offline/hermetic CI); and they fail closed on `linux-*-musl` containers while weakening `ADR-009`'s external TLS boundary.
*   **Reason for Rejection:** Hard-banning `crypto.awslc` and `tls.awslc` under `vein doctor --strict` (exit `2`) preserves offline hermeticity, musl support, and external TLS termination until Blood completes external security audits and resolves musl/offline archive packaging.

### Alternative C: Propagating `needs { tls.Tls }` Outward from `vein.http` into `ServiceRuntime.serve()` and All Plaintext Apps

*   **Pros:** Keeps `pkg/vein/http/ws.blood` without `provide { tls.Disabled }` and leaves `tls` provider selection to every app's `main.blood`.
*   **Cons:** Forces every ordinary plaintext Vein service (`vein new`, `notes-api`, `tasks-api`, `realtime-chat`, `auth-api`, `vein-docs`, `benchmarks/vein`) to declare `Dep { name: "tls" }` and write `provide { tls.Disabled }` in `main.blood` just to run an HTTP/1.1 server behind Layer 0, and lets a caller accidentally pass an unaudited `tls.Tls` layer into Vein's plaintext server runtime.
*   **Reason for Rejection:** Absorbing `provide { tls.Disabled }` internally inside `pkg/vein/http/ws.blood` (pending Probe 1) keeps plaintext services free of `tls` dependencies and prevents accidental in-process TLS wiring on `ServiceRuntime.serve()`.

### Alternative D: Encapsulating `provide { crypto.Unaudited }` Internally Inside `pkg/vein/auth/jwt.blood`

*   **Pros:** Keeps `Dep { name: "crypto" }` and `provide { crypto.Unaudited }` out of `examples/auth-api` and downstream `vein.auth` consumers, leaving `vein.auth` JWT signatures unchanged.
*   **Cons:** Hides the `crypto.Crypto` service dependency from `blood map --sig 'vein.auth.*'` (violating [`docs/PHILOSOPHY.md`](../PHILOSOPHY.md) Principle 1's rule against hidden capability wiring) and hides the pre-audit `crypto.Unaudited` choice from the application's `main()` composition root.
*   **Reason for Rejection:** Threading `needs { crypto.Crypto }` publicly on `pkg/vein/auth/jwt.blood` keeps capability requirements inspectable in `blood map --sig` and keeps `provide { crypto.Unaudited }` explicit at the composition root.

### Alternative E: Migrating `pkg/vein/auth/password.blood` from `std.crypto.argon2id` to `needs { crypto.Crypto }`

*   **Pros:** Routes both JWT and Argon2id password hashing through one swappable `crypto.Crypto` service seam for future audit promotion.
*   **Cons:** `pkg/vein/auth/session.blood` still depends on `std.crypto.sha256` (which is not an op on `crypto.Crypto`), `crypto.awslc` is hard-banned in `v0.4.0`, and adding `needs { crypto.Crypto }` to `PasswordHasher` breaks password/session-only consumers for zero immediate security gain while `crypto` remains `(early)` and unaudited.
*   **Reason for Rejection:** Keeping `password.blood` on `std.crypto.argon2id` and `session.blood` on `std.crypto.sha256` avoids unnecessary caller breakage while `pkg/crypto` stays `(early)` and unaudited, with per-primitive `needs` documented in `ADR-026`, `vein guide auth`, and `skills/vein/SKILL.md`.

### Alternative F: Cross-File Package/Workspace Dependency Resolution in `cmd/vein-cli/doctor.blood`

*   **Pros:** Could restrict `Dep { name: "crypto" }` advisories strictly to packages whose manifest directly or transitively depends on `vein.auth`, `sql.pg`, or `pg`, failing other non-core packages with exit `2`.
*   **Cons:** Requires building and maintaining a workspace manifest-to-source dependency graph inside `vein-cli`, and risks false-positive exit-`2` failures in multi-package workspaces where a binary composition root (`cmd/app/main.blood`) wires `provide { crypto.Unaudited }` for a sibling package (`pkg/store`) that depends on `sql.pg` or `vein.auth`.
*   **Reason for Rejection:** Keeping `doctor.blood` a stateless single-file scanner with lexical allowlists (`tls.Tls`/`tls.Disabled`/`tls.Error`; bare `crypto.Crypto`/`crypto.Unaudited`/`crypto.Error` outside `pkg/vein/auth`), core-package `"crypto"` hard-bans, uniform `grants:` checks on `workspace.blood` and `package.blood`, and one manifest-level `pre_audit_blood_crypto` advisory enforces the boundary without workspace-graph complexity.

### Alternative G: Keeping `vein.http.serve_static` as an Infallible 1-Line Wrapper After Retiring `has_dotfile_segment`

*   **Pros:** Preserves a `root_dir: str` helper name inside `vein.http` and avoids converting `OsPath.from_str(dir)` at the single workspace caller (`site/app.blood`).
*   **Cons:** Once Probe 3 confirms Blood `0.0.28`'s `http.serve_file` enforces `FileOptions.dotfiles: .Forbid`, `serve_static` has no `fail` path, adds zero RFC 9457 error mapping, zero security invariants, zero `Context` correlation, and zero lifecycle orchestration — violating `ADR-024`'s Value-Adding Wrapper Rule and `ADR-001`'s zero-shim principle.
*   **Reason for Rejection:** Contingent on Probe 3 passing all dotfile/encoding/symlink cases, deleting both `has_dotfile_segment` and `vein.http.serve_static` and calling `http.serve_file` directly eliminates a redundant wrapper (retaining only a minimal `STOP-GAP(blood)` guard if Probe 3 finds an upstream gap).

### Alternative H: Keeping `max_retries = 0u32` During Steady-State OTLP Export in `runtime.blood`

*   **Pros:** Zero change to `clamp_otlp_exporter_config` in `pkg/vein/http/runtime.blood`.
*   **Cons:** Leaves an obsolete Blood `0.0.26` workaround in place after Blood `0.0.27` changed `otel.http.Config.timeout` to cap total export duration across retries with full jitter (`jitter: true`), causing transient collector blips to drop steady-state trace batches unnecessarily.
*   **Reason for Rejection:** Contingent on Probe 4 verifying total-timeout enforcement, capping only the steady-state channel copy at `otlp_shutdown_timeout_ms / 2` restores steady-state retry resilience while guaranteeing Stage 5a `flush_traces_bounded` (`max_retries = 0u32`) keeps the full `otlp_shutdown_timeout_ms` shutdown ceiling.

--------------------------------------------------------------------------------

## Additional Resources

*   Installed Blood `0.0.28` migration references: `~/.blood/toolchains/v0.0.28/share/migrations/{UPGRADE.md,to-0.0.27.blood,to-0.0.28.blood,api-diff.txt}` and `~/.blood/toolchains/v0.0.28/share/guide/packages.md`.
*   Vein governance and history: [`docs/PHILOSOPHY.md`](../PHILOSOPHY.md), [`docs/DECISIONS.md`](../DECISIONS.md) (`ADR-001`–`ADR-025`), [`docs/upstream-blood.md`](../upstream-blood.md), [`docs/spike-notes.md`](../spike-notes.md), [`ROADMAP.md`](../../ROADMAP.md), and [`docs/designs/vein-v030-roadmap.md`](./vein-v030-roadmap.md).

## Future Improvements

*   **`vein.grpc` (`M4.1`, Issues `#2`–`#4`):** Candidate for a dedicated post-`v0.4.0` milestone now that `pkg/grpc` supports `tls.Disabled`, `Deflate`/`Zstd`, and a 64 KiB `MAX_STATUS_DETAILS_BYTES` cap behind a Layer 0 proxy.
*   **`vein.mcp` over `mcp.http`:** Revisit once `pkg/mcp` and `pkg/mcp.http` leave `(early)` in upstream Blood (`ADR-025`).
*   **Audited native crypto/TLS (`crypto.awslc` / `tls.awslc`) & `password.blood` unification:** Revisit `ADR-023`/`ADR-026` once Blood completes external crypto/TLS audits and supports musl and offline builds, at which point `password.blood` can unify onto `crypto.Crypto` alongside `jwt.blood`.
*   **Remaining active stopgaps (`headers.blood`, `scripts/fmt-check.sh`) and unshipped `BodyPlan.Spool`:** Track and retire in future Blood upgrade Slice 0 audits via [`docs/upstream-blood.md`](../upstream-blood.md).

--------------------------------------------------------------------------------

## Detailed Implementation Plan

Implementation executes sequentially across **5 vertical slices** (mapping 1:1 to GitHub Issues in the `v0.4.0` milestone). Each entry lists its target slice, action, scope, and planned changes.

### Vertical-Slice Execution Sequence

*   **Slice 0 (Empirical Spike):** Install Blood `0.0.28` locally if needed (`blood toolchain install 0.0.28`), run Probes 1–6 against Blood `0.0.28` (`#43475fb3`, store vintage `#b6a0044a`) on a throwaway branch, and record exact findings in `docs/spike-notes.md` before finalizing Slices 1–2.
*   **Slice 1 (Atomic Blood `0.0.28` Baseline + `ADR-026` Doctor/Scaffold/CI Parity):** Land as one atomic PR that passes `./scripts/check.sh` end-to-end, covering `workspace.blood`, `package.lock`, `.github/actions/setup-blood/action.yml`, library/example manifests, `tls.Disabled` absorption in `vein.http`, `crypto.Crypto` threading in `vein.auth`, `sql.sqlite` `.Random` across examples, `otel.Locality` + `build_resource_from_env` fixes, `blood lint` (`unwired_export`, `banned_knob_name`) cleanup, `cmd/vein-cli/doctor.blood` (`ADR-026`), `cmd/vein-cli/scaffold.blood`, `scripts/check.sh`, and `cmd/vein-cli/cli_tests.blood`.
*   **Slice 2 (Stopgap/Wrapper Retirement + OTLP Updates):** Fail fast on `https://` OTLP endpoints at `ServiceRuntime.init`; contingent on Probe 3, delete `has_dotfile_segment` and `vein.http.serve_static` (updating `site/app.blood` and HTTP/security tests); contingent on Probe 4, retire or retain `otlp.blood`'s empty-endpoint guard and restore steady-state OTLP retries capped at `otlp_shutdown_timeout_ms / 2` on the steady-state channel while keeping full `otlp_shutdown_timeout_ms` on Stage 5a; update `docs/upstream-blood.md`.
*   **Slice 3 (`ADR-026`, Docs, Guides & `site/` Sync):** Record `ADR-026` in `docs/DECISIONS.md`, deduplicate `docs/PHILOSOPHY.md` §3 and `AGENTS.md`, update `SECURITY.md`, `PLAN.md`, `README.md`, `ROADMAP.md`, `skills/vein/SKILL.md`, `cmd/vein-cli/guide.blood`, `.agents/`, `.github/ISSUE_TEMPLATE/bug.yml`, and `site/` + `site_tests.blood` (Blood `0.0.28` / `ADR-026` / `http.serve_file`).
*   **Slice 4 (Release Prep `v0.4.0`):** Dedicated `release/v0.4.0` PR updating `VEIN_VERSION` (`"0.3.0"` -> `"0.4.0"`), `CHANGELOG.md`, `ROADMAP.md`, `cli_tests.blood`, and all `site/` `v0.3.0 -> v0.4.0` release strings; run `./scripts/security-check.sh deep` on the Slice 4 `release/v0.4.0` PR before merging and cutting annotated tag `v0.4.0`.

### Unchanged / Guarded Files

*   `docs/benchmarks.md`: Do **not** alter recorded compiler/hardware provenance (`Blood 0.0.26` or earlier run metadata) during repo-wide `"0.0.26"` replacements unless benchmarks are re-run on Blood `0.0.28`.
*   `site/benchmarks_view.blood` & `site/content/benchmarks.md`: Update only surrounding links/prose if needed; keep historical measurement provenance intact.

### Target Files to Modify

#### 1. `docs/spike-notes.md` (Modify — Slice 0)
*   **Type / Scope:** Empirical Blood compatibility notes.
*   **Proposed Changes:** Append a Blood `0.0.27`–`0.0.28` Slice 0 section recording outcomes for Probes 1–6:
    *   Probe 1: `tls` dep `caps`, `tls.Disabled` `fork` verification, `http.DetachedConn.close()`, `http.Tls`/`http.TlsNone`, standalone `Package` `Grant` graph, and `test_deps` `Grant`-vs-`Dep` behavior.
    *   Probe 2: `vein.auth` `crypto.Crypto` call sites (including `build_signing_key`), `shareable service` check, `std.crypto.argon2id` stability, and VM `--fuzz` with `crypto.Unaudited`.
    *   Probe 3: `http.serve_file` 7-path dotfile/encoding/symlink matrix (raw and via `path_param<str>`).
    *   Probe 4: `otel.http.Config.from_env` empty/whitespace endpoint, `flush_shared_batch` static `std.sys.Random` `needs` / single-batch-per-call behavior / total timeout, `USER_AGENT` with `Client.Stub`, and `otel.resource_from_env()` OWS-only `OTEL_SERVICE_NAME` / `Resource.merge`.
    *   Probes 5–6: `BodyPlan.Spool`/`cli.Attrs.choices` status, exact workspace `blood check`/`lint` file list, offline `demo-ws` lock output, and verified 3-platform `0.0.28` SHA-256 checksums.

#### 2. `workspace.blood` (Modify — Slice 1)
*   **Type / Scope:** Root workspace manifest.
*   **Proposed Changes:** Update `toolchain: "0.0.26"` to `"0.0.28"`, add required `source: .Blood` to every `Grant`, add `.Random` to `Grant { via: ["sql.sqlite", "bsqlite"], source: .Blood, caps: [.Clock, .Fs, .Random, .Stdio] }`, and drop `Grant { via: ["http", "tls"], ... }` once `tls` becomes a direct workspace dependency of `pkg/vein/http` and `pkg/vein/test` (keeping `Grant { via: ["http", "tls.io"], source: .Blood, caps: [.Fs, .Net] }` and `Grant { via: ["http", "schedule"], source: .Blood, caps: [.Clock] }`).

#### 3. `package.lock` (Modify — Slice 1)
*   **Type / Scope:** Workspace dependency lockfile.
*   **Proposed Changes:** Regenerate via `blood pkg update` then `blood pkg lock` on Blood `0.0.28` and confirm zero `awslc` or `allow_ffi: true` entries exist.

#### 4. `.github/actions/setup-blood/action.yml` (Modify — Slice 1)
*   **Type / Scope:** CI composite action.
*   **Proposed Changes:** Update default and pinned `BLOOD_VERSION` from `"0.0.26"` to `"0.0.28"` and replace the 3 platform SHA-256 checksums (`linux-x86_64`, `linux-arm64`, `macos-arm64`) with verified official Blood `0.0.28` release archive hashes from Probe 6.

#### 5. `pkg/vein/http/package.blood` (Modify — Slice 1)
*   **Type / Scope:** `vein.http` package manifest.
*   **Proposed Changes:** Add `Dep { name: "tls", source: .Blood, caps: [.Fs] }` (narrow to `caps: []` if Probe 1 permits) strictly for internal `provide { tls.Disabled }` absorption inside `ws.blood`. Keeps `vein.http`'s 8-cap ceiling unchanged.

#### 6. `pkg/vein/http/ws.blood` (Modify — Slice 1)
*   **Type / Scope:** WebSocket session runtime.
*   **Proposed Changes:** Add `tls.Tls` to `needs` on private helpers `write_blocking_best_effort` (`ws.blood:419-424`) and `run_ws_loop` (`ws.blood:485-492`), and wrap `run_ws_session`'s body (`ws.blood:911-985`) inside `provide { tls.Disabled } { ... }` (updating `pkg/vein/http/server.blood` only if Probe 1 finds `http.DetachedConn.close()` requires `tls.Tls`) so `run_ws_session`, `server.blood`, and `ServiceRuntime.serve()` remain free of `needs { tls.Tls }`.

#### 7. `pkg/vein/auth/{package,jwt}.blood` (Modify — Slice 1)
*   **Type / Scope:** Opt-in `vein.auth` manifest and JWT signing/verification module.
*   **Proposed Changes:** Add `Dep { name: "crypto", source: .Blood }` (`caps: []`) to `pkg/vein/auth/package.blood`. Thread `needs { crypto.Crypto }` across `build_verifying_key`, `JwtConfig.init`, `sign_jwt`, `verify_jwt_inner`, `verify_jwt`, and `layer JwtAuth` (plus `build_signing_key` if Probe 2 requires it) in `jwt.blood`. Map `jwt.Error.Crypto(crypto.Error)` to `VerifyJwtFailure.Invalid("invalid token")` (which `JwtAuth` turns into `vein.http.AuthOutcome.Rejected { reason: .InvalidCredentials, ... }`), `vein.core.invalid_input("invalid_jwt_key", ...)` in key setup, and `vein.core.internal("jwt_sign_failed")` in signing. Leave `password.blood` (`std.crypto.argon2id`) and `session.blood` (`std.crypto.sha256`) unchanged.

#### 8. `pkg/vein/auth/auth_tests.blood` (Modify — Slice 1)
*   **Type / Scope:** `vein.auth` unit and VM fuzz tests.
*   **Proposed Changes:** Add `crypto.Unaudited` to the 5 JWT test `provide` blocks (including the `@tag("fuzz")` test at `auth_tests.blood:531`, `provide` at `547`) and add a test confirming a failing `crypto.Crypto` layer maps `jwt.Error.Crypto` to `VerifyJwtFailure.Invalid` without leaking internals.

#### 9. `pkg/vein/test/{package,realtime,test_tests}.blood` (Modify — Slice 1)
*   **Type / Scope:** `vein.test` manifest, loopback WebSocket helpers, and test suite.
*   **Proposed Changes:** Add `Dep { name: "tls", source: .Blood, caps: [.Fs] }` (or `caps: []` per Probe 1) to `pkg/vein/test/package.blood`. Add `tls.Tls` to `needs` on `connect_ws_tcp`, `connect_ws_unix`, `expect_ws_text`, `expect_ws_binary`, and `expect_ws_closed` in `realtime.blood`, and on `run_tcp_realtime_checks` (`test_tests.blood:311`) and `run_unix_realtime_checks` (`test_tests.blood:350`). Add `provide { tls.Disabled }` to both TCP (`test_tests.blood:404`) and Unix (`test_tests.blood:422`) test blocks.

#### 10. `pkg/vein/trace/{batch,trace_tests}.blood` & `pkg/vein/http/http_tests.blood` (Modify — Slice 1)
*   **Type / Scope:** OTel resource builder and `otel.Locality` test migrations.
*   **Proposed Changes:** Update `build_resource_from_env` (`batch.blood:20-38`) to call `otel.resource_from_env()` directly (zero manual env parsing) and, when `!fallback_service_name.trim().is_empty()`, replace `service.name` in place (or via `Resource.merge` if Probe 4 confirms deduplication) only when missing, whitespace-only (`v.trim().is_empty()`), or `"unknown_service"`, preserving `telemetry.sdk.*`. Migrate all 7 `parent_is_remote` assertions in `trace_tests.blood` and both assertions in `pkg/vein/http/http_tests.blood:2455,2460` to `parent_locality == .Remote` / `.Local`. Add exact-value and single-entry `service.name` assertions in `trace_tests.blood` covering unset env, OWS-only `OTEL_SERVICE_NAME="   "`, `OTEL_RESOURCE_ATTRIBUTES`, explicit `OTEL_SERVICE_NAME`, and empty `fallback_service_name=""`.

#### 11. `examples/tasks-api/{package,store,tasks_tests}.blood` (Modify — Slice 1)
*   **Type / Scope:** Authenticated SQLite reference example.
*   **Proposed Changes:** Widen `sql.sqlite` dep `caps` to `[.Clock, .Fs, .Random, .Stdio]` in `package.blood`, and add `std.sys.Random` to `needs` on `init_db` (`store.blood:86`) and `TaskStore.Sqlite`. (`tasks_tests.blood` already provides `std.sys.Random.Fixed` and needs edits only if Probe 6 surfaces an `unwired_export` lint hit.)

#### 12. `examples/auth-api/{package,store,app,main,auth_tests}.blood` (Modify — Slice 1)
*   **Type / Scope:** Auth reference example.
*   **Proposed Changes:** Widen `sql.sqlite` dep `caps` to `[.Clock, .Fs, .Random, .Stdio]` and add `Dep { name: "crypto", source: .Blood }` in `package.blood`; add `std.sys.Random` to `needs` on `init_db`, `UserStore.Sqlite`, and `SessionResolverSqlite` in `store.blood`; add `crypto.Crypto` to `needs` on `AuthApiDispatcher` (`app.blood:73`); add `crypto.Unaudited` to the **outer** `provide` blocks covering `JwtConfig.init` in `main.blood:43` and `auth_tests.blood:47,201` (not only the inner dispatcher blocks).

#### 13. `examples/realtime-chat/{package,realtime_tests}.blood` (Modify — Slice 1)
*   **Type / Scope:** Realtime SSE/WS reference example tests.
*   **Proposed Changes:** Add `Dep { name: "tls", source: .Blood, caps: [.Fs] }` (or `caps: []` per Probe 1) to `test_deps` in `package.blood` (keeping production `deps` and `main.blood` `tls`-free); add `tls.Tls` to `run_chat_tcp_client` (`realtime_tests.blood:44`) and `tls.Disabled` to the test `provide` block (`realtime_tests.blood:110-121`).

#### 14. Workspace `blood lint` Targets (`cmd/`, `examples/`, `benchmarks/vein/`, `site/`) (Modify — Slice 1; exact file list locked by Probe 6)
*   **Type / Scope:** Entry-package lint and compiler-tightening compliance (`unwired_export`, `banned_knob_name`, ownership settling, `@interior_mut`).
*   **Proposed Changes:** Replace this directory placeholder with the exact file list from Slice 0 Probe 6 before Slice 1 edits start; change `pub` to `priv` on entry-package items flagged by `unwired_export` (unless required by external/test callers), resolve any `banned_knob_name` hits on `priv` items, add `.clone()` on any ownership-settling sites reported by `blood check`, and refactor any `@interior_mut` owned-copy sites flagged by Blood `0.0.28`.

#### 15. `cmd/vein-cli/doctor.blood` (Modify — Slice 1)
*   **Type / Scope:** `vein doctor --strict` security scanner (`ADR-026`).
*   **Proposed Changes:**
    *   **Manifest `deps` & `test_deps` (per `Dep { ... }` brace block):** Allow exact `"tls"` (governed by the `.blood` source allowlist below); hard-ban `rename:` on `tls`, `crypto`, and `http` (`unaudited_dep`, regardless of field order); hard-ban `crypto.awslc` and `tls.awslc` (`unaudited_dep` with tailored `(early)`/FFI/musl/external-TLS message); hard-ban `tls.*`, `crypto.*`, `http.tls`, `http.h3`, `quic`, `bls`, `kzg`, `merkle`, `secp256k1`, `"jwt"` outside `pkg/vein/auth`, and exact `"crypto"` inside core `pkg/vein/*` (except `pkg/vein/auth`) and `cmd/vein-cli`; keep exact `"crypto"` silent in `pkg/vein/auth`; emit one manifest-level `pre_audit_blood_crypto` advisory (`severity: "warning"`, exit `0` under `--strict`) for exact `"crypto"` in non-core manifests; replace substring `"vein.auth"` checks with parsed `deps`/`test_deps` inspection.
    *   **Manifest `grants:` (`workspace.blood` AND standalone `package.blood`):** Wire `workspace.blood` at `doctor.blood:636-639` and reuse existing `extract_deps_section(cleaned, "grants")` (`doctor.blood:72-145`) on both `workspace.blood` and `package.blood`. Evaluate each `Grant { ... }` brace block by `target = via[last]` and `allow_ffi: true`: hard-ban (`unaudited_dep`) `crypto.awslc`, `tls.awslc` (with AWS-LC message), all other `crypto.*` and `tls.*` (except exact `"tls.io"`), `http.tls`, `http.h3`, `quic`/`quic.*`, `bls`, `kzg`, `merkle`, `secp256k1`, `"jwt"`, `target == "crypto"` on core `package.blood` manifests, and `allow_ffi: true` on any crypto/TLS grant; permit non-FFI transitive `"tls"`, `"tls.io"`, and non-core `"crypto"` regardless of `via[0]` (covering `http`, `vein.http`, `sql.pg`, `grpc`, and `redis`).
    *   **Source `.blood` scanning:** Add one shared `strip_line_strings_and_comments` helper run once per line that skips single-quoted char literals (`'...'`, e.g., `b == '"'`) before toggling double-quote state and strips trailing `//` comments. Implement `has_disallowed_tls` (checking `!is_ident_byte(prev) && prev != '.'`; allow only `tls.Tls`, `tls.Disabled`, `tls.Error`; `unaudited_tls` otherwise, with AWS-LC message for `tls.awslc`) and `has_disallowed_crypto` (checking `!is_ident_byte(prev) && prev != '.'`; inside `pkg/vein/auth` ban only `crypto.awslc.*`/`crypto.openssl.*`; outside `pkg/vein/auth` allow only bare `crypto.Crypto`, `crypto.Error`, and non-core `crypto.Unaudited`, banning core `crypto.Unaudited`, `crypto.Crypto.<op>`, and all other `crypto.<Ident>` with `unaudited_crypto`). Add a ~15-line single-file line-state tracker (`in_layer_header` -> `in_layer_services` on `:` -> exit on `needs` or `{`, matching existing `scan_config_secrets`) flagging `tls.Tls` or `crypto.Crypto` whenever `in_layer_services` is true, **explicitly exempting** `is_vein_auth_src && norm.ends_with("_tests.blood")` for `: crypto.Crypto` only (never non-test `pkg/vein/auth/*.blood`, never `: tls.Tls`, and never other `*_tests.blood`). Remove all 7 replaced/dead entries from `banned_src_patterns` (`tls.Unaudited`, `tls.UnauditedFromStore`, `tls.openssl.Live`, `crypto.Unaudited`, `crypto.openssl.Live`, `http.Client.ReactorWithTls`, `http.ClientTls`) while keeping all 13 active `pkg/http` TLS hooks (`run_tls(`, `run_tls_on_signals(`, `http.accept_tls(`, `http.H2Socket`, `http.Socket.from_tls(`, `http.Socket.handshake(`, `http.Duplex.from_tls(`, `http.HttpStream.open_tls`, `http.Tls.connect`, `http.tls.Live`, `http.ReactorTls`, `http.sse_request_tls(`, `http.request_text_tls(`).

#### 16. `cmd/vein-cli/scaffold.blood` & `scripts/check.sh` (Modify — Slice 1)
*   **Type / Scope:** `vein new` template and CI finish-gate / offline demo smoke test.
*   **Proposed Changes:** Update `scaffold.blood` to `toolchain: "0.0.28"`, add `source: .Blood` to all `Grant` entries, and align the standalone `tls` transitive grant with Probe 1 so scaffolded apps stay `tls`-free in `deps`/`main.blood`. Update `scripts/check.sh` (`scripts/check.sh:91-125`): set `demo-ws/workspace.blood` to `"0.0.28"`, add `source: .Blood`, **drop** `Grant { via: ["http", "tls"], ... }` from `demo-ws/workspace.blood` (because `pkg/vein/http` and `pkg/vein/test` are workspace members depending directly on `tls`), update Python `expected_grants` on standalone `demo/package.blood` to match `scaffold.blood`, and add a 1-line `package.lock` hermeticity check (`! grep -E 'awslc|allow_ffi' package.lock`, or `allow_ffi:\s*true` if Probe 6 shows Blood `0.0.28` emits `allow_ffi: false`).

#### 17. `cmd/vein-cli/cli_tests.blood` (Modify — Slice 1 & Slice 4)
*   **Type / Scope:** `vein-cli` unit and doctor security fixture tests.
*   **Proposed Changes:**
    *   **Slice 1:** Update toolchain assertion to `"0.0.28"` and `Grant.source` expectations; migrate old `"tls"`/`"crypto"`/`crypto.Unaudited` assertions to `ADR-026`; add fixtures verifying: (a) `tls` + `tls.Disabled` + `tls.Error` passes (exit `0`), (b) `tls.Unaudited`, `tls.Server`, single- and multi-line `layer ... : tls.Tls` / `: crypto.Crypto`, `Dep { rename: ..., name: "tls"|"crypto"|"http" }`, `crypto.Crypto.ed25519_sign`, core-package `"crypto"`/`crypto.Unaudited`, and banned FFI/`jwt`/`tls.*`/`crypto.*` grants in both `workspace.blood` and standalone `package.blood` exit `2`, (c) `crypto.awslc`/`tls.awslc` exit `2` with AWS-LC rationale in message, (d) non-core exact `Dep { name: "crypto" }` + `crypto.Unaudited` exits `0` with one manifest-level `pre_audit_blood_crypto` advisory, and (e) a custom `: crypto.Crypto` layer passes strictly in `pkg/vein/auth/*_tests.blood` while exiting `2` in non-test `pkg/vein/auth/*.blood`, in other `*_tests.blood`, and for `: tls.Tls` anywhere.
    *   **Slice 4:** Update `"0.3.0"` / `tag: "v0.3.0"` version assertions to `"0.4.0"` / `tag: "v0.4.0"`.

#### 18. `pkg/vein/http/{extract,http_tests,security_tests}.blood` & `site/app.blood` (Modify — Slice 2, contingent on Probe 3)
*   **Type / Scope:** Static-file stopgap and wrapper retirement.
*   **Proposed Changes:** Contingent on Probe 3 confirming Blood `0.0.28`'s `http.serve_file` handles all 7 dotfile/encoding paths, backslashes, and symlinks under default `.Forbid` (raw and via `path_param<str>`):
    *   Delete `segments_have_dotfile`, `has_dotfile_segment`, and `vein.http.serve_static` from `pkg/vein/http/extract.blood`.
    *   Replace `site/app.blood:53-58` with `http.serve_file(std.path.OsPath.from_str(base), file, req, http.FileOptions { cache_control: .Some("public, max-age=300") })` (dropping `?` while keeping `serve_static_asset`'s `fails { vein.core.Error }` for `path_param`).
    *   Update `pkg/vein/http/http_tests.blood:2024-2043` to call `http.serve_file(std.path.OsPath.from_str(tmp.path()), ...)` directly, asserting uniform `404` responses across missing regular files and all 7 `bad_paths` under default `.Forbid`, plus `.well-known/security.txt` returning `404` under default `.Forbid` and `200` under `http.FileOptions { dotfiles: .WellKnown }` while `.env` remains `404`.
    *   Update `pkg/vein/http/security_tests.blood:885-907` (`@tag("fuzz")`) to replace section `2.` with direct `http.serve_file(std.path.OsPath.from_str("/pub"), ...)` fuzz calls asserting crash-freedom on `s1` and `404` on `".env"`.
    *   *Fallback if Probe 3 finds an upstream encoding gap:* Retain `serve_static` with only the minimal remaining `STOP-GAP(blood)` guard.

#### 19. `pkg/vein/http/{otlp,runtime,http_tests}.blood` (Modify — Slice 2)
*   **Type / Scope:** OTLP startup validation, stopgap retirement, and steady-state retry restoration.
*   **Proposed Changes:**
    *   **Unconditional (Slice 2):** Add a case-insensitive `https://` fail-fast check in `ServiceRuntime.init` (`runtime.blood:375-409`, inside `match env_res` at `398-407`), reusing `vein.http.has_ascii_prefix_ci(ep, "https://")`, printing an actionable `tls_disabled` stderr hint pointing to a local `http://` collector or Layer 0 proxy, and returning `.Exit(1u8)`, with regression tests in `http_tests.blood` asserting `"https://..."` and `"HTTPS://..."` fail fast with `.Exit(1u8)`.
    *   **Contingent on Probe 4 (empty endpoint):** Delete `build_otlp_config_from_env` (`otlp.blood:30-41`) and update `runtime.blood:378` plus all 7 calls in `http_tests.blood:2465-2496` (keeping empty/whitespace tests at `http_tests.blood:2477-2479` and `TRACES_ENDPOINT` override at `http_tests.blood:2481-2488`) if upstream rejects empty/whitespace endpoints; otherwise retain the 10-line guard.
    *   **Contingent on Probe 4 (retries):** Update `clamp_otlp_exporter_config` to remove `out.max_retries = 0u32`; keep `rt.otlp_config` clamped to full `otlp_shutdown_timeout_ms` in `ServiceRuntime.init` (`runtime.blood:400`), delete only the redundant re-clamp at `runtime.blood:705`, pass `clamp_otlp_exporter_config(cfg, rt.otlp_shutdown_timeout_ms / 2u64)` **only** to `otlp_cfg_ch` at `runtime.blood:662`, update the stale comment at `runtime.blood:689-692`, and keep `max_retries = 0u32` inside Stage 5a `flush_traces_bounded` (`otlp.blood:71-72`). If Probe 4 shows `flush_shared_batch` statically requires `std.sys.Random`, thread `std.sys.Random` into `run_otlp_export_loop`, `flush_traces_bounded`, `serve_otlp_core`, and `ServiceRuntime.serve_with_otlp`; fall back to `max_retries = 0u32` if `timeout` does not bound sleeps. Add regression tests in `http_tests.blood` verifying steady-state half-timeout clamping while `rt.otlp_config` retains full `otlp_shutdown_timeout_ms`.

#### 20. `docs/upstream-blood.md` (Modify — Slice 2)
*   **Type / Scope:** Upstream Blood tracker.
*   **Proposed Changes:** Update baseline to `v0.4.0` on Blood `0.0.28` (`#43475fb3`, store vintage `#b6a0044a`); move `has_dotfile_segment` (and `otlp.blood` empty-endpoint guard if Probe 4 retires it) from Section 2.1 to Section 4 (**Retired**); update **Section 1.1** for `pkg/tls.awslc` (replacing `pkg/tls.openssl`), **Section 1.2** for `pkg/crypto.awslc` (replacing `pkg/crypto.openssl`), and **Section 1.4** for `mcp.http` (transport shipped, package still `(early)`), keeping `headers.blood` and `scripts/fmt-check.sh` active and updating `BodyPlan.Spool` and `cli.Attrs.choices` per Probe 5.

#### 21. `docs/DECISIONS.md` (Modify — Slice 3)
*   **Type / Scope:** Architecture Decision Records (`ADR-026`).
*   **Proposed Changes:** Add `ADR-026: Blood 0.0.28 Upgrade, tls.Disabled / crypto.Crypto Security Boundary, AWS-LC Hard-Ban & Stopgap Retirement` documenting the 3-tier security matrix, `tls.Disabled` absorption in `vein.http`, `vein.auth` per-primitive `crypto.Crypto` vs. `std.crypto.argon2id` split, stateless `doctor.blood` allowlists + `grants:` checks, and `serve_static` retirement, with Summary Index cross-links refining `ADR-001`, `ADR-009`, `ADR-023`, `ADR-024`, and `ADR-025`.

#### 22. Governance, Contributor & Consumer Docs (`docs/PHILOSOPHY.md`, `AGENTS.md`, `SECURITY.md`, `PLAN.md`, `README.md`, `ROADMAP.md`, `skills/vein/SKILL.md`, `docs/designs/README.md`, `cmd/vein-cli/guide.blood`, `scripts/fmt-check.sh`, `.agents/{workflow.md,agents/vein-reviewer.md,skills/vein-dev/SKILL.md}`, `.github/ISSUE_TEMPLATE/bug.yml`) (Modify — Slice 3)
*   **Type / Scope:** Repo documentation, CLI guides, skill cheat sheets, and agent workflow rules.
*   **Proposed Changes:**
    *   Update Blood pin (`0.0.28`, `#43475fb3`, store vintage `#b6a0044a`) and `ADR-026` security matrix across all listed files (including the Blood version comment in `scripts/fmt-check.sh` and `.github/ISSUE_TEMPLATE/bug.yml`).
    *   Deduplicate the verbatim 18-symbol denylist in `docs/PHILOSOPHY.md` §3 and `AGENTS.md` (`## Security Boundary`) to reference `cmd/vein-cli/doctor.blood` (documented in `ADR-026` and `SECURITY.md`); remove `serve_static` from `docs/PHILOSOPHY.md:13` and `PLAN.md:28` (pending Probe 3).
    *   Keep `skills/vein/SKILL.md <= 250` lines (adding "Write This / Not" rows for `tls.Disabled` vs. `tls.awslc`/`crypto.awslc`, direct `http.serve_file`, `sql.sqlite` `.Random`, `sql.pg` `tls.Disabled` + `crypto.Unaudited`, `Grant.source`, and `banned_knob_name`).
    *   Update `cmd/vein-cli/guide.blood` topics `db`, `auth`, `middleware` (`guide.blood:14`, replacing `serve_static`), and `traps`; update `.agents/skills/vein-dev/SKILL.md` ADR range (`ADR-001`–`ADR-026`) and build list; update status and linked issues for `vein-v040-roadmap.md` in `docs/designs/README.md`.

#### 23. Documentation Site (`site/{pages,layout,home_view,benchmarks_view,site_tests}.blood` & `site/content/{index,quickstart,http-query,web,guides,packages,upgrading,security,auth,data-sql,observability,cli-testing,agent-setup,benchmarks}.md`) (Modify — Slice 3)
*   **Type / Scope:** Static-first pure-Blood documentation site (`vein-docs`).
*   **Proposed Changes:** Sync Blood `0.0.28` references, `ADR-026` security boundary and AWS-LC rationale, direct `http.serve_file` (`DotfilePolicy`, including replacing `vein.http.serve_static(...)` in `site/home_view.blood:15`), `sql.sqlite` `.Random` + `sql.pg` (`tls.Disabled` + `crypto.Unaudited`) recipes, `vein.auth` `crypto.Crypto` requirements, `connect_ws_tcp` (`tls.Disabled` in `site/content/cli-testing.md`), and `otel.Locality`/`build_resource_from_env` docs. Update Blood `0.0.28` assertions in `site/site_tests.blood` (deferring `v0.3.0 -> v0.4.0` release strings in `site/` to Slice 4 so tests stay green through Slice 3).

#### 24. Release Prep (`cmd/vein-cli/main.blood`, `CHANGELOG.md`, `ROADMAP.md`, `cmd/vein-cli/cli_tests.blood`, `site/{layout,pages,home_view,site_tests}.blood`, `site/content/{index,quickstart,upgrading,packages,guides,cli-testing,agent-setup}.md`) (Modify — Slice 4)
*   **Type / Scope:** Version bump and release notes.
*   **Proposed Changes:** Update `VEIN_VERSION` from `"0.3.0"` to `"0.4.0"` in `cmd/vein-cli/main.blood`, add `## [0.4.0]` (including breaking-change notes for `vein.auth` `crypto.Crypto` and `vein.http.serve_static` removal if retired by Probe 3) to `CHANGELOG.md`, update `ROADMAP.md`, `cli_tests.blood`, and all `site/` `v0.3.0 -> v0.4.0` release strings together (leaving historical benchmark provenance intact in `site/benchmarks_view.blood` and `site/content/benchmarks.md`), run `./scripts/security-check.sh deep` on the Slice 4 `release/v0.4.0` PR before merging, and cut annotated tag `v0.4.0` after merge.

### Verification Plan

*   **Slice 0 Empirical Gate:** Execute Probes 1–6 on installed Blood `0.0.28` (`~/.blood/toolchains/v0.0.28`) and record observed outputs in `docs/spike-notes.md` before finalizing Slices 1–2.
*   **Compilation, Static Analysis & Dead-Code Checks:**
    *   `./scripts/fmt-check.sh` exits `0`.
    *   `blood --json check` exits `0` across all workspace members (`pkg/vein/*`, `cmd/*`, `examples/*`, `benchmarks/vein`, `site`).
    *   `blood lint` exits `0` with `0` warnings (`{"lexicon": true}`, `unwired_export`, `banned_knob_name`).
    *   `blood lint --dead` reports `0` dead definitions and zero test-only public APIs without a production caller in its `"only tests use it"` report.
*   **Unit, Property & Integration Tests:**
    *   `blood test` passes across all workspace packages, including:
        *   `pkg/vein/trace/trace_tests.blood` (`build_resource_from_env` exact-value + single-entry `service.name` across all precedence cases + `otel.Locality`).
        *   `pkg/vein/http/{http_tests,security_tests}.blood` (dotfile matrix under `http.serve_file`, `otel.Locality`, fail-fast `https://` OTLP init, steady-state OTLP retries, and empty-endpoint regression).
        *   `pkg/vein/auth/auth_tests.blood` & `examples/auth-api/auth_tests.blood` (`crypto.Unaudited`, `jwt.Error.Crypto` mapping, and `sql.sqlite` `.Random`).
        *   `cmd/vein-cli/cli_tests.blood` (`ADR-026` allowlists, AWS-LC messages, `rename:` on `tls`/`crypto`/`http`, `workspace.blood` and standalone `package.blood` `grants:`, `pre_audit_blood_crypto`, and `vein new` scaffold checks).
        *   `site/site_tests.blood` (static export, `Cache-Control` on static assets, and updated Blood `0.0.28` / `v0.4.0` assertions).
*   **Full Repo Finish Gate & Security Suite:**
    *   `./scripts/regen.sh` produces zero diff on generated `registry.json`/`openapi.json` artifacts.
    *   `./scripts/check.sh` exits `0` end-to-end (builds `vein-cli`, all 4 examples, `vein-docs` + `--export-static`, runs `vein doctor --strict` on the workspace [exit `0`, only expected `examples/auth-api` advisories] and on standalone `demo` [exit `0`, zero warnings], verifies zero OpenAPI/Caddyfile drift, checks `package.lock` hermeticity, and runs the offline `vein new demo` smoke test with `blood pkg lock --offline`).
    *   `./scripts/security-check.sh pr` exits `0` (`--asan`, `--ubsan`, and VM `--fuzz` on `pkg/vein/{http,log,auth,config,trace}`); `./scripts/security-check.sh deep` (`--tsan`, `--release`) passes on the Slice 4 `release/v0.4.0` PR before merging and tagging `v0.4.0`.
*   **Lockfile Hermeticity Check:** `! grep -E 'awslc|allow_ffi' package.lock` (or `allow_ffi:\s*true` if Blood `0.0.28` emits `allow_ffi: false`) exits `0` (enforced inside `scripts/check.sh`).
*   **Doc-Cap Check:** `wc -l skills/vein/SKILL.md` stays `<= 250` lines.

--------------------------------------------------------------------------------

*Drafted with EGM*
