# Vein `v0.2.0` Pre-Alpha Stabilization, POSIX Platform Matrix & Test Hardening

*   **Author:** Khanh Le
*   **Status:** Implemented
*   **Date:** 2026-12-27
*   **Linked Milestone / Context:** Pre-release stabilization before tagging `v0.2.0` (`#38`, `#39`, `#40`, `#41`; follow-up to `#25`–`#29` and [vein-v020-boundary.md](./vein-v020-boundary.md), covering `ADR-024` in [DECISIONS.md](../DECISIONS.md))

--------------------------------------------------------------------------------

## Overview

Vein's planned `v0.2.0` boundary changes (`#25`–`#29`, `ADR-024` in [DECISIONS.md](../DECISIONS.md)) are already merged to `main`, but the repository is not yet ready to tag and publish `v0.2.0`. This design defines a zero-new-feature stabilization pass on Blood `v0.0.23` to produce a verified pre-alpha release across modern POSIX platforms.

The work closes four readiness gaps:

1.  **Fix release automation and reconcile version drift** so tagging `v0.2.0` verifies `VEIN_VERSION`, publishes consolidated `CHANGELOG.md` notes, marks `v0.*` as GitHub pre-releases, and ships all three Blood-supported CLI targets.
2.  **Formalize and test the POSIX-only platform matrix** (`linux-x86_64`, `linux-arm64`, `macos-arm64`; Windows and `macos-x86_64` explicitly unsupported) across docs, CI, release artifacts, and Unix socket path-length validation.
3.  **Expand bug-finding test coverage without inflating PR CI latency**, adding VM-safe fuzz targets, `verify.property` invariants, deeper `pkg/vein/auth` and `examples/auth-api` tests, zero-`sleep` concurrency and Stage 5a (OTLP trace flush before Stage 5b async-log drain) fault-injection tests, full `vein new` build+test smoke checks, and tiered `--tsan` / `--release` / multi-target sanitizer runs.
4.  **Fix verified runtime defects and hot-path inefficiencies behind those tests** (`redirect` non-ASCII `Location` handling, `reap_finished_ws` quadratic task-vector rebuilds, plus any defects surfaced by the expanded suite).

## The Problem

Four classes of defects and blind spots block a `v0.2.0` release:

