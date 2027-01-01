# Upstream Blood Tracker — Blockers, Workarounds & Stopgaps

> **Living tracker** of (1) features Vein cannot implement yet because they are waiting on upstream Blood, (2) active Layer 2 workarounds (`// STOP-GAP(blood)`) waiting on official Blood primitives, (3) accepted upstream Blood constraints, and (4) workarounds retired by newer Blood releases.
>
> **Current Baseline:** `v0.5.0` on `blood 0.0.30` (`#76630ce8`, store vintage `#0a10e4f8`) per [docs/designs/vein-v050-roadmap.md](./designs/vein-v050-roadmap.md) (Issues `#85`, `#79`, `#81`, Slice 0 empirical probes recorded in [docs/spike-notes.md](./spike-notes.md)).
>
> **Companion Docs:** [ROADMAP.md](../ROADMAP.md) (milestones & upgrade playbook), [docs/PHILOSOPHY.md](./PHILOSOPHY.md) (Wait-for-Upstream principle & 10-point checklist), [docs/DECISIONS.md](./DECISIONS.md) (`ADR-001`–`ADR-027`), [docs/spike-notes.md](./spike-notes.md) (empirical Blood probes).

---

## Wait-for-Upstream & `STOP-GAP(blood)` Rule

Codified in [docs/DECISIONS.md](./DECISIONS.md#adr-025-v030-blood-0026-upgrade-wait-for-upstream-governance-unified-decoding--core-httpopenapi-fixes) (`ADR-025`) and [docs/PHILOSOPHY.md](./PHILOSOPHY.md) Principle 4:

1. **Defer missing Layer 1 subsystems and new `(early)` Blood packages.** Never build parallel Layer 2 subsystems (wire parsers, spooled upload lanes, distributed stores, MCP HTTP transports, or custom crypto/TLS) to paper over unshipped or `(early)` Blood packages. Narrow ADR-enumerated exceptions only:
   - Upstream splits of already-shipped capabilities (`otel.http` in `v0.3.0` / `ADR-025`).
   - Quarantined opt-in leaf packages carrying `vein doctor --strict` + `Production` startup warnings (`pkg/jwt` in `pkg/vein/auth/` under `ADR-023`).
   - Non-library targets (`site/` under `ADR-022`).
2. **Ship thin, retirement-tagged guards only for active defects on shipped surfaces.** Security bypasses, leaks, or wrong RFC status codes on shipped Vein surfaces get the smallest possible Layer 2 guard (`priv` unless another `vein.*` package must call it), tagged with:
   ```blood
   // STOP-GAP(blood): delete when <upstream primitive> lands
   ```
   Every Blood upgrade's Slice 0 audits `grep -rn 'STOP-GAP(blood)' pkg/ cmd/ scripts/` and deletes any guard whose upstream primitive has shipped.

---

## 1. Cannot Be Implemented Yet — Waiting on Upstream Blood

### 1.1 HTTP Transport, Uploads, Downloads & Streaming (`pkg/http`)

| Vein Capability | What We Are Waiting On in Blood | Current Vein Position / Fallback | Spec / Tracking |
|---|---|---|---|
| **Streaming / spooled uploads & safe download suite** (`> 1 MiB` per-route `reactor_max_body`, `download_response`, `sanitize_filename`, `MediaKind.{Text,Binary}` OpenAPI `3.2.0` schemas) | `http.BodyPlan.Spool`, `http.BodyPlan.Pipe`, and `http.CompletedBody.Spooled` runtime lane (still unimplemented through Blood `0.0.30`). | `CompiledRoutes.compile` rejects `.Spool`/`.Pipe`; single `ServeConfig.max_body_bytes` (`1 MiB` default) ceiling; large files use direct-to-object-storage presigned URLs in Layer 3. | [vein-v030-roadmap.md](./designs/vein-v030-roadmap.md), [docs/spike-notes.md](./spike-notes.md) |
| **RFC 7578 `multipart/form-data` parsing** | Layer 1 `pkg/http` multipart wire parser + `CompletedBody.Spooled`. | Deferred (`ADR-024` keeps HTTP wire parsers strictly in Layer 1). | [vein-v030-roadmap.md](./designs/vein-v030-roadmap.md) (Overview, Alt H) |
| **In-process TLS, HTTP/2, and HTTP/3 / QUIC** | Formal external security audit, musl support, and offline archive packaging of `pkg/tls.awslc` (replaced removed `pkg/tls.openssl` in Blood `0.0.28`), `pkg/tls` active layers (`tls.Unaudited`/`tls.Server`), `pkg/http.tls`, `pkg/http.h3`, `pkg/quic`, and native `pkg/http` TLS/H2 hooks (`run_tls*`, `http.accept_tls`, `http.H2Socket`, `http.Socket.from_tls`, `http.Socket.handshake`, etc.). | Hard-banned by `vein doctor --strict` (exit `2`, `ADR-026`). Only fail-closed `tls.Tls`/`tls.Disabled`/`tls.Error` (and transitive `tls.io` grants required by `pkg/http`) are permitted; `pkg/vein/http/ws.blood` absorbs `provide { tls.Disabled }` internally so plaintext apps stay `tls`-free. Terminate TLS + H2/H3 at Layer 0 reverse proxy (Caddy, Envoy `v1.40+`, nginx). | `ADR-009`, `ADR-023`, `ADR-026`, [vein-v040-roadmap.md](./designs/vein-v040-roadmap.md) (`#70`) |
| **IPv6 / dual-stack TCP listener binding (`::`)** | Widening `http.ServerConfig.addr: u32` (IPv4-only in Blood `0.0.23`–`0.0.30`). | Document IPv4 pod bind addresses or bind local Unix sockets (`BoundServer.bind_unix`). | [docs/spike-notes.md](./spike-notes.md), [vein-v020-boundary.md](./designs/vein-v020-boundary.md) |

### 1.2 Cryptography & Auth Audit (`std.crypto`, `pkg/jwt`, `pkg/crypto`)

| Vein Capability | What We Are Waiting On in Blood | Current Vein Position / Fallback | Spec / Tracking |
|---|---|---|---|
| **Production-audited in-app auth (`vein.auth` promotion)** | Formal external security audit of `std.crypto.*` (`argon2id`, `sha256`, Ed25519), `pkg/crypto`, and `pkg/jwt`. | `pkg/vein/auth/` is opt-in and quarantined (`ADR-023`, `ADR-026`), threading `needs { crypto.Crypto }` publicly on `jwt.blood` while keeping `password.blood` on `std.crypto.argon2id`; `vein doctor --strict` emits `pre_audit_vein_auth` and `pre_audit_blood_crypto` advisories (exit `0`) alongside `Production` startup `Warn`. Production apps should prefer edge JWT/`forward_auth` + `ProxyAuth`. | `ADR-023`, `ADR-026`, [vein-auth.md](./designs/vein-auth.md) |
| **General low-level crypto packages, AWS-LC FFI & BLAKE3** | Formal external security audit and musl/offline support of `pkg/crypto.awslc` (replaced removed `pkg/crypto.openssl` in Blood `0.0.28`), `pkg/bls`, `pkg/kzg`, `pkg/merkle`, `pkg/secp256k1`, `std.hash.Blake3`, and `std.crypto.Secret.ed25519_*`. | Hard-banned by `vein doctor --strict` (exit `2`, `ADR-026`/`ADR-027`). Core `pkg/vein/*` (except `pkg/vein/auth`) and `cmd/vein-cli` hard-ban `crypto`; Tier 1 allows fail-closed `crypto.Disabled` (and bare `crypto.Crypto`/`crypto.Error`); non-core apps using `vein.auth`/`sql.pg` with `provide { crypto.Unaudited }` receive a stateless per-file Tier 2 advisory (`pre_audit_blood_crypto`). Only `SipKey`, `Secret`, `SecretBytes`, and `Wipe` are allowed from `std.crypto.*` outside `pkg/vein/auth/`. | `ADR-009`, `ADR-026`, `ADR-027`, [vein-v040-roadmap.md](./designs/vein-v040-roadmap.md) (`#70`), [vein-v050-roadmap.md](./designs/vein-v050-roadmap.md) (`#85`) |
| **Built-in `ES256` / `RS256` JWT verification** | Native `ES256` / `RS256` support in `pkg/jwt` (currently ships `HS256`/`HS384`/`HS512`/`EdDSA` only). | `vein.auth.JwtAuth` supports `HS256`/`HS384`/`HS512`/`Ed25519`; terminate RS256/ES256 OIDC JWKS at Layer 0 (Envoy `jwt_authn` / Caddy `forward_auth`). | [docs/spike-notes.md](./spike-notes.md) (Auth Spike Q1) |
| **Native PHC Argon2id & `Secret`-typed password hashing** | PHC string formatter/parser and `std.crypto.Secret`-native `argon2id` API in `std.crypto` (currently takes `[u8]` and returns plain `Vec<u8>`). | `pkg/vein/auth/password.blood` owns PHC encode/parse and explicit buffer wiping. | [docs/spike-notes.md](./spike-notes.md) (Auth Spike Q2) |
| **Zeroized `std.crypto.Secret<str>`** | `std.crypto.Wipe` implementation for `str` (explicitly unimplemented in Blood `0.0.23+`). | `pkg/vein/auth/session.blood` stores `SessionToken.raw_token` as `std.crypto.Secret<Vec<u8>>` and decodes/wipes in `into_raw`. | [docs/spike-notes.md](./spike-notes.md) (`v0.2.0` Phase 4) |

### 1.3 JSON, Schemas & Metaprogramming (`std.json`, `std.JsonSchema`, `std.meta`)

| Vein Capability | What We Are Waiting On in Blood | Current Vein Position / Fallback | Spec / Tracking |
|---|---|---|---|
| **Replacing manual `SchemaIR` with `@derive(std.JsonSchema)` / `http.ApiContract`** | Named `#/components/schemas/<Name>` `$ref` graphs, `std.Eq` on `std.json.Value`, OpenAPI format/doc/deprecation attributes, generic/`Box<T>` support, and stabilization of experimental `http.ApiContract`. | Manual `vein.core.SchemaIR` / `Registry` remains single source of truth for OpenAPI `3.2.0`. Revisit once upstream stabilizes. | [vein-v030-roadmap.md](./designs/vein-v030-roadmap.md) (Alt J, Future Improvements) |
| **Dotted ancestor JSONPaths on nested decode errors** (`"user.email"` vs. `"email"`) | `std.meta.derive_json` / `std.json.Bad.path()` tracking ancestor field paths (currently returns innermost object field name only). | Vein reports the innermost sanitized plain field name honestly (`FieldViolation.path`) rather than fabricating `"$.<field>"`. | [vein-v030-roadmap.md](./designs/vein-v030-roadmap.md) (Non-Goals, Future Improvements) |
| **Uncached duplicate *unknown* JSON key rejection** (`POST`/`PUT`/`PATCH`, `no-transform`/`sensitive` `QUERY`, SSE `QUERY` when `deny_unknown_fields: false`) | Rejecting duplicate unknown object keys in `std.json.decode_bytes<T>` (Slice 0 Check 4 confirmed Blood `0.0.26` already rejects duplicate *known* fields with `expected="a unique field"` even without `deny_unknown_fields: true`, but duplicate *unknown* fields still pass when `deny_unknown_fields` is `false`). | Cached `QueryCache` rejects all duplicate keys (`400 duplicate_json_key`) via `canonicalize_json`; uncached routes delegate to `std.json.decode_bytes<T>` without duplicating a Layer 1 JSON parser. | [vein-v030-roadmap.md](./designs/vein-v030-roadmap.md) (Alt E, Risks & Limits), [docs/spike-notes.md](./spike-notes.md) (Check 4) |
| **`@derive(std.Json)` on self-recursive enums** | Recursive / `std.Box<T>` enum support in `@derive(std.Json)`. | `pkg/vein/core/schema.blood` maintains a hand-written `impl std.Json for TypeRef` with explicit `std.json.MAX_DEPTH` guard. | `ADR-007` |
| **Code-first `vein.gql` `std.meta` `@derive` migration** | Stable upstream `std.meta` reflection / derive APIs. | Tracked in `Backlog — Future Tracks`. | Issue `#5`, [ROADMAP.md](../ROADMAP.md) |

### 1.4 `(early)` Blood Packages, Tooling & Platforms

| Vein Capability | What We Are Waiting On in Blood | Current Vein Position / Fallback | Spec / Tracking |
|---|---|---|---|
| **MCP server adapter (`pkg/vein/mcp`)** | `pkg/mcp` and `pkg/mcp.http` leaving `(early)` (`mcp.http` Streamable HTTP transport shipped in Blood `0.0.27`–`0.0.30`, but the package remains `(early)` and changing across minor releases). | Deferred (`ADR-025`); coding agents use `vein * --json`, `blood map --sig`, `skills/vein/SKILL.md`, and `/llms.txt`. | [vein-v040-roadmap.md](./designs/vein-v040-roadmap.md) (Alt A, Future Improvements) |
| **Framework-managed metrics, distributed rate limiting & Redis stores** (incl. multi-replica `QueryHandleStore`) | `pkg/metrics`, `pkg/ratelimit`, and `pkg/redis` leaving `(early)`. | Deferred (`ADR-016`, `ADR-019`); use Layer 0 proxy rate limits, per-process `http.OffloadGate`, and pod-local `QueryCache` + cross-pod `Xxh64` weak `ETag`. | `ADR-016`, `ADR-019`, Issue `#10` |
| **OTLP Logs (`otel.http.LogSink`) & gRPC OTLP (`otel.grpc`)** | Upstream stabilization of `otel.http.LogSink` and `otel.grpc`. | Deferred; Vein emits CRI-safe JSONL logs and exports traces via `otel.http` behind `ServiceRuntime.serve_with_otlp()`. | [vein-v030-roadmap.md](./designs/vein-v030-roadmap.md) (Overview, Alt B, Future Improvements) |
| **Official `blood fmt` code formatting** | Upstream Blood shipping `blood fmt` (Slice 0 Probe 3 confirmed `blood fmt` remains unshipped in Blood `0.0.30`: `unknown command 'fmt'`). | `scripts/fmt-check.sh` Python script enforces LF, 4-space indent, no trailing whitespace, single EOF newline, no `/* */`, and duplicate-key-free JSON. | `AGENTS.md`, [docs/spike-notes.md](./spike-notes.md) (Probe 3) |
| **Native `shareable` `sql.Db` connection pooling & audited `sql.pg` TLS** | Upstream `pkg/sql` exposing a `shareable` pool/service for `sql.Db` and audited `pkg/tls` for `sql.pg`. | Layer 3 apps wrap `sql.Db` in an application `shareable service` (see `examples/tasks-api`, `examples/auth-api`). | [vein-v020-boundary.md](./designs/vein-v020-boundary.md) |
| **Windows (`x86_64`) target support** | Official Blood Windows toolchain and POSIX-agnostic signal/IPC primitives. | Supported platforms are `linux-x86_64`, `linux-arm64`, and `macos-arm64` only. | [vein-v020-stabilization.md](./designs/vein-v020-stabilization.md) |

---

## 2. Active Workarounds (`STOP-GAP(blood)`) Waiting on Official Blood Support

### 2.1 Tagged `STOP-GAP(blood)` Guards

| Workaround | Status | Location | Why Needed Today | Delete / Retire When Blood Ships… |
|---|---|---|---|---|
| **Raw header-byte scanner for multi-value, duplicate & `obs-text` (`0x80..=0xFF`) headers** | Active (`v0.3.0` `#56`, `v0.5.0` `#81`, tagged `STOP-GAP(blood)`) | `pkg/vein/http/headers.blood` (`HeaderCheck`, `collect_header_values`, `single_header_checked`, `parse_baggage_headers`) + `codec.blood` (`checked_content_type`, `checked_accept`) + `query.blood` (`match_if_none_match_headers`) | `http.Request.header(name)` returns a single `Option<str>` and cannot distinguish absent vs. duplicate vs. non-UTF-8 `obs-text`, or expose zero-alloc multi-line `Accept`/`If-None-Match`/`tracestate`/`baggage`/WS headers needed for fail-closed handling. | Raw multi-value (zero-alloc) and checked single-value header lookup on `http.Request` (distinguishing absent / duplicate / invalid UTF-8). |
| **Empty/whitespace OTLP endpoint check** | Active (`v0.3.0` `#54`, re-verified on Blood `0.0.30` in `#85` Probe 3, tagged `STOP-GAP(blood)`) | `pkg/vein/http/otlp.blood` (`priv build_otlp_config_from_env`) | Slice 0 Probe 3 confirmed Blood `0.0.30` `otel.http.Config.from_env(.Traces)` still treats OWS-only `""` / `"   "` `OTEL_EXPORTER_OTLP[_TRACES]_ENDPOINT` as unset (defaulting to `http://127.0.0.1:4318`). | Empty/whitespace `OTEL_EXPORTER_OTLP[_TRACES]_ENDPOINT` rejection inside `otel.http.Config.from_env`. |

### 2.2 Other Active Workarounds & Retained Guards

| Workaround / Retained Guard | Status | Location | Why Needed Today | Delete / Retire When Blood Ships… |
|---|---|---|---|---|
| **Explicit two-tier byte loop in `vein.core.sanitize_str`** | Active (`v0.3.0` `#56`) | `pkg/vein/core/sanitize.blood` | Slice 0 Check 3 confirmed `std.text.term_hazard_at` returns `Option<std.text.Decoded>` without a discriminated delete-vs-replace hazard enum (Vein deletes ANSI/bidi without replacement and replaces C0/C1/DEL/`U+2028`/`U+2029` with `' '`). | Single-pass discriminated terminal/bidi hazard class API in `std.text`. |
| **Explicit `match preset` validation** | Active (`v0.3.0` `#58`, re-verified through `0.0.30`) | `cmd/vein-cli/scaffold.blood` (`cli.Attrs.choices` in `cmd/vein-cli/main.blood`) | `cli.Attrs.choices` on `.Option` remains informational only (help/completion) and does not reject unlisted `--preset` values at parse time. | `cli.Attrs.choices` runtime enforcement on `.Option` flags in `pkg/cli`. |
| **Dual-lane `vein.test.TestExchange` & loopback realtime helpers** | Active (`v0.1.0`–`v0.3.0`) | `pkg/vein/test/{client,harness,realtime}.blood` | `http.TestServer.call` routes all `BodyPlan`s to `http.Exchange.handle` (bypassing `http.WorkerHandler`) and does not drive live SSE or WebSocket `on_upgrade`. | `http.TestServer` native `WorkerHandler` dispatch and in-process SSE/upgrade support. |
| **Canonical JSON walker & duplicate-key/trailing-byte guard** | Active (`v0.1.0`–`v0.3.0`, `*+json` parity in `#56`) | `pkg/vein/http/query_cache.blood` (`canonicalize_json`) | Enforces duplicate-key (including unknown keys) and trailing-byte rejection plus deterministic key-sorted SipHash cache keys. *(Slice 0 Checks 3–4 confirmed Blood `0.0.26` `Vec.sort_by` is O(n log n) stable merge sort and `Cursor.skip_value()` enforces `MAX_DEPTH = 128`, so no O(N²) sort or extra depth stopgap is required on `0.0.26`.)* | Official `std.json` canonical serializer / strict all-key duplicate-key mode. |
| **Hand-written `impl std.Json for TypeRef`** | Active (`v0.1.0`–`v0.3.0`) | `pkg/vein/core/schema.blood` | `@derive(std.Json)` does not support self-recursive enums (`TypeRef.List { item: std.Box<TypeRef>, ... }`). | Recursive enum support in `@derive(std.Json)` (or migration to `@derive(std.JsonSchema)`). |
| **Python formatting & JSON hygiene check** | Active (`v0.1.0`–`v0.5.0`, confirmed needed on `0.0.30`) | `scripts/fmt-check.sh` | `blood fmt` remains unshipped in Blood `0.0.30` ([docs/spike-notes.md](./spike-notes.md) Probe 3). | Official `blood fmt --check` in Blood CLI. |
| **Offline `vein new demo` wrapper `workspace.blood`** | Active (`v0.2.0`–`v0.3.0`) | `scripts/check.sh` (`demo-ws/workspace.blood`) | Blood rejects resolving `.Path` dependencies from a standalone `Package` manifest without a common-ancestor `workspace.blood` (`docs/spike-notes.md` `B-04`). | Standalone `Package` `.Path` resolution or offline `.Git` mirror override in `blood pkg`. |

> **Eliminated by Slice 0 (zero workaround needed on Blood `0.0.26`):** Check 3 confirmed `std.json.encode_pretty<T>` matches `format_pretty(encode<T>)` byte-for-byte, `std.json.encode<std.Redacted<str>>` safely emits `"<REDACTED>"`, and `Vec.sort_by` is guaranteed O(n log n) stable merge sort. Check 4 confirmed `std.json.Cursor.skip_value()` enforces `MAX_DEPTH = 128`. Check 5 confirmed `http.ProblemDetails.from_status(413).title` is `"Content Too Large"`, reactor `ExchangeHeadVerdict.Reply` unconditionally writes `Connection: close` and closes the socket (`RFC 9112 §9.6`), reactor `read_body_with_policy` rejects chunked payloads on `BodyPlan.Discard` with `413` + `Connection: close`, and `http.Response.no_content()` (`204`) complies with `RFC 9110 §15.3.5`.

---

## 3. Accepted Upstream Blood Constraints & Trade-Offs (No Workaround Planned)

Known Blood `std`/`pkg/*` mechanics that Vein deliberately accommodates by design instead of wrapping:

- **`vein.log` `end_span` emitted at `level: .Info`:** `std.log.SpanOpen` lacks a `.level` field; Vein accepts `.Info` on `SpanEnd` rather than maintaining a mutexed `SpanLevelMap` ([vein-v020-boundary.md](./designs/vein-v020-boundary.md)).
- **`vein.log.Sink` / `AsyncSink` keep `SinkState` instead of Blood `0.0.26` `log.SpanTracker`:** `SpanTracker` holds an ambient mutable active-span stack unsafe across concurrent `WorkerPool` tasks and contrary to explicit `Context` (`ADR-005`; [vein-v030-roadmap.md](./designs/vein-v030-roadmap.md) Alt C).
- **`vein.core.Context.cancelled: bool` (not `std.tasks.CancelToken`):** `CancelToken` is borrowed and non-`Portable`, so it cannot cross `Channel`/`WorkerLane`; pass `CancelSource.share()` separately (`ADR-005`, [docs/spike-notes.md](./spike-notes.md)).
- **Zero-closure `ServiceRuntime` & `Channel` handoffs into `fork`:** Blood closure parameter types do not accept `needs { ... }` and check bodies against the caller's `provide` scope; linear handles (`WorkerPool`, `SignalWatcher`, `BoundServer`) enter `fork` via 1-slot `std.sync.Channel` (`ADR-006`, `ADR-019`, [docs/spike-notes.md](./spike-notes.md)).
- **`cache.Loading` lacks `clear()` / prefix delete:** `QueryCache.invalidate_route` bumps a per-route `epoch` counter (`ADR-024`, [docs/spike-notes.md](./spike-notes.md)).
- **`http.Cookie.{sign, verify}` has no expiry metadata:** WS/SSE upgrade tickets stay on `JwtAuth` rather than cookie signing ([docs/spike-notes.md](./spike-notes.md)).
- **`http.CorsConfig` default `allow_methods` omits `QUERY`:** Vein sets `QUERY` explicitly via `cors_config_for_routes` (`ADR-008`).
- **`http.ProblemDetails.from_status(406).title` returns `"HTTP error"`:** Vein emits `"Not Acceptable"` explicitly via `vein.core.Error` / `status_problem_response` ([docs/spike-notes.md](./spike-notes.md) Check 5).
- **`http.Response.with_header` replaces existing headers:** Multi-`Set-Cookie` emission uses `with_added_header` ([docs/spike-notes.md](./spike-notes.md)).
- **`@config.Config(env: "...")` reads from loaded `Snapshot` (not ambient `std.sys.Env`):** Composable config structs expose `*_ENV_KEYS` lists (`ADR-016`).
- **64 MiB `--engine vm` byte cap:** Large OpenAPI tests in `vein.core` run natively (`blood test`), and OWASP `19456 KiB` Argon2id uses `PasswordHasherConfig.for_tests()` in VM/unit tests ([docs/spike-notes.md](./spike-notes.md)).
- **`std.os.args()[0]` omits `argv[0]`:** Blood stdlib convention returns the first CLI argument at index `0` (not the executable path). *(Separate OS constraint: Vein caps Unix socket paths at 103 UTF-8 bytes uniformly across Linux and macOS to match macOS's kernel `sockaddr_un.sun_path` limit.)*

---

## 4. Workarounds & Shims Retired by Upstream Blood

| Workaround / Shim | Status | Blood Version | Vein Release / Issue | Upstream Blood Replacement |
|---|---|---|---|---|
| `http.SseHub` polling fallback (`tick_ms`) for cross-task wakeup (`#4078`) | **Retired** | `0.0.23` | `v0.1.0` (`P0-5`, `M3.1`) | Native `0ms` cross-task wakeup in `http.SseHub` |
| Trace-context conversion shims (`to_log_span_context`, `to_log_span_id`, `from_log_span_context`, `otel.SpanContext.invalid()`) | **Retired** | `0.0.24`–`0.0.26` | `v0.3.0` (`#54`) | Unified `std.log.SpanContext` (`is_remote: bool`) + `Option<otel.TraceContext>` |
| Manual child `SpanContext` struct assembly in `vein.log.Sink` | **Retired** | `0.0.26` | `v0.3.0` (`#54`) | `parent_sc.child(child_sid)` |
| 8-cap HTTP coupling forced onto `vein.trace` | **Retired** | `0.0.26` | `v0.3.0` (`#54`) | `pkg/otel` (`[.Clock, .Random, .Env]`) vs. `pkg/otel/http` (`otel.http`) split |
| `req_to_client_headers` single-header `http.ClientHeaders` bridge for `baggage` (avoiding intermediate comma-joined `str` allocation for multi-line `baggage`) | **Retired** | `0.0.26` | `v0.3.0` (`#56`) | Streaming `otel.Baggage.Parser` over raw `[u8]` slices |
| Manual big-endian, hex, ASCII-case, buffer-compact, checked-mul & JSON pretty-print helpers (11 sites: `push_u64_be`, inline `status >> 8` in `pkg/vein/http/query_cache.blood`, `hex_digit_lower`/`format_u64_hex16`, `ascii_lower_str`/`lowercase_media_types`/`normalize_authority`, `vein.http.ascii_lower_byte`, `hex_val`, `compact_bytes`, `checked_mul_u64`, and `format_pretty(encode<Registry>)` — confirmed parity in Check 3) | **Retired** | `0.0.26` | `v0.3.0` (`#55`) | `Bytes.{push_u64_be, push_u16_be, consume}`, `std.text.{fmt_hex_u64, ascii_lower, ascii_lower_str}`, `std.enc.hex_nibble`, `std.u64.checked_mul`, `std.json.encode_pretty` |
| 2-pass percent-decoded dotfile guard (`segments_have_dotfile`, `has_dotfile_segment`) & thin `vein.http.serve_static` wrapper | **Retired** | `0.0.27`–`0.0.28` | `v0.4.0` (`#71`) | Native `http.serve_file` with `http.FileOptions.dotfiles: .Forbid` default (`http.DotfilePolicy.{Forbid, WellKnown, Allow}`) |
| Steady-state `out.max_retries = 0u32` clamp in `clamp_otlp_exporter_config` | **Retired** | `0.0.27`–`0.0.28` | `v0.4.0` (`#71`) | Total-deadline-bounded `otel.http.Config.timeout` across retry attempts and full-jitter backoff sleeps (Stage 5a `flush_traces_bounded` still enforces `max_retries = 0`) |
| Custom `priv layer FailingCrypto: crypto.Crypto` test stub & `allow_custom_crypto_layer` doctor exemption | **Retired** | `0.0.29`–`0.0.30` | `v0.5.0` (`#85`) | First-party fail-closed `layer crypto.Disabled: crypto.Crypto` (allowlisted in `ADR-026` Tier 1; custom `crypto.Crypto` layers hard-banned everywhere) |

---

## 5. Maintenance Cadence (Every Blood Upgrade)

During **Slice 0** of every Blood toolchain bump (alongside [ROADMAP.md's Continuous Latest-Blood Upgrade Playbook](../ROADMAP.md#continuous-latest-blood-upgrade-playbook)):

1. Read `<toolchain-root>/share/migrations/UPGRADE.md` and `api-diff.txt`.
2. Run `grep -rn 'STOP-GAP(blood)' pkg/ cmd/ scripts/` and delete every guard whose upstream Blood primitive has landed.
3. Re-check Section 1 (unblocked Layer 1 subsystems, packages leaving `(early)`, completed crypto/TLS audits) and Section 2 (retireable workarounds).
4. Mark retired items **Retired** in Section 4 and record new empirical findings in [docs/spike-notes.md](./spike-notes.md).