1.  **Broken release pipeline and conflicting version metadata:** `.github/workflows/release.yml` runs `sed` against `cmd/vein-cli/main.blood` looking for a string literal inside `cli.with_version(move spec, "...")`. Because `main.blood` now references `pub const VEIN_VERSION: str = "0.1.0"`, the `sed` command outputs an empty string and aborts the workflow. `.github/workflows/release.yml` also flags only hyphenated tags (`*-*`) as `--prerelease` (so `v0.2.0` would publish as a regular release despite being pre-alpha), omits `linux-arm64` even though `.github/actions/setup-blood/action.yml` already supports it, leaves `verify` and `publish` on floating `ubuntu-latest`, omits `"${PRERELEASE_FLAG[@]}"` on `gh release edit`, and extracts only `## [0.2.0]` from `CHANGELOG.md` — omitting `pkg/vein/auth` (`ADR-023`) and `site/` (`ADR-022`), which sit under an untagged `## [0.1.1]` heading. `README.md`, `ROADMAP.md`, `PLAN.md`, `SECURITY.md`, `AGENTS.md`, `skills/vein/SKILL.md`, and `site/` also retain mixed `v0.1.0` / `0.2.0-dev` references.
2.  **Untested POSIX platform claims and unguarded macOS `sun_path` limit:** Vein targets modern Linux and macOS only (matching Blood `v0.0.23`'s `linux-x86_64`, `linux-arm64`, and `macos-arm64` archives), yet `.github/workflows/ci.yml` runs only on `ubuntu-latest` (`linux-x86_64`). `macos-arm64` is never tested in CI (only compiled during release), `linux-arm64` is neither tested nor released, no doc states Blood `v0.0.23`'s OS/arch/CPU floors or Windows exclusion, and neither `vein.config.validate_runtime_config` nor CLI `--unix` override handling in `pkg/vein/http/runtime.blood` rejects `server.unix_socket` paths exceeding macOS's 103-byte `sun_path` payload limit.
3.  **Thin bug-finding coverage across parsers, auth, concurrency, and scaffolds:** The repository currently runs only 4 `@tag("fuzz")` tests at 100 iterations each and 2 `verify.property` tests (both in `pkg/vein/core`). `extract.blood` (`decode_query`, `decode_form`, `path_param`, `redirect`, `serve_static`), `routes.blood`, `vein.config` decoders, `vein.trace` W3C header parsing, and `vein.auth` `parse_phc` have no fuzz targets. `pkg/vein/auth` (~1,087 LOC) has only 5 tests and `examples/auth-api` has 1 test. Concurrency races (`QueryCache` stampede + `invalidate_route`, `WsHub` concurrent join/broadcast/evict/leave, `PasswordHasher` contention) and Stage 5a OTLP failure inside `ServiceRuntime.serve_with_otlp` are untested end-to-end. Blood `v0.0.23`'s `--tsan` and `--release` (`-O3`) test modes are unused. Finally, `scripts/check.sh`'s offline `vein new demo` check strips `grants:` (transitive Blood capability permissions) from the generated manifest, ignores `--preset production-proxy`, and stops at `blood check` without running `blood lint`, `blood lint --dead`, `blood test`, or `blood build`.
4.  **Verified runtime defects and avoidable hot-path overhead:**
    *   `vein.http.redirect` (`pkg/vein/http/extract.blood:63-84`, byte check line `73`) rejects bytes `< 0x21` and `0x7f` but allows bytes `>= 0x80` (including C1 controls `U+0080..U+009F`). Because `http.Response.with_header` silently drops invalid header values, `redirect` can return a `30x` response missing its `Location` header.
    *   `reap_finished_ws` (`pkg/vein/http/server.blood:33-54`) allocates and rebuilds the entire `active` WebSocket task vector for every completed `done_id` (`O(K * N)` work per disconnect burst).

## Goals

*   **Single-source `v0.2.0` release automation:** Parse `VEIN_VERSION` from `cmd/vein-cli/main.blood` in `.github/workflows/release.yml`, mark `v0.*` (and hyphenated) tags as `--prerelease` on both create and edit paths, ship all three POSIX CLI targets (`linux-x86_64`, `linux-arm64` with `BLOOD_CPU=generic`, `macos-arm64`), bump `VEIN_VERSION` to `"0.2.0"`, roll untagged `0.1.1` entries into `## [0.2.0]` in `CHANGELOG.md`, retire `0.1.x` as unsupported in `SECURITY.md`, and sync stale `v0.1.0`/`0.2.0-dev` strings across docs and the docs site.
*   **Explicit, CI-tested POSIX-only platform matrix:** Document Blood `v0.0.23`'s supported targets and CPU floors (`linux-x86_64`, `linux-arm64`, `macos-arm64`; Windows and `macos-x86_64` explicitly unsupported) in `README.md`, `SECURITY.md`, and `site/`; enforce the portable 103-byte `unix_socket` cap uniformly across config and CLI `--unix`; run `./scripts/check.sh` on all three targets in `.github/workflows/ci.yml`; and cache Blood packages via `BLOOD_CACHE_DIR`.
*   **High-signal, deterministic bug-finding test suite:** Add VM-safe grouped `@tag("fuzz")` targets (within Blood's 64 MiB bytecode VM limit) across `http`, `config`, `trace`, and `auth` (alongside existing `log`), add `verify.property` tests for `http` and `config`, expand `pkg/vein/auth` and `examples/auth-api` edge-case coverage, add zero-`sleep` concurrency and Stage 5a→5b OTLP fault-injection tests, and upgrade `scripts/check.sh`'s offline `vein new` smoke test to verify `grants`, lint, dead-code, tests, build, and preset parity.
*   **Tiered CI with verified sanitizer and release-build checks:** Complete Phase 0 (pre-implementation probe) verification on remote GitHub Actions runners (`ubuntu-24.04`, `ubuntu-24.04-arm`, `macos-15`) after the already-passed local `macos-arm64` probes; unify checks in `./scripts/security-check.sh [pr|deep]`; keep PR checks bounded to 3-target `./scripts/check.sh` plus Linux `security-check.sh pr` (`--asan`, `--ubsan`, `--fuzz 200`, no `--tsan`/`--release`/`15s` fuzz); and run `security-check.sh deep` on `push` to `main`, `workflow_dispatch`, and release tags.
*   **Test-guarded runtime fixes:** Pair bug fixes (`unix_socket <= 103`, `redirect` visible-ASCII and value-length check) with their regression tests in the same slice/PR; refactor `reap_finished_ws` to in-place `swap_remove` with zero per-completion vector reallocations; and remove the duplicate doc comment in `server.blood`.

## Non-Goals

*   **No new framework features or public APIs:** Zero new packages, handler abstractions, CLI subcommands/flags, or `v0.3.0` API redesigns (`vein.grpc`, `vein.gql`, and Redis remain deferred in [ROADMAP.md](../../ROADMAP.md) under `Backlog — Future Tracks`).
*   **No Windows or `macos-x86_64` support:** Vein tracks the three POSIX targets shipped by Blood `v0.0.23`.
*   **No platform checks in `vein doctor`:** Keep `vein doctor` strictly a static manifest/code auditor (`ADR-019`).
*   **No bumping sample app API versions:** Keep `examples/*/schema.blood` `Registry.new(..., "0.1.0")` as independent sample API versions so 8 generated `registry.json`/`openapi.json` files do not churn.
*   **No `canonicalize_json` rewrite or benchmark regeneration:** `canonicalize_json` is not defective (`57.4k–58.4k` RPS at `6.6 MiB` RSS); defer its cursor-sort refactor and 6-file benchmark refresh to a post-`v0.2.0` performance PR.
*   **No Blood `v0.0.24` toolchain upgrade:** Keep `v0.2.0` pinned on Blood `v0.0.23`; defer upgrading to Blood `v0.0.24+` to a dedicated post-`v0.2.0` bump.
*   **No blocking `v0.2.0` on upstream Blood `v0.0.23` toolchain bugs:** If Phase 0 reveals an upstream Blood `--tsan`, `--release`, or platform sanitizer defect, document it in `docs/spike-notes.md` and scope the affected CI cell to advisory rather than stalling `v0.2.0`.

## Open Questions

Two remote GitHub Actions runner facts remain for Phase 0 CI verification on the Slice 0 PR (via `workflow_dispatch` on `security-deep`):

*   **Question 1 (Linux `x86_64` & `arm64` TSan/sanitizer runtime):** Do `blood test --tsan --skip-tag fuzz` and `--asan`/`--ubsan` (`--skip-tag fuzz` runs native sanitizer builds instead of the bytecode VM) pass on GitHub-hosted `ubuntu-24.04` (verifying Linux ASLR `mmap_rnd_bits` compatibility) and `ubuntu-24.04-arm`?
*   **Question 2 (GitHub Actions macOS runner label & VM cap scope):** Does `macos-15` pass all Blood `v0.0.23` sanitizers and `--tsan` on GitHub Actions, and is Blood's 64 MiB VM cap enforced per test function or per `blood test --fuzz` invocation?

### Resolved Local Probes

Verified locally on `macos-arm64` with `BLOOD_TOOLCHAIN=0.0.23`:

*   `blood test --tsan --skip-tag fuzz pkg/vein/http pkg/vein/auth pkg/vein/log pkg/vein/trace`: **55/55 passed (10s)**.
*   `blood test --release --skip-tag fuzz pkg/vein/core pkg/vein/http pkg/vein/auth pkg/vein/log pkg/vein/trace pkg/vein/test cmd/vein-cli`: **81/81 passed (15s)**.
*   `blood test --release --skip-tag fuzz examples/tasks-api examples/auth-api site`: **13/13 passed**.
*   `blood test --tsan --skip-tag fuzz examples/tasks-api examples/auth-api site`: **13/13 passed**.
*   `blood test --asan`, `--ubsan`, and `--fuzz 1s --tag fuzz pkg/vein/log` (**895 cases / 1s**, `corpus=47 edges=1295`): all exited `0`.
*   `std.json.Cursor.skip_value` enforces internal `MAX_DEPTH` with zero heap allocations, and `std.json.check_depth_at` is a zero-alloc SWAR upfront guard.
*   `http.Response.with_header` returns the response unchanged when `name` or `value` is invalid.

## Critical User Journeys (CUJs)

### CUJ 1: Cutting and Publishing the Pre-Alpha `v0.2.0` Release

*   **Given:** `VEIN_VERSION` is `"0.2.0"` in `cmd/vein-cli/main.blood`, `CHANGELOG.md` consolidates all post-`v0.1.0` changes (including untagged `0.1.1`) under `## [0.2.0]`, and `main` passes `./scripts/check.sh` and `./scripts/security-check.sh deep`.
*   **When:** The maintainer pushes annotated tag `v0.2.0`.
*   **Then:** `.github/workflows/release.yml` parses `VEIN_VERSION` in Python (matching tag `v0.2.0`), extracts `## [0.2.0]` release notes, passes the `verify` gate (`./scripts/check.sh` + `./scripts/security-check.sh deep` on `ubuntu-24.04`), builds and smoke-tests `--opt` CLI binaries on `linux-x86_64`, `linux-arm64` (`BLOOD_CPU=generic`), and `macos-arm64`, generates combined `SHA256SUMS.txt` + build provenance attestations, and publishes the GitHub Release flagged `--prerelease`.

### CUJ 2: Contributor Opening a Pull Request With Cross-Platform Coverage

*   **Given:** A contributor or coding agent opens a PR targeting `main`.
*   **When:** `.github/workflows/ci.yml` runs on the PR.
*   **Then:** All three supported targets (`linux-x86_64`, `linux-arm64`, `macos-arm64`) run `./scripts/check.sh` using cached Blood toolchains and `$HOME/.cache/blood/v1/pkgs` packages (including full `vein new` `lint`/`dead`/`test`/`build` smoke checks on `--preset production-proxy` plus `diff -rq` parity against `--preset minimal`), and `linux-x86_64` runs the `security` job (`./scripts/security-check.sh pr`: `--asan`, `--ubsan`, `--fuzz 200`, excluding `--tsan`, `--release`, and `15s` fuzzing).

### CUJ 3: Deep `main`, Manual, and Release Bug Hunting

*   **Given:** A merge lands on `main`, a maintainer triggers `workflow_dispatch` (including Phase 0 on the Slice 0 PR branch), or a release tag triggers `release.yml`.
*   **When:** Deep verification runs `./scripts/security-check.sh deep`.
*   **Then:** Blood executes extended VM `--fuzz 15s` once on `ubuntu-24.04` across all 5 fuzz-bearing packages (within the 64 MiB VM cap), workspace-wide native `--release` (`-O3`), `--tsan`, `--asan`, and `--ubsan` runs across all three targets — failing the build on any reachable memory error, data race, optimizer regression, or parser crash on covered paths.

### CUJ 4: Running a Vein Service Under Malformed Inputs, macOS Paths, and Concurrent Load

*   **Given:** A developer deploys or tests a Vein `v0.2.0` service on `macos-arm64` or Linux (`linux-x86_64`, `linux-arm64`).
*   **When:** The service receives (a) a `VEIN_UNIX_SOCKET` or CLI `--unix` path longer than 103 UTF-8 bytes (or containing NUL), (b) a `redirect(303, ...)` target containing non-ASCII bytes (`>= 0x80`) or exceeding `with_header`'s length limit, (c) concurrent `QUERY` cache stampedes interleaved with `invalidate_route`, (d) concurrent `WsHub` joins/broadcasts/evictions/disconnects, (e) concurrent `PasswordHasher` verification bursts, or (f) an OTLP collector failure during `ServiceRuntime.serve_with_otlp` `SIGTERM` shutdown.
*   **Then:** Config loading fails fast on `unix_socket.len() > 103` or embedded NUL; `redirect` returns `400 invalid_redirect` instead of emitting a `Location`-less `30x`; concurrent `QueryCache`, `WsHub`, and `PasswordHasher` workloads complete with zero panics, data races, or leaked handles; `reap_finished_ws` uses in-place `swap_remove` with zero per-completion vector reallocations; and Stage 5a OTLP failure logs `vein.trace.otlp_flush_failed` and drains before Stage 5b closes `AsyncDrain`.

## Technical Plan (Architecture)

This stabilization pass preserves Vein's package DAG (`core -> config/log -> trace -> http -> auth/test`, `vein-cli -> core`) and adds zero production `deps` or `caps` (Blood manifest capabilities).

```mermaid
flowchart TD
    PR["Pull Request to main"] --> M3["CI Matrix: check\n(ubuntu-24.04, ubuntu-24.04-arm, macos-15)\n./scripts/check.sh"]
    PR --> SEC_PR["CI job: security (PR only)\n(ubuntu-24.04)\n./scripts/security-check.sh pr"]

    MAIN["push: main / workflow_dispatch"] --> M3
    MAIN --> SEC_DEEP_LIN["security-deep (ubuntu-24.04):\n./scripts/security-check.sh deep"]
    MAIN --> SEC_DEEP_OS["security-deep (ubuntu-24.04-arm, macos-15):\nVEIN_SKIP_FUZZ=1 ./scripts/security-check.sh deep"]

    TAG["Annotated tag v0.2.0"] --> REL_VER["release.yml verify (ubuntu-24.04):\nPython VEIN_VERSION + CHANGELOG\n+ check.sh + security-check.sh deep"]
    REL_VER --> REL_BUILD["3-Target CLI Build (--opt):\nlinux-x86_64, linux-arm64 (BLOOD_CPU=generic), macos-arm64"]
    REL_BUILD --> REL_PUB["publish (ubuntu-24.04, tag refs only):\nSHA256SUMS.txt + Provenance\n+ GitHub Release (--prerelease for v0.*)"]
```

### 1. Release Automation, Version Single-Sourcing & POSIX Platform Matrix

*   **Package caching (`.github/actions/setup-blood/action.yml`):** Pin `BLOOD_CACHE_DIR=$HOME/.cache/blood` in `$GITHUB_ENV` (Blood `v0.0.23` reads locked packages from `<BLOOD_CACHE_DIR>/v1/pkgs/`, not `~/.blood/store`). Cache `$HOME/.cache/blood/v1/pkgs` with `actions/cache@v4` when `inputs.fetch-packages == 'true'`, skipping `blood pkg fetch` on exact `cache-hit == 'true'`.
*   **Release pipeline (`.github/workflows/release.yml`):** Replace broken `sed` regexes with Python parsing of `pub const VEIN_VERSION` in `cmd/vein-cli/main.blood`, run `./scripts/security-check.sh deep` in `verify`, pin `ubuntu-24.04` on `verify`, Linux x64 `build`, and `publish`, expand `build` to `linux-x86_64`, `linux-arm64` (`BLOOD_CPU=generic`), and `macos-arm64` (`macos-15`), and apply `--prerelease` to `v0.*` and hyphenated tags on both `gh release create` and `gh release edit`. Replace `README.md`'s hardcoded release badge with a dynamic shields.io GitHub Release badge (`include_prereleases`) instead of running a brittle `-dev` grep.
*   **Platform floors (Blood `v0.0.23`):** `linux-x86_64` (`ubuntu-24.04`, `x86-64-v3`), `linux-arm64` (`ubuntu-24.04-arm`, `Armv8.2+dotprod`; distributed CLI compiled with `BLOOD_CPU=generic`), and `macos-arm64` (`macos-15`, Apple Silicon). Windows and `macos-x86_64` are unsupported.
*   **Version & docs sync:** Bump `VEIN_VERSION` to `"0.2.0"`, roll untagged `## [0.1.1] - 2026-12-26` into `## [0.2.0]`, retire `0.1.x` in `SECURITY.md`, sync top-level docs, `AGENTS.md`, `skills/vein/SKILL.md`, and `site/` content. Keep `examples/*/schema.blood` at `"0.1.0"`.

### 2. Tiered CI & Parameterized Scripts

*   **`scripts/security-check.sh [pr|deep]`:** Single script shared across local runs, PR CI, `main`/`workflow_dispatch` CI, and `release.yml`, with one override (`VEIN_SKIP_FUZZ=1`, default `0`). Both modes run workspace-wide `--asan`, `--ubsan` (with `--skip-tag fuzz`); `pr` adds `--fuzz 200 --tag fuzz <fuzz-pkgs>`; `deep` adds workspace-wide `--tsan` and `--release` (`--skip-tag fuzz`) and replaces `--fuzz 200` with a single `--fuzz 15s --tag fuzz <fuzz-pkgs>` invocation when `VEIN_SKIP_FUZZ=0`.
*   **`.github/workflows/ci.yml`:** Keep existing job ID `security` gated to `if: github.event_name == 'pull_request'` to avoid duplicate `main` runs and ruleset churn; expand `check` into a 3-target matrix (`ubuntu-24.04`, `ubuntu-24.04-arm`, `macos-15`; note GitHub Ruleset required-check update for matrix-expanded names); drop daily 3-target `schedule` cron; add `timeout-minutes` (`20` for `check`/`security`, `30` for `security-deep`/`verify`); and use concurrency group `ci-${{ github.ref }}-${{ github.event_name }}`.
*   **Offline `vein new` smoke test (`scripts/check.sh`):** Probe standalone `Package` (`.Git -> .Path`, preserving `toolchain:` and `grants:`) in Slice 0; if Blood requires `workspace.blood`, assert all 4 generated `Grant` entries before stripping. Run package-scoped `check`/`lint`/`lint --dead`/`test`/`build -o "$TMPDIR_BUILD/demo-proxy"`/`doctor --strict` once on `--preset production-proxy`, keep the `deploy/Caddyfile` diff check, and assert `diff -rq` (excluding `deploy/`) matches `--preset minimal`.

### 3. Expanded Zero-Feature Bug-Finding Test Architecture

Adding `Dep { name: "verify", source: .Blood }` to `test_deps` in `pkg/vein/config/package.blood` and `pkg/vein/http/package.blood` leaves production `deps` and `caps` unchanged. Keep ~1 grouped `@tag("fuzz")` test per fuzz-bearing package (5 total: `http`, `log`, `auth`, `config`, `trace`).

| Layer | Target Packages | Mechanism & Bug Classes Targeted |
|---|---|---|
| **VM `@tag("fuzz")` (bounded inputs `<= 256-byte` / `<= 512-byte`)** | `pkg/vein/http`, `pkg/vein/log` *(existing fuzz target)*, `pkg/vein/config`, `pkg/vein/trace`, `pkg/vein/auth` | Crash-freedom, panics, slice/UTF-8 bounds, and invariants across `extract.blood`, `routes.blood`, `serve_static` (`MemFs`), `config` value parsers (`CommaList.from_config`, not `.parse`), W3C trace header parsing (`traceparent`/`tracestate`/`baggage`) and credential-stripped URLs, and `auth.parse_phc` only (never Argon2id KDF). |
| **Property tests (`verify.property`)** | `pkg/vein/http`, `pkg/vein/config` | `QueryCache.compute_key` determinism, key-order invariance, and tenant `scope_key` isolation; `CookiePolicy`/`CsrfPolicy` invariants; `redirect` ASCII/length preservation; `DurationMs`/`ByteSize` overflow bounds; `unix_socket` 103-byte/NUL boundaries. |
| **Auth & example edge-case tests** | `pkg/vein/auth`, `examples/auth-api` | `HS384`/`HS512`, `nbf`/skew boundaries, `scp` arrays, `tenant_claim`, `expected_typ`/`iss`/`aud`/`kid` failures, `JwtConfig`/`SessionConfig` bounds, `PasswordHasher` parallelism `p > 1` / caps / clamping, and focused `examples/auth-api` tests (including `POST /items/search` HTTP `QUERY` fallback). |
| **Zero-`sleep` concurrency & fault injection** | `pkg/vein/http`, `pkg/vein/auth` | Channel-barrier `QueryCache` stampede + `invalidate_route`; multi-task `WsHub` stress under `--tsan`/`--asan`; multi-worker `PasswordHasher` invariant stress; and `ServiceRuntime.serve_with_otlp` Stage 5a `503` (enqueuing a non-probe span before `SIGTERM`) draining `vein.trace.otlp_flush_failed` through Stage 5b `AsyncDrain`. |

### 4. Test-Guarded Runtime Fixes & Invariants

1.  **Uniform 103-byte `unix_socket` guard (`pkg/vein/config/runtime.blood`, `pkg/vein/http/runtime.blood`, `pkg/vein/http/server.blood`):** Parse CLI `--unix` before `load_runtime_config` and route it via `LoadOptions.overrides` so env, TOML, and CLI share one validator. Enforce raw UTF-8 byte length (`str.len()`) `<= 103u64` (uniformly across Linux and macOS) and reject embedded NUL bytes (`0x00`); treat `.Some("")`/whitespace as unset TCP mode; trim consistently before `bind_unix`; add a 103-byte macOS `sun_path` hint in `serve_unix_core`'s `report_startup_error` for direct callers.
2.  **`redirect` visible-ASCII & length safety (`pkg/vein/http/extract.blood:63-84`):** Reject `b < 0x21u8 || b >= 0x7fu8` (line `73`) and verify `http.Response.with_header`'s max value-length limit during implementation, enforcing any matching cap with `400 invalid_redirect`.
3.  **`reap_finished_ws` in-place reaping (`pkg/vein/http/server.blood:33-54`, `663-664`):** Replace per-completion vector copies with in-place linear scan + fallible `match try active.swap_remove(idx)` (zero per-completion vector reallocations). Delete the duplicate doc comment line at `663-664`.

## Alternatives Considered

### Alternative A: Add OS and Unix Socket Platform Checks to `vein doctor`

*   **Pros:** Surfaces POSIX/macOS `sun_path` constraints inside the same `vein doctor --strict --json` report developers already run locally.
*   **Cons:** Mixes static source/manifest auditing with runtime host checks, adds heuristic scanning for socket paths typically set via runtime env vars (`VEIN_UNIX_SOCKET`), and duplicates runtime config validation.
*   **Reason for Rejection:** Blood `v0.0.23` has no Windows toolchain and `vein doctor` is strictly a static manifest/code auditor (`ADR-019`). Platform support policy belongs in `README.md`, `SECURITY.md`, `site/`, and CI/release matrices, while `unix_socket.len() <= 103` is enforced in `vein.config.validate_runtime_config` and routed through `LoadOptions.overrides`.

### Alternative B: Run Full ASan, UBSan, TSan, `--release`, and Extended VM Fuzzing on Every PR Across All Three Targets

*   **Pros:** Catches every sanitizer, data-race, optimizer, and fuzzing regression before merge on every supported platform.
*   **Cons:** Multiplies PR wait time and runner congestion across three targets during rapid pre-alpha iteration.
*   **Reason for Rejection:** Splitting PR checks (3-target `./scripts/check.sh` + Linux `./scripts/security-check.sh pr` with `--fuzz 200`) from `main`, `workflow_dispatch`, and release deep runs (`./scripts/security-check.sh deep`) keeps PR wait times bounded while running the full matrix before every release.

### Alternative C: Run Extended VM `--fuzz` on All Three Targets in Deep CI

*   **Pros:** Symmetrical CI job definitions across `ubuntu-24.04`, `ubuntu-24.04-arm`, and `macos-15`.
*   **Cons:** Wastes macOS and ARM64 runner minutes executing identical platform-agnostic Blood VM bytecode tapes three times.
*   **Reason for Rejection:** Blood's VM tape execution is arch-independent, so running extended `--fuzz 15s` once on `ubuntu-24.04` gives equivalent bug coverage while `ubuntu-24.04-arm` and `macos-15` deep jobs run native `--asan`, `--ubsan`, `--tsan`, and `--release` (`VEIN_SKIP_FUZZ=1`).

### Alternative D: Publish `v0.2.0` as a Regular Release and Keep Untagged `0.1.1` Separate in `CHANGELOG.md`

*   **Pros:** Matches `v0.1.0`'s non-prerelease GitHub Release badge and requires fewer edits to `CHANGELOG.md`.
*   **Cons:** Advertises a pre-alpha release as stable "Latest" on GitHub, and because `release.yml` extracts only `## [0.2.0]`, keeping an untagged `## [0.1.1]` section omits `pkg/vein/auth` (`ADR-023`) and `site/` (`ADR-022`) from the `v0.2.0` GitHub Release notes.
*   **Reason for Rejection:** Marking `v0.*` tags `--prerelease` aligns GitHub Releases with Vein's pre-alpha policy, and rolling untagged `0.1.1` entries into `## [0.2.0]` keeps `CHANGELOG.md` aligned with published tags (`v0.1.0` -> `v0.2.0`).

### Alternative E: Bump `examples/*/schema.blood` API Versions to `"0.2.0"`

*   **Pros:** Every `"0.1.0"` string in `examples/` visually matches `VEIN_VERSION`.
*   **Cons:** Conflates sample service API versions (`info.version` in OpenAPI `3.2.0`) with the Vein framework version and creates unnecessary churn across 8 generated `registry.json` and `openapi.json` artifacts.
*   **Reason for Rejection:** Example OpenAPI `info.version` strings remain `"0.1.0"` as independent sample service versions.

### Alternative F: Rewrite `run_ws_supervisor` Into a Multi-Channel `select` Loop for Immediate Idle Task Reaping

*   **Pros:** Joins completed `WsTaskEntry` handles immediately even when no new WebSocket connections arrive.
*   **Cons:** Adds non-trivial channel-multiplexing complexity in `server.blood` to reclaim join handles whose sockets and connection permits are already released inside `run_ws_session`.
*   **Reason for Rejection:** Deferred: replacing `reap_finished_ws`'s per-pop vector rebuild with in-place `swap_remove` eliminates per-completion reallocations without complicating the supervisor loop. Revisit only if `--tsan` or leak runs demonstrate an actual problem.

### Alternative G: Rewrite `canonicalize_json` (Cursor-Sort, RFC 8785 JCS, or Custom Arena) in `v0.2.0`

*   **Pros:** Could reduce per-field allocations and remove the trailing-bytes rescan on wide JSON objects, or add float-normalization rules (JCS).
*   **Cons:** `canonicalize_json` is not defective (`57.4k–58.4k` RPS at `6.6 MiB` RSS); rewriting a security-sensitive parser before tagging `v0.2.0` adds regression risk and 6-file benchmark churn. RFC 8785 JCS and custom arenas also conflict with `ADR-015`.
*   **Reason for Rejection:** Per `ADR-015`, custom arena code and RFC 8785 JCS are out of scope. Deferred the standard-library cursor-sort rewrite and benchmark refresh to a post-`v0.2.0` performance PR to keep `v0.2.0` risk-bounded.

### Alternative H: Fuzz `vein.core`'s OpenAPI `3.2.0` Generator on Blood's VM

*   **Pros:** Exercises `openapi_json` under random tape-driven schemas.
*   **Cons:** `vein.core` OpenAPI tests already sit near Blood's 64 MiB VM byte cap (`docs/spike-notes.md`), causing VM out-of-memory failures unrelated to Vein bugs.
*   **Reason for Rejection:** Keep `vein.core` on native `verify.property` tests and target VM `@tag("fuzz")` runs at bounded parsers (`<= 512-byte` inputs).

--------------------------------------------------------------------------------

## Risks & Limits

| Risk / Limit | Impact | Mitigation |
|---|---|---|
| **GitHub Actions 10 GiB cache quota across 3 targets** | Old `BLOOD_CACHE_DIR/v1/pkgs` entries evict earlier than expected, causing extra fetches. | Cache only `$HOME/.cache/blood/v1/pkgs` (not workspace builds), keyed on OS/arch/Blood version/`package.lock`, gated on `inputs.fetch-packages == 'true'`. |
| **Stuck CI / release job without timeouts** | Hung sanitizer or fuzz runs consume runner minutes indefinitely. | Set `timeout-minutes: 20` on `check`/`security` and `30` on `security-deep`/`verify`; scope concurrency group to `ci-${{ github.ref }}-${{ github.event_name }}`. |
| **`release.yml verify` runs on `ubuntu-24.04` only** | Platform-specific regressions could slip through if a tag bypasses CI. | Protected `main` requires the 3-target `ci.yml` `check` matrix before merge; `release.yml` also smoke-tests every built CLI binary on all three targets. |
| **`gh release edit` re-run drops prerelease flag** | Re-running `publish` on `v0.*` could flip the release to regular "Latest". | Pass `"${PRERELEASE_FLAG[@]}"` on both `gh release create` and `gh release edit`. |
| **Blood `v0.0.23` 64 MiB VM cap** | Large fuzz corpora or OpenAPI generation OOM inside the bytecode VM. | Bound fuzz inputs to `<= 256-byte` / `<= 512-byte`, exclude Argon2id KDF and `vein.core` OpenAPI from VM fuzzing, and verify per-test vs. per-invocation cap scope in Phase 0. |
| **Blood `v0.0.23` CPU floors & IPv4-only TCP bind** | Binaries trap on older x86-64/ARM64 CPUs; IPv6-only loopback environments are unsupported. | Document `x86-64-v3`, `Armv8.2+dotprod`, and `macOS 15+` floors in `README.md`/`SECURITY.md`/`site/`, and compile distributed `linux-arm64` CLI binaries with `BLOOD_CPU=generic`. |
| **Linux ASLR `mmap_rnd_bits` under `--tsan`** | `ubuntu-24.04` TSan runs could abort at startup due to upstream runtime/kernel interaction. | Probe in Phase 0 via `workflow_dispatch` on Slice 0 PR; document any workaround (e.g., `setarch` or advisory cell) in `docs/spike-notes.md` without blocking `v0.2.0`. |
| **Uniform 103-byte `sun_path` cap on Linux** | Rejects valid Linux Unix socket paths of `104..107` bytes. | Accepted for cross-POSIX portability between Linux and macOS; documented clearly in `SECURITY.md`, `site/content/config.md`, and the validation error message. |
| **Developers running local Blood `v0.0.24+` toolchain** | `blood` rejects `workspace.blood`'s `0.0.23` pin unless overridden. | Keep `workspace.blood` and CI pinned to `0.0.23` for `v0.2.0` and document `BLOOD_TOOLCHAIN=0.0.23` in `docs/spike-notes.md`. |

## Non-Functional Requirements

*   **Security & Privacy:** Preserves `ADR-002` (pure `caps: []`, `deps: []` `vein.core`, zero SQL/Redis deps inside `vein.*` and `vein-cli`), `ADR-009` (banned unaudited TLS/crypto), and `ADR-023` (quarantined `pkg/vein/auth/`). Closes the `redirect` non-ASCII `Location` silent-drop defect and adds fuzz/property/edge-case coverage over `vein.auth`, `extract.blood`, `routes.blood`, `vein.config`, and `vein.trace`.
*   **Performance & CI Efficiency:** Replaces `reap_finished_ws` vector rebuilds with in-place `swap_remove` (zero per-completion vector reallocations) and keeps PR CI bounded via `$HOME/.cache/blood/v1/pkgs` caching and Linux-only VM fuzzing.
*   **Rollout & Rollback:** Landed via normal branch PRs to `main` (never pushing directly to `main`), verified through `./scripts/check.sh`, `./scripts/security-check.sh deep`, and `vein-reviewer` (read-only diff-review subagent) before tagging `v0.2.0`. Because this pass adds zero new wire protocols, storage formats, or public APIs, any individual CI cell or runtime fix can be reverted in isolation with zero migration cost.

--------------------------------------------------------------------------------

## Additional Resources

*   Prior `v0.2.0` boundary spec: [vein-v020-boundary.md](./vein-v020-boundary.md)
*   Architecture decisions & philosophy: [DECISIONS.md](../DECISIONS.md) (`ADR-001`–`ADR-024`), [PHILOSOPHY.md](../PHILOSOPHY.md)
*   Blood `v0.0.23` empirical notes: [spike-notes.md](../spike-notes.md)
*   Existing workflows & scripts: [ci.yml](../../.github/workflows/ci.yml), [release.yml](../../.github/workflows/release.yml), [check.sh](../../scripts/check.sh), [security-check.sh](../../scripts/security-check.sh)

## Future Improvements

*   **Windows target support:** Add Windows (`x86_64`) CI and release packaging only after upstream Blood ships an official Windows toolchain and POSIX-agnostic signal/IPC primitives.
*   **Dedicated benchmark regression runner:** Track `benchmarks/run.sh` RPS/p99/RSS over time on dedicated hardware (shared GitHub Actions runners are too noisy for hard latency gates).
*   **Native / higher-cap OpenAPI fuzzing:** Fuzz `vein.core.openapi_json` if a future Blood release adds native libFuzzer support or a configurable VM memory limit above 64 MiB.
*   **`canonicalize_json` allocation/traversal optimization:** Post-`v0.2.0` performance PR (cursor-offset sorting with `Vec<(str, u64)>`, `depth == 0u64` scalar skip guard, `c.as_null()?`, residual `O(D * N)` `Cursor` skip note in `docs/spike-notes.md`, and refreshed benchmark tables).
*   **Blood `v0.0.24+` upgrade:** Dedicated post-`v0.2.0` toolchain bump once `v0.2.0` is tagged on `0.0.23`.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

### Execution Order (Four Vertical Slices)

Each vertical slice lands as a green PR passing `./scripts/check.sh` and `./scripts/security-check.sh pr`:

1.  **Slice 0 — Phase 0 Runner Probe, Tiered CI & Hardened Scripts:** Record empirical Blood `v0.0.23` findings, cache `$HOME/.cache/blood/v1/pkgs`, parameterize `scripts/security-check.sh [pr|deep]` (keeping fuzz package list at `pkg/vein/http pkg/vein/log pkg/vein/auth` so `blood test` does not exit `2` on zero matches), probe standalone `Package` vs. `workspace.blood` in `scripts/check.sh` offline `vein new` smoke checks (`--preset production-proxy` full run + `diff -rq` vs. `--preset minimal`), enable the 3-target tiered `.github/workflows/ci.yml`, and trigger `security-deep` via `workflow_dispatch` on this PR branch to verify remote runners.
2.  **Slice 1 — Expanded Bug-Finding Tests + Paired Fixes:** Add pure `verify` to `test_deps` of `vein.config` and `vein.http`; add ~1 grouped VM-safe `@tag("fuzz")` test each to `config`, `trace`, `http`, and `auth` (adding `pkg/vein/config pkg/vein/trace` to `security-check.sh` in this same PR); add `verify.property`, deepened `pkg/vein/auth` and `examples/auth-api`, and zero-`sleep` barrier concurrency + Stage 5a→5b OTLP shutdown tests. Ship the `unix_socket <= 103` (`config/runtime.blood`, `http/runtime.blood`, `server.blood` hint) and `redirect` visible-ASCII + length-cap (`extract.blood`) fixes in the same PR as their failing regression tests so CI stays green.
3.  **Slice 2 — Remaining Runtime Refactor & Any Surfaced Fixes:** Implement `reap_finished_ws` in-place `swap_remove` + duplicate doc comment removal (`server.blood`) and any additional defects/races uncovered by Slices 0–1.
4.  **Slice 3 — Release Automation, Version Sync & Docs Polish:** Fix `.github/workflows/release.yml` (Python `VEIN_VERSION` parser, `ubuntu-24.04` pins, `security-check.sh deep`, `v0.*` `--prerelease` on create and edit, 3-target build matrix with `BLOOD_CPU=generic` on `linux-arm64`), bump `VEIN_VERSION` to `"0.2.0"`, consolidate `CHANGELOG.md`, update `SECURITY.md`, `README.md` (dynamic release badge + Supported Platforms table), `ROADMAP.md`, `PLAN.md`, `AGENTS.md`, `skills/vein/SKILL.md`, `docs/designs/README.md`, and `site/`, then run `workflow_dispatch` on `release.yml` before tagging `v0.2.0`.

### Target Files to Create/Modify

*(Zero new source files or production packages are created; zero files are deleted. All paths are relative to `docs/designs/`.)*

#### 1. [`../spike-notes.md`](../spike-notes.md) (Modify)

*   **Type / Scope:** Empirical Toolchain Notes
*   **Proposed Changes:** Append a `v0.2.0` stabilization empirical probe section recording local `macos-arm64` results (`--tsan` 55/55 on `http/auth/log/trace` + 13/13 on `tasks-api/auth-api/site`; `--release` 81/81 on `core/http/auth/log/trace/test/cli` + 13/13 on `tasks-api/auth-api/site`; `--asan`/`--ubsan`; `--fuzz 1s` on `log`), remote GitHub Actions findings (`ubuntu-24.04` TSan/ASLR, `ubuntu-24.04-arm`, `macos-15`), Blood's 64 MiB VM cap scope (per-test vs. per-invocation), and any upstream Blood `v0.0.23` sanitizer workarounds.
*   **Rationale:** Separates Blood `v0.0.23` runtime limits from Vein defects so CI decisions remain auditable and `v0.2.0` is not blocked on upstream toolchain changes.

#### 2. [`../../.github/actions/setup-blood/action.yml`](../../.github/actions/setup-blood/action.yml) (Modify)

*   **Type / Scope:** GitHub Composite Action
*   **Proposed Changes:** Set `BLOOD_CACHE_DIR=$HOME/.cache/blood` in `$GITHUB_ENV`, add `actions/cache@v4` for `$HOME/.cache/blood/v1/pkgs` keyed on `blood-pkgs-${{ runner.os }}-${{ runner.arch }}-${{ inputs.version }}-${{ hashFiles('package.lock') }}` gated on `if: inputs.fetch-packages == 'true'`, and skip `blood pkg fetch` on exact `cache-hit == 'true'`.
*   **Rationale:** Matches Blood `v0.0.23`'s `<BLOOD_CACHE_DIR>/v1/pkgs/` layout (`UPGRADE.md:19`), keeps the 3-target PR matrix fast, and reduces repeated package fetches.

#### 3. [`../../scripts/security-check.sh`](../../scripts/security-check.sh) (Modify)

*   **Type / Scope:** Shell Verification Script
*   **Proposed Changes:** Accept positional mode (`pr` default, or `deep`; exit `2` on unknown mode) plus a single `VEIN_SKIP_FUZZ=1` override (default `0`). Run workspace-wide `--asan --skip-tag fuzz` and `--ubsan --skip-tag fuzz` in both modes. In `pr`, run `--fuzz 200 --tag fuzz <fuzz-pkgs>`. In `deep`, also run workspace-wide `--tsan --skip-tag fuzz` and `--release --skip-tag fuzz`, and replace `--fuzz 200` with a single `--fuzz 15s --tag fuzz <fuzz-pkgs>` invocation when `VEIN_SKIP_FUZZ=0`. Keep `<fuzz-pkgs>` at `pkg/vein/http pkg/vein/log pkg/vein/auth` in Slice 0 and add `pkg/vein/config pkg/vein/trace` in Slice 1 alongside their `@tag("fuzz")` tests.
*   **Rationale:** Provides one source of truth shared across local runs, PR CI, `main`/`workflow_dispatch` CI, and `release.yml`, preventing command drift and zero-match exit-`2` failures.

#### 4. [`../../scripts/check.sh`](../../scripts/check.sh) (Modify)

*   **Type / Scope:** Shell Finish-Gate Script
*   **Proposed Changes:** In Slice 0, verify whether Blood `v0.0.23` accepts a standalone `Package` (`.Git -> .Path`, preserving `toolchain:` and `grants:`) under `blood pkg lock --offline`. If supported, delete the synthetic `demo-ws/workspace.blood` wrapper; if Blood requires `workspace.blood`, assert all 4 generated `Grant` entries (`http/schedule`, `http/tls`, `http/tls.io`, `vein.config/config`) before stripping `toolchain:` and `grants:`. Run package-scoped `blood check`, `blood lint`, `blood lint --dead`, `blood test`, `blood build --dev -o "$TMPDIR_BUILD/demo-proxy"`, and `vein doctor --strict --json` once on `--preset production-proxy`, keep the `deploy/Caddyfile` diff check, and assert `diff -rq` (excluding `deploy/`) matches `--preset minimal`.
*   **Rationale:** Eliminates duplicate builds of identical `.blood` scaffold output while verifying `grants` integrity, preset parity, lint, dead-code, unit tests, and compilation.

#### 5. [`../../.github/workflows/ci.yml`](../../.github/workflows/ci.yml) (Modify)

*   **Type / Scope:** GitHub Actions CI Workflow
*   **Proposed Changes:** Keep triggers `pull_request`, `push` (`main`), and `workflow_dispatch` (no daily 3-target `schedule` cron). Set concurrency group to `ci-${{ github.ref }}-${{ github.event_name }}`. Expand `check` into a 3-target matrix (`ubuntu-24.04` `linux-x86_64`, `ubuntu-24.04-arm` `linux-arm64`, `macos-15` `macos-arm64`, `timeout-minutes: 20`) running `./scripts/check.sh` (updating GitHub Ruleset required status checks for matrix-expanded names). Keep existing job ID `security` on `ubuntu-24.04` (`timeout-minutes: 20`, `if: github.event_name == 'pull_request'`) running `./scripts/security-check.sh pr`. Add `security-deep` (`timeout-minutes: 30`, `if: github.event_name != 'pull_request'`) across all three targets (`./scripts/security-check.sh deep` on `ubuntu-24.04`; `VEIN_SKIP_FUZZ=1 ./scripts/security-check.sh deep` on `ubuntu-24.04-arm` and `macos-15`).
*   **Rationale:** Tests all three documented POSIX targets on every PR, avoids duplicate `main` security runs and ruleset churn, and bounds hung jobs.

#### 6. [`../../pkg/vein/config/package.blood`](../../pkg/vein/config/package.blood) (Modify)

*   **Type / Scope:** Package Manifest (`test_deps` only)
*   **Proposed Changes:** Add `test_deps: [Dep { name: "verify", source: .Blood }]` without altering `caps`, `test_caps`, or `deps`.
*   **Rationale:** Enables `verify.property` tests in `pkg/vein/config/config_tests.blood` with zero production dependency or capability impact.

#### 7. [`../../pkg/vein/http/package.blood`](../../pkg/vein/http/package.blood) (Modify)

*   **Type / Scope:** Package Manifest (`test_deps` only)
*   **Proposed Changes:** Add `test_deps: [Dep { name: "verify", source: .Blood }]` without altering `caps`, `test_caps`, or `deps`.
*   **Rationale:** Enables `verify.property` tests in `pkg/vein/http/` with zero production dependency or capability impact.

#### 8. [`../../pkg/vein/config/config_tests.blood`](../../pkg/vein/config/config_tests.blood) (Modify)

*   **Type / Scope:** Unit, Property & VM Fuzz Tests
*   **Proposed Changes:** Add unit and `verify.property` tests for `validate_runtime_config` `unix_socket` boundaries (`103` UTF-8 bytes passes, `104` fails with `"server.unix_socket"` issue, embedded NUL fails, `.Some("")`/whitespace treated as unset TCP mode), CLI `--unix` override validation through `LoadOptions.overrides`, and `DurationMs.parse` / `ByteSize.parse` round-trip and overflow-rejection invariants. Add 1 grouped `@tag("fuzz")` test (`<= 256-byte` inputs) exercising `DurationMs.parse`, `ByteSize.parse`, `SampleRatio`, `CommaList.from_config`, and `is_loopback_host`.
*   **Rationale:** Pins the portable `sun_path` validation rule and hardens all config string parsers against panics and integer overflows.

#### 9. [`../../pkg/vein/trace/trace_tests.blood`](../../pkg/vein/trace/trace_tests.blood) (Modify)

*   **Type / Scope:** VM Fuzz Tests
*   **Proposed Changes:** Add 1 grouped `@tag("fuzz")` test (`<= 256-byte` inputs) exercising `validate_request_id`, `apply_incoming_headers` (calling `let _ = try incoming.set(...)` for the 3 W3C headers it reads: `traceparent`, `tracestate`, `baggage`), and `sanitize_url_credentials` with synthesized `"https://${user}:${canary}@..."` inputs (asserting no panics and no leaked password canary).
*   **Rationale:** Covers untrusted inbound W3C tracing headers and URL credential stripping under fuzzing.

#### 10. [`../../pkg/vein/http/security_tests.blood`](../../pkg/vein/http/security_tests.blood) (Modify)

*   **Type / Scope:** Security, Property & VM Fuzz Tests
*   **Proposed Changes:** Add 1 grouped VM-safe `@tag("fuzz")` test (`<= 512-byte` inputs) exercising: (a) `decode_query`, `decode_form`, `path_param` (populating `req.params[0]` with `req.param_count = 1u8`, or routing through `CompiledRoutes`), and `redirect` (asserting every `.Ok(res)` preserves `res.header("location") == .Some(loc)` and rejects `b >= 0x80u8` / C1 controls / over-length values); (b) `has_dotfile_segment` and `serve_static` strictly over `std.sys.MemFs` (asserting dotfiles never return `200`); and (c) `parse_http_method` and `CompiledRoutes.compile` on arbitrary path patterns. Add `verify.property` tests for `QueryCache.compute_key` (canonical key-order invariance and cross-tenant `scope_key` separation), `CookiePolicy`/`CsrfPolicy` profile/scheme invariants, and `redirect` ASCII + length-cap preservation.
*   **Rationale:** Closes the fuzzing gap across standard-web extractors, static file guards, and route compilation, and tests `redirect` header preservation directly.

#### 11. [`../../pkg/vein/http/http_tests.blood`](../../pkg/vein/http/http_tests.blood) (Modify)

*   **Type / Scope:** Concurrency, Fault-Injection & Regression Tests
*   **Proposed Changes:** Add deterministic zero-`sleep` tests for: (a) `QueryCache.get_or_compute` concurrent stampede coalescing interleaved with `invalidate_route` using `std.sync.Channel` `entered_ch`/`release_ch` barriers; (b) `ServiceRuntime.serve_with_otlp` Stage 5a OTLP `503` failure — setting `OTEL_EXPORTER_OTLP_ENDPOINT` in `Env.Test` matching `http.Client.Stub` `POST .../v1/traces` returning `503`, waiting on `port_notify`, sending one non-probe request (e.g., `GET /ping`) to enqueue a span, calling `Signals.TestControl.inject(.Term)`, and asserting `vein.trace.otlp_flush_failed` in `Stdio.Capture` (draining through Stage 5b `AsyncDrain`); and (c) `canonicalize_json` regression cases covering nested objects, duplicate Unicode-escaped keys, max depth, and trailing bytes.
*   **Rationale:** Tests concurrent cache/invalidation races, end-to-end Stage 5a→5b shutdown log durability (without short-circuiting on an empty `SharedBatchProcessor`), and `canonicalize_json` equivalence.

#### 12. [`../../pkg/vein/http/ws_tests.blood`](../../pkg/vein/http/ws_tests.blood) (Modify)

*   **Type / Scope:** Concurrency & Stress Tests
*   **Proposed Changes:** Add a deterministic zero-`sleep` multi-task `WsHub` stress test using `std.sync.Channel` start barriers executing concurrent `join`, `broadcast_text`, `broadcast_binary`, slow-consumer eviction, and `leave_all` across multiple rooms, asserting zero panics/races/leaks under `--tsan`/`--asan` and `member_count == 0` at teardown; plus a multi-client connect/disconnect burst test exercising `reap_finished_ws`.
*   **Rationale:** Exercises `WsHub` locking/eviction and `reap_finished_ws` task reaping under contention before refactoring `reap_finished_ws`.

#### 13. [`../../pkg/vein/auth/auth_tests.blood`](../../pkg/vein/auth/auth_tests.blood) (Modify)

*   **Type / Scope:** Auth Edge-Case, Concurrency & Fuzz Tests
*   **Proposed Changes:** Add targeted tests covering: (a) `HS384`/`HS512` sign/verify and `48B`/`64B` minimum HMAC key lengths; (b) `nbf` + `clock_skew_secs` boundary ticks; (c) `scp` array claim extraction; (d) custom/empty `tenant_claim`; (e) `expected_typ`, `iss`, `aud`, and `kid` mismatch/duplicate/unknown rejections; (f) `JwtConfig.init` and `SessionConfig.init` validation bounds and `Production` `Warn` logs; (g) `PasswordHasher` parallelism `p > 1`, `max_verify_*` caps, `effective_max` clamping (`serve_workers <= 1`, `max_concurrent >= serve_workers`), and `ctx.trace == .None`; (h) a multi-worker `fork` `PasswordHasher` invariant stress test (channel start barrier, asserting zero races/leaks, `active == 0` on completion, only `.Ok` or `503` responses — keeping deterministic `503` shedding in a separate test); and (i) 1 grouped `@tag("fuzz")` test targeting `parse_phc` only (never Argon2id KDF) on arbitrary `<= 256-byte` strings.
*   **Rationale:** Expands coverage across the ~1,087-LOC security-critical `pkg/vein/auth` package while keeping VM fuzzing within Blood's 64 MiB limit.

#### 14. [`../../examples/auth-api/auth_tests.blood`](../../examples/auth-api/auth_tests.blood) (Modify)

*   **Type / Scope:** End-to-End Example Integration Tests
*   **Proposed Changes:** Split and expand the single combined test into focused end-to-end tests covering duplicate email registration conflict, wrong password `401`, missing/malformed form fields (`400`/`422`), `POST /login/form` missing both `Origin` and `Sec-Fetch-Site` (`403` `RequireBrowserOrigin`), expired JWT `401`, `POST /items/search` HTTP `QUERY` fallback, and `GET /me` with Bearer token.
*   **Rationale:** Verifies the full auth + CSRF + form + SQLite + JWT stack end-to-end as realistic users and agents copy it.

#### 15. [`../../pkg/vein/config/runtime.blood`](../../pkg/vein/config/runtime.blood) (Modify)

*   **Type / Scope:** Config Validation Runtime Fix (Paired with Slice 1 Tests)
*   **Proposed Changes:** In `validate_runtime_config`, check `runtime_config.server.unix_socket`; when `.Some(path)` has `!path.trim().is_empty()`, reject raw UTF-8 byte length (`path.len()`) `> 103u64` (applied uniformly across Linux and macOS) or embedded NUL bytes (`0x00`) with a `config.Issue` on `"server.unix_socket"`. Treat `.Some("")`/whitespace as unset TCP mode.
*   **Rationale:** Fails fast with a uniform POSIX validation error before calling `bind_unix`.

#### 16. [`../../pkg/vein/http/runtime.blood`](../../pkg/vein/http/runtime.blood) (Modify)

*   **Type / Scope:** Runtime CLI Override Validation Fix (Paired with Slice 1 Tests)
*   **Proposed Changes:** In `ServiceRuntime.init`, parse CLI `--unix <path>` *before* calling `load_runtime_config` and pass it via `LoadOptions.overrides` (`("server.unix_socket", p)`) so CLI overrides execute the exact same `validate_runtime_config` checks as env and TOML. Trim `rt.unix_socket` consistently before checking emptiness and invoking `BoundServer.bind_unix` in `serve_plain_core` and `serve_otlp_core`.
*   **Rationale:** Closes the gap where CLI `--unix` previously bypassed `validate_runtime_config` and diverged on whitespace trimming.

#### 17. [`../../pkg/vein/http/extract.blood`](../../pkg/vein/http/extract.blood) (Modify)

*   **Type / Scope:** HTTP Redirect Security Fix (Paired with Slice 1 Tests)
*   **Proposed Changes:** In `redirect` (lines `63-84`), change the forbidden-byte check at line `73` from `b < 0x21u8 || b == 0x7fu8` to `b < 0x21u8 || b >= 0x7fu8` so only visible US-ASCII (`0x21..=0x7e`) is accepted in `Location`. Check `http.Response.with_header`'s max value-length limit during implementation; if one exists, enforce the same length cap in `redirect` returning `400 invalid_redirect`.
*   **Rationale:** Prevents `http.Response.with_header` from silently dropping the `Location` header on `30x` responses containing non-ASCII bytes, C1 controls, or over-length values.

#### 18. [`../../pkg/vein/http/server.blood`](../../pkg/vein/http/server.blood) (Modify)

*   **Type / Scope:** WebSocket Task Reaping Fix, Unix Error Hint & Doc Comment Cleanup
*   **Proposed Changes:** Replace `reap_finished_ws`'s (lines `33-54`) per-completion linear vector copy (`kept = Vec.new_linear`) with an in-place linear scan and fallible removal: `match try active.swap_remove(idx) { .Ok(entry) => join_ws_entry(move entry), .Err(_) => () }` (zero per-completion vector reallocations). In `serve_unix_core`'s `report_startup_error`, add a 103-byte macOS `sun_path` hint when `sock_path.len() > 103` (for direct `serve_unix_with_lifecycle` callers). Remove the duplicate doc comment line on `serve_unix_with_lifecycle` (lines `663-664`).
*   **Rationale:** Eliminates per-completion vector reallocations under WebSocket churn without adding `select` complexity to `run_ws_supervisor`, and guides direct Unix-socket callers on `sun_path` limits.

#### 19. [`../../.github/workflows/release.yml`](../../.github/workflows/release.yml) (Modify)

*   **Type / Scope:** GitHub Release Workflow
*   **Proposed Changes:** Pin `ubuntu-24.04` on `verify`, Linux x64 `build`, and `publish` (with `timeout-minutes: 30` on `verify` and `20` on `build`/`publish`). Replace both broken `sed` pipelines with Python parsing `pub const VEIN_VERSION:\s*str\s*=\s*"([^"]+)"` from `cmd/vein-cli/main.blood`, verify exact equality with `${TAG#v}`, and extract non-empty `## [<version>]` from `CHANGELOG.md`. Update `release.yml:87` explicitly to invoke `./scripts/security-check.sh deep`. Expand the `build` matrix to `ubuntu-24.04` (`linux-x86_64`), `ubuntu-24.04-arm` (`linux-arm64`, compiled with `BLOOD_CPU=generic`), and `macos-15` (`macos-arm64`). Update the `--prerelease` check to `[[ "$TAG" == v0.* || "$TAG" == *-* ]]` and pass `"${PRERELEASE_FLAG[@]}"` on both `gh release create` and `gh release edit`.
*   **Rationale:** Fixes the `v0.2.0` release blocker, ships all three portable Blood-supported POSIX binaries, pins runners, and marks pre-alpha `v0.*` releases consistently on create and re-run.

#### 20. [`../../cmd/vein-cli/main.blood`](../../cmd/vein-cli/main.blood) & [`../../cmd/vein-cli/cli_tests.blood`](../../cmd/vein-cli/cli_tests.blood) (Modify)

*   **Type / Scope:** CLI Version Constant & Tests
*   **Proposed Changes:** Bump `pub const VEIN_VERSION: str = "0.2.0"` in `cmd/vein-cli/main.blood` (which updates `vein --version` and `scaffold.blood`'s `tag: "v$VEIN_VERSION"` automatically) and update version assertions in `cmd/vein-cli/cli_tests.blood` (keeping sample test `Registry.new("demo", "0.1.0")` as an independent sample API version while asserting `vein --version` reports `0.2.0` and `vein new` emits `tag: "v0.2.0"`).
*   **Rationale:** Maintains a single source of truth for CLI version and scaffolded `.Git` tag pins.

#### 21. [`../../CHANGELOG.md`](../../CHANGELOG.md) (Modify)

*   **Type / Scope:** Release Notes
*   **Proposed Changes:** Roll the untagged `## [0.1.1] - 2026-12-26` entries (`pkg/vein/auth` `ADR-023` and `site/` `ADR-022` polish) into `## [0.2.0] - <release-date>`, add the `v0.2.0` stabilization, POSIX platform matrix, CI/test hardening, and runtime fix entries, and remove the untagged `## [0.1.1]` heading.
*   **Rationale:** Aligns `CHANGELOG.md` with published git tags (`v0.1.0` -> `v0.2.0`) so `release.yml` includes every post-`v0.1.0` change in GitHub Release notes.

#### 22. [`../../SECURITY.md`](../../SECURITY.md) (Modify)

*   **Type / Scope:** Security & Platform Policy
*   **Proposed Changes:** Update `Supported Versions` to list `0.2.x` as active pre-alpha and mark `0.1.x` as unsupported; add a `Supported Platforms` table (`linux-x86_64` Ubuntu 24.04+ `x86-64-v3`, `linux-arm64` Ubuntu 24.04+ `Armv8.2+dotprod` with `BLOOD_CPU=generic` CLI release, `macos-arm64` macOS 15+ Apple Silicon; Windows and `macos-x86_64` unsupported, noting the uniform 103-byte `sun_path` cap); and update verification commands to document `./scripts/security-check.sh [pr|deep]`.
*   **Rationale:** Sets clear pre-alpha support and platform expectations before public sharing.

#### 23. [`../../README.md`](../../README.md), [`../../ROADMAP.md`](../../ROADMAP.md), [`../../PLAN.md`](../../PLAN.md), [`../../AGENTS.md`](../../AGENTS.md), [`../../skills/vein/SKILL.md`](../../skills/vein/SKILL.md) & [`./README.md`](./README.md) (Modify)

*   **Type / Scope:** Top-Level & Agent Docs
*   **Proposed Changes:** Replace `v0.2.0-dev` and stale CLI `0.1.0` strings with `v0.2.0` (retaining historical `v0.1.0` archive entries in `ROADMAP.md` and `PLAN.md`). In `README.md`, switch the hardcoded release badge to a dynamic shields.io GitHub Release badge (`include_prereleases`) and add the **Supported Platforms** table. Add a brief platform / 103-byte `sun_path` note to `skills/vein/SKILL.md` (keeping `<= 250` lines). Update `AGENTS.md` finish-gate reference to `./scripts/security-check.sh [pr|deep]`. Register this design doc in `docs/designs/README.md`.
*   **Rationale:** Eliminates cross-doc version drift and keeps both human and agent entrypoints aligned with `v0.2.0`.

#### 24. [`../../site/app.blood`](../../site/app.blood), [`../../site/benchmarks_view.blood`](../../site/benchmarks_view.blood), [`../../site/home_view.blood`](../../site/home_view.blood), [`../../site/layout.blood`](../../site/layout.blood), [`../../site/pages.blood`](../../site/pages.blood), [`../../site/site_tests.blood`](../../site/site_tests.blood), [`../../site/content/index.md`](../../site/content/index.md), [`../../site/content/benchmarks.md`](../../site/content/benchmarks.md), [`../../site/content/http-query.md`](../../site/content/http-query.md), [`../../site/content/quickstart.md`](../../site/content/quickstart.md), [`../../site/content/security.md`](../../site/content/security.md) & [`../../site/content/config.md`](../../site/content/config.md) (Modify)

*   **Type / Scope:** Pure-Blood Docs Site (`vein-docs`)
*   **Proposed Changes:** Update `v0.2.0-dev` labels to `v0.2.0` (including `benchmarks_view.blood`, `content/index.md`, `content/benchmarks.md`, and `content/http-query.md`), and document the POSIX-only platform matrix (`linux-x86_64`, `linux-arm64`, `macos-arm64` on `macOS 15+` with Blood `v0.0.23` CPU floors; Windows and `macos-x86_64` unsupported), `unix_socket.len() <= 103`, and `./scripts/security-check.sh [pr|deep]` across `quickstart.md`, `security.md`, and `config.md`.
*   **Rationale:** Ensures the deployed GitHub Pages docs site matches `v0.2.0` and passes `--export-static` verification in `./scripts/check.sh`.

### Verification Plan

*   **Local Toolchain Note:** On machines with Blood `v0.0.24+` installed as the default toolchain, export `BLOOD_TOOLCHAIN=0.0.23` before running `blood` or `./scripts/*.sh`.
*   **Formatting & Hygiene:** `./scripts/fmt-check.sh` exits `0` (LF, 4-space indent, no trailing whitespace, single EOF newline, no `/* */` comments, valid duplicate-key-free JSON).
*   **Full Workspace Finish Gate (Local + 3-Target CI Matrix `linux-x86_64`, `linux-arm64`, `macos-arm64`):** `./scripts/check.sh` exits `0` — passing `blood check`, `blood lint` (`0` warnings), `blood lint --dead` (`0` dead definitions), `blood test` (all packages, examples, and `site/`), builds for `vein-cli`, all 4 examples, and `vein-docs` (`--export-static` assertions), `vein doctor --strict --json`, OpenAPI/registry/Caddyfile zero-drift checks, and offline `vein new` (`--preset production-proxy` `grants` check, package-scoped `lint`, `dead`, `test`, `build -o "$TMPDIR_BUILD/demo-proxy"`, plus `diff -rq` parity with `--preset minimal` excluding `deploy/`).
*   **Security, Sanitizers, Race Detection, Release-Build & Fuzz Gates:**
    *   `./scripts/security-check.sh pr` exits `0` locally and on PR CI (`--asan`, `--ubsan`, `--fuzz 200` across `http`, `log`, `auth`, plus `config` and `trace` starting in Slice 1).
    *   `./scripts/security-check.sh deep` exits `0` on `ubuntu-24.04` (`--asan`, `--ubsan`, `--tsan`, `--release`, `--fuzz 15s`) and with `VEIN_SKIP_FUZZ=1` on `ubuntu-24.04-arm` and `macos-15` (applying any documented Phase 0 runner workaround from `docs/spike-notes.md`).
*   **Release Dry Run & Fresh-Context Review:** Run `release.yml` via `workflow_dispatch` (with `tag: v0.2.0`) to confirm Python `VEIN_VERSION` parsing, `CHANGELOG.md` extraction, `verify`, and per-target `*.tar.gz.sha256` artifacts on all three targets (`publish` and combined `SHA256SUMS.txt` execute on `refs/tags/v*` only) before pushing annotated tag `v0.2.0`; run `vein-reviewer` on `git diff main...HEAD` on every PR.

--------------------------------------------------------------------------------

*Drafted with EGM (Elephant-Goldfish Model)*
