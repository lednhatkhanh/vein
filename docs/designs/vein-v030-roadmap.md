# Vein v0.3.0 — Blood 0.0.25 Upgrade, Unified Request-Decoding Contract, Core HTTP/OpenAPI Fixes & Pre-Alpha Pruning

*   **Author:** Khanh Le
*   **Status:** Draft
*   **Date:** 2026-12-27
*   **Linked Milestone / Issues:** `v0.3.0` (GitHub Milestone and slice Issues to be created after acceptance; supersedes `vein-v030-blood-024-decoding.md` and `vein-v030-web-files.md`)

--------------------------------------------------------------------------------

## Overview

Vein `v0.2.0` is pinned to Blood `0.0.23` and ships Layer 2 of the four-layer boundary (`vein.core`, `vein.config`, `vein.log`, `vein.trace`, `vein.http`, `vein.auth`, `vein.test`, `vein-cli`). This design consolidates two earlier `v0.3.0` draft specs (`vein-v030-blood-024-decoding.md` and `vein-v030-web-files.md`) into one release plan built around four constraints:

1.  **Move directly from Blood `0.0.23` to Blood `0.0.25`:** Per Blood's `UPGRADE.md` (pending Slice 0 verification), Blood `0.0.25` includes the breaking changes from `0.0.24` (unified trace identifiers across `std.log`, `pkg/otel`, and `pkg/http`, ownership tightening, CLI flag/schema updates) plus five patch fixes (`view_escapes`, cold-check performance, `test_caps` for `test_deps` derives, ThinLTO cold trap globals, and batched layout demands), with zero new breaking changes beyond `0.0.24`.
2.  **Defer features waiting on upstream Blood primitives:** Upstream Blood `0.0.25` still leaves `http.CompletedBody.Spooled`, `BodyPlan.Spool`, Layer 1 multipart parsing, `pkg/mcp` HTTP transport, `@derive(std.JsonSchema)` `$ref`/format/equality support, `pkg/metrics`, `pkg/ratelimit`, and `pkg/redis` unimplemented or `(early)`. Vein waits for upstream stabilization instead of building stopgap adapters.
3.  **Maintain third-party framework neutrality:** Vein ships zero htmx or frontend library bindings, vendored scripts, or reference apps inside this repository.
4.  **Prune unwired pre-alpha code and tighten capabilities:** Remove dead struct fields and unneeded CLI subprocess permissions so `blood map --sig 'vein.*'` and `cmd/vein-cli/package.blood` reflect only active behavior.

**Impact & Footprint:** Service authors and coding agents gain a default checkout on Blood `0.0.25` without `BLOOD_TOOLCHAIN` overrides, zero trace-context conversion shims, and parent-sampling distinguishing `parent_is_remote: true` vs. `false` per `std.log.SpanContext.is_remote`. Request handling enforces one `400`/`422` decoding error contract without echoing raw keys, headers, or field values, adds pre-buffering `413` protection against `ServeConfig.max_body_bytes`, makes `OpDef.output_type` optional (`Option<str> = .None`) for bodyless `204`/`3xx` routes, and removes `.Process` from `vein-cli`. Valid-path `decode_json<T>` and `decode_json_bytes<T>` add zero extra passes beyond `std.json.decode_bytes<T>`, and HTTP error-path key sanitization short-circuits inputs longer than `256` bytes before sanitizing to `<= 64` output bytes.

**Slice Overview:** `Slice 0` (Blood `0.0.25` empirical spike) -> `Slice 1a` (Blood `0.0.25` upgrade + unified `std.log.SpanContext`) -> `Slice 1b` (`headers.blood`, `traceparent`/WS/`baggage` hardening + observability fixes) -> `Slice 2` (unified `400`/`422` decoding, `codec.blood` zero-echo, `redact.blood` + `QueryCache` parity) -> `Slice 3` (`413` head validation, `OpDef.output_type: Option<str>`, Layer 0 proxy defaults) -> `Slice 4` (pre-alpha pruning, docs/site sync, `v0.3.0` release prep).

### Domain & Runtime Terms

| Term | Status | Definition |
| --- | --- | --- |
| Four-Layer Boundary ([`ADR-024`](../DECISIONS.md#adr-024-v020-four-layer-boundary-value-adding-wrapper-rule--opt-in-otlp)) | existing | Layer 0 external edge proxy (TLS, WAF, static browser headers), Layer 1 Blood `std`/`pkg/*`, Layer 2 Vein (`pkg/vein/*` + `vein-cli`), Layer 3 user application. |
| [`ADR-008`](../DECISIONS.md#adr-008-rfc-10008-http-query-security--caching-defaults) | existing | Vein architectural decision requiring strict duplicate-key and canonical JSON checks on RFC 10008 `QUERY` payloads to prevent cache-vs-origin parser differentials. |
| `SchemaIR` / `Registry` / `OpDef` | existing | Pure `vein.core` (`caps: []`, `deps: []`) schema model serialized to `registry.json` and read offline by `vein-cli`; `OpDef` defines one operation's input/output type names, security, and HTTP binding. |
| `caps` / `grants` / `.Process` | existing | Blood manifest capability ceilings (`caps` on a package, `grants` in `workspace.blood`); `.Process` allows spawning subprocesses such as `git clone`. |
| `store vintage` | existing (Blood) | Blood's package-store layout/compatibility hash recorded alongside the toolchain commit hash in `ROADMAP.md`. |
| `BLOOD_TOOLCHAIN=local` | existing (Blood) | Environment override selecting a locally installed toolchain binary (`0.0.25`) instead of the version pinned in `workspace.blood`. |
| `BodyPlan` | existing | Per-route Blood `pkg/http` body strategy (`.Discard`, `.Buffer`, `.Worker`, `.Spool`, `.Pipe`). |
| `r.max_body` vs. `mr.max_body` | existing | Declared route limit (`RouteSpec.max_body`) vs. compiled `http.Route` limit (`mr.max_body`). In `v0.3.0`, `CompiledRoutes.compile` writes normalized `eff_max` into both `mr.max_body` and `r.max_body`, and `check_request_head` reads `mr.max_body`. |
| `OPTIONS_OFFSET` | existing | Base route ID in `routes.blood` marking synthetic per-path `OPTIONS` discovery/preflight routes (distinct from matched `RouteSpec` entries). |
| `CompiledRoutes` | existing | Startup-compiled route table holding normalized `RouteSpec` entries, per-path `OPTIONS`/`Allow`/`Accept-Query` metadata, CORS config, and (in `v0.3.0`) `default_max_body`. |
| `check_request_head` | existing | Pre-buffering request-head gate in `pkg/vein/http/adapter.blood` running before body bytes are read into memory. |
| `reply_early_head` | proposed | Private `adapter.blood` helper that initializes request context and root span for pre-buffering rejects and delegates to `finish_early_outcome`. |
| `status_problem_response` | existing | `vein.http` helper that emits RFC 9457 `application/problem+json` responses for HTTP status codes without adding `vein.core.Error` variants. |
| `HeaderCheck` / `single_header_checked` | proposed | `pub enum HeaderCheck { Absent, Single(str), Duplicate, InvalidUtf8 }` and helper in `pkg/vein/http/headers.blood` scanning raw header bytes for duplicate and non-UTF-8 `obs-text` handling. |
| `obs-text` | existing (RFC 9110) | Non-ASCII header bytes (`0x80..=0xFF`) that fail strict UTF-8 decoding in standard string header lookups. |
| `compat_post_fallback` | existing | Opt-in `HttpBinding` flag exposing a `QUERY` operation on `POST` for proxies that cannot forward RFC 10008 `QUERY`. |
| `ROUTE_SSE_QUERY` | existing | Constant route pattern in `examples/realtime-chat/app.blood` serving Server-Sent Events over RFC 10008 `QUERY` directly without `QueryCache`. |
| `ProxyAuth` | existing | `vein.http` `Authenticator` trusting identity headers forwarded by Layer 0 when accompanied by `X-Vein-Proxy-Secret` (or when `proxy_secret` is unset on a trusted Unix-socket hop). |
| `FieldViolation` | existing | `vein.core` struct `{ path: str, code: str, message: str }` serialized inside RFC 9457 `application/problem+json` responses under `"errors"`; `problem.blood` marks `errors` with `@std.Json(omit_empty: true)`, so empty `errors` is omitted on wire JSON. |
| `Violations` | existing | `vein.core` accumulator (`new`, `push`, `require_non_empty`, `require_max_len`, `is_empty`, `finish`) emitting `422 Unprocessable` with all collected domain validation errors. |
| `ProblemPolicy` | existing | `pkg/http` policy (`Redact` in `Production`, `IncludeDetails` in `Development`/`Test`) governing internal `500` (`.Internal`) detail visibility; non-`.Internal` errors (`503`, `504`, `4xx`) and `FieldViolation` entries are always emitted, so extractor messages must contain static text only. |
| `sanitize_field_path` | proposed | Private `pkg/vein/http/extract.blood` helper that returns `.None` when `raw.len() > 256`, calls `vein.log.sanitize_str(raw)`, trims whitespace, truncates to `<= 64` valid UTF-8 bytes, and returns `.None` if empty. |
| `std.json.Bad` | existing (Blood) | Blood JSON decode error `{ at: u64, field: Option<str>, expected: str, found: std.json.Token }`; `Bad.path()` returns only the innermost object field name. |
| `decode_json_bytes<T>` | proposed | Shared `vein.http` bytes-level JSON decoder (`[u8] -> T fails { vein.core.Error }`) used by `decode_json<T>` and RFC 10008 `QUERY` handlers. |
| `QueryCache` | existing | Pod-local, SipHash-keyed cache for RFC 10008 `QUERY` routes that canonicalizes JSON via `canonicalize_json` unless `Cache-Control: no-transform` or `sensitive: true` skips caching. |
| `Tracer` layers | existing | Vein's four built-in `vein.trace.Tracer` implementations: `Tracer.Memory` and `Harness.Runtime` (in-memory `MemoryCollector`), plus `Tracer.Batch` and `ServiceRuntime.Runtime` (async `SharedBatchProcessor`). |
| `ServiceRuntime` / `Harness` | existing | Production HTTP server runtime (`pkg/vein/http/runtime.blood`) and deterministic test harness (`pkg/vein/test/harness.blood`). |
| `Stage 5a` | existing ([`ADR-016`](../DECISIONS.md#adr-016-lean-phase-2--veinconfig-over-pkgconfig-cloud-agnostic-telemetry--deferred-rate-limiting)) | Graceful shutdown stage performing bounded OTLP span flushing while `AsyncDrain` (background log writer drain task) is still open. |
| `CRI` | existing | Container Runtime Interface log-line specification (enforcing newline-free single JSON lines capped at `14 KiB` in `vein.log`). |
| `(early)` | existing (Blood) | Upstream Blood stability marker for packages whose APIs or transports are incomplete and subject to change. |
| `std.log.SpanContext` | changed (Blood `0.0.24`/`0.0.25`) | Unified W3C trace context (`trace_id`, `span_id`, `flags`, `is_remote: bool`) shared by `std.log`, `pkg/otel`, and `pkg/http`. |
| `otel.TraceContext` | changed (Blood `0.0.24`/`0.0.25`) | Wrapper `{ span: std.log.SpanContext, trace_state: otel.TraceState }` passed as `Option<otel.TraceContext>` into `Tracer.start_span`. |
| `parent_is_remote` | changed (Blood `0.0.24`/`0.0.25`) | Flag on `otel.SpanData` indicating whether a span's parent arrived from a remote process (`true`) or an in-process span (`false`). |

## The Problem

Vein `v0.2.0` has six defects and friction points:

1.  **Broken default checkout on Blood `0.0.24`/`0.0.25`, redundant trace shims, and header-parsing gaps:** On hosts whose default Blood toolchain is `0.0.24` or `0.0.25`, running `blood` commands in the repository fails unless `BLOOD_TOOLCHAIN=0.0.23` is set. Vein maintains trace conversion helpers (`to_log_span_context`, `to_log_span_id`, `from_log_span_context`) and the `otel.SpanContext.invalid()` sentinel obsoleted by Blood `0.0.24`/`0.0.25` across five packages (`vein.log`, `vein.trace`, `vein.http`, `vein.auth`, `vein.test`), reads a single `traceparent` header via `req.header` (accepting duplicate `traceparent` headers that Blood's `http.RequestMeta.trace` rejects), reads single `baggage`, and reads `origin` via `req.header` inside `validate_ws_upgrade`.
2.  **Inconsistent, opaque request-decoding errors and raw header echo across HTTP endpoints:** `decode_json<T>` drops all `std.json.Bad` fields, returning `400` for empty bodies and `422` (`"malformed JSON request body"`, `errors` omitted) for broken syntax, wrong root types, missing fields, wrong value types, and unknown fields alike. `decode_query<Q>` and `decode_form<Q>` drop field names, return `422` for `MissingField` but `400` for `DuplicateField` and `InvalidField`, and interpolate unsanitized `'$name'` into `Error.message`. `pkg/vein/http/codec.blood` interpolates raw `Content-Type` and `Accept` values into `400 invalid_content_type`, `415 unsupported_media_type`, and `406 not_acceptable` messages. All four `examples/*` apps and `benchmarks/vein/main.blood` catch `std.json.decode_bytes` by hand on `QUERY` routes and pass `"$.field"` to `Violations`, while Blood's decoders report plain `"field"` names.
3.  **Raw duplicate-key reflection and status split in `QueryCache.canonicalize_json`:** On cached `QUERY` routes (`!no_transform && !sensitive`), `QueryCache.compute_key` runs `canonicalize_json(raw_body)?` before the handler decodes JSON. Today `query_cache.blood` emits `400 invalid_json` (`"request body is empty"`) instead of `empty_body`, emits `400 duplicate_json_key` with raw, unbounded attacker key interpolation (`"duplicate object key '$k'"`), skips canonicalization for `*+json` media types, runs a redundant `end_cur.skip_value()` pass, and buffers/sorts all object values before detecting duplicate keys.
4.  **Bare-`ESC` UTF-8 wipe and missing bidi stripping in `vein.log.sanitize_str`:** In `pkg/vein/log/redact.blood`, a bare `ESC` (`0x1b`) followed by a multi-byte UTF-8 character (for example `\x1bé`) unconditionally skips the next byte, leaving an orphaned continuation byte that causes `out.to_str() ?? ""` to wipe the entire sanitized string to `""`. `sanitize_str` also leaves Unicode bidirectional formatting code points unstripped.
5.  **Core HTTP head validation, bodyless OpenAPI, and Layer 0 header gaps:** `check_request_head` repeats ~35 lines of root-span, finalize, and access-log logic, skips early `413` checks on `GET`/`HEAD`/`DELETE`/`OPTIONS`, `.Discard` routes, bodyless `POST /logout` (in `examples/auth-api`, where compiled `mr.max_body` diverges from `body_plan`'s `0`-byte cap), manual WS routes (`RouteSpec` with `ws: .Some(...)` and explicit `max_body` or non-`.Discard` `body_plan`), and unmatched routes, and reads single-header `Content-Type` instead of failing closed on duplicate or non-UTF-8 headers (as does `execute_request_compiled` for SSE `QUERY` and fallback `POST`). In `pkg/vein/core/op.blood`, `OpDef.output_type: str` forces placeholder `EmptyOutput` structs into `components.schemas` on bodyless `204`/`3xx` routes (`examples/auth-api` `login_form`). In `templates/production-proxy/`, browser security headers are missing, `nginx.conf` lacks `always` and uses `location`-level `add_header`/`proxy_set_header` that cancel `server`-level directives, and `nginx.conf`/`envoy.yaml` do not actively strip `X-Auth-*`/`X-Vein-Proxy-Secret` like `Caddyfile`.
6.  **Dead pre-alpha surface, over-broad CLI caps, and observability gaps:** `Context.deadline_ns` has zero runtime readers or writers. `vein new --preset <git-url>` keeps an unvalidated `git clone --depth 1` subprocess path that forces `.Process` onto `cmd/vein-cli/package.blood`. In touched runtime/telemetry files, `dropped_spans_total` is a single-expression wrapper never logged at Stage 5a, `"vein.trace.otlp_flush_failed"` omits `dropped`/`export_errors`, `"vein.trace.otlp_export_failed"` logs empty fields, `argon2_phc_rejected` drops `ctx.trace` and `request_id`, and `write_truncated_json` drops `parent_span_id`, `trace_sampled`, and `error_code` on CRI lines exceeding `14 KiB`.

## Goals

*   **Blood `0.0.25` baseline with verified CI pins:** Upgrade directly from Blood `0.0.23` to `0.0.25` across manifests, CI checksums, scripts, docs, and `site/` (staging `scaffold.blood` alongside `VEIN_VERSION = "0.3.0"` in Slice 4), lock TOML array-replacement semantics, and pass `./scripts/check.sh` and `./scripts/security-check.sh` with zero lint findings and zero dead definitions.
*   **Unified `std.log.SpanContext` and `parent_is_remote` propagation:** Remove obsolete trace conversion shims and `otel.SpanContext.invalid()`, migrate all four `Tracer` layers to `Option<otel.TraceContext>`, preserve remote vs. local parent sampling, and harden `traceparent`, `tracestate`, `baggage`, `ProxyAuth`, `JwtAuth`, and WS upgrade header checks through `headers.blood`.
*   **Unified `400`/`422` decoding errors without raw key, header, or value echo:** Add `vein.http.decode_json_bytes<T>`, unify `decode_json`, `decode_json_bytes`, `QueryCache`, `decode_query`, and `decode_form` errors, remove raw header echo in `codec.blood`, fix bare-`ESC` UTF-8 wipe and bidi deletion in `redact.blood`, reuse `vein.log.sanitize_str` inside `extract.blood::sanitize_field_path`, and align plain `Violations` paths across all examples and `benchmarks/vein`.
*   **Core HTTP/OpenAPI fixes and proxy header defaults:** Deduplicate `check_request_head` via `reply_early_head`, share `codec.blood::checked_content_type`, normalize `0`-byte limits with pre-buffering `413` responses via `status_problem_response`, change `OpDef.output_type` to `Option<str> = .None` for bodyless `204`/`3xx` routes (removing `EmptyOutput`), and harden `templates/production-proxy/` headers, active stripping, and streaming-safe `1 MiB` caps.
*   **Pre-alpha surface pruning, telemetry fixes, and `ADR-025`:** Delete `Context.deadline_ns`, `dropped_spans_total`, and `<git-url>` cloning (dropping `.Process` from `vein-cli`), fix touched-file observability fields, record `ADR-025`, and delete the two superseded split `v0.3.0` draft files.

## Non-Goals

*   **`examples/files-web/`, vendored `htmx.min.js`, `htmx.blood`, and `BrowserAuthRedirect`:** Excluded to preserve third-party framework neutrality ([`ADR-024`](../DECISIONS.md#adr-024-v020-four-layer-boundary-value-adding-wrapper-rule--opt-in-otlp)).
*   **`download_response`, `sanitize_filename`, and buffered or multipart file uploads:** Deferred until Blood implements `http.CompletedBody.Spooled`, `BodyPlan.Spool`, and Layer 1 multipart parsing.
*   **Per-route `reactor_max_body`, `MAX_ROUTE_BODY_CEILING` (`64 MiB`), `.Worker`-only `max_body > default_max_body` split, `HarnessConfig.max_body_bytes`, `vein.test.{Client,App}.put_bytes`, 14th `vein.core.Error.PayloadTooLarge` variant, and `MediaKind.{Text,Binary}` OpenAPI `3.2.0` schemas:** Deferred until `BodyPlan.Spool` and a real non-test caller exist (avoids `"only tests use it"` public exports and avoids widening chunked buffering ceilings on unmatched routes inside e.g., `256 MiB` containers per [vein-v020-boundary.md](./vein-v020-boundary.md)).
*   **MCP server (`vein-cli` stdio MCP and `pkg/vein/mcp` runtime adapter):** Deferred. Coding agents already use `vein * --json`, `blood map --sig`, `skills/vein/SKILL.md`, and `/llms.txt` without per-turn MCP tool-schema token overhead or breaking [`ADR-002`](../DECISIONS.md#adr-002-zero-cap-pure-veincore-bottom-up-dag--sql-free-boundary) (`vein-cli` depends solely on `vein.core`). Blood `0.0.25`'s `pkg/mcp` is `(early)` and `stdio`-only with no Streamable HTTP transport.
*   **`@derive(std.JsonSchema)` and `http.ApiContract` convergence:** Deferred until upstream Blood adds named `$ref` graphs, `std.Eq` on `std.json.Value`, and OpenAPI format/doc attributes (`SchemaIR` remains the single representation).
*   **`pkg/metrics`, `pkg/ratelimit`, `pkg/redis`, `vein.grpc` (`#2`–`#4`), `vein.gql` (`#5`–`#8`), and `std.meta @derive` (`#9`):** Deferred pending upstream Blood stabilization and separate specs.
*   **Changes to `compat_post_fallback` or quarantined pre-audit `pkg/vein/auth/` ([`ADR-023`](../DECISIONS.md#adr-023-pluggable-core-auth-seams--quarantined-pre-audit-veinauth)):** Kept as-is aside from Blood `0.0.25` tracing signature updates, collapsing `JwtAuth.authenticate`'s `Authorization` check onto `single_header_checked`, and `argon2_phc_rejected` trace/request correlation.
*   **Speculative `vein.core.Violations` helpers, runtime JSON Schema `2020-12` request validation, and dotted ancestor JSONPaths:** Out of scope ([`ADR-019`](../DECISIONS.md#adr-019-agent-first-ergonomics-p0-scaffoldopenapi-fixes--pre-v010-surface-simplification); dotted paths wait on upstream `std.meta.derive_json`).

## Open Questions

Core architectural decisions are resolved; three empirical Blood `0.0.25` checks (including conditional API branches) remain for **Slice 0** before editing library code:

*   **Question 1 (`std.json.Bad`, `Cursor` depth safety, and duplicate keys on Blood `0.0.25`):** What exact `(bad.field, bad.expected, bad.found)` tuples does `std.json.decode_bytes<T>` return for `@std.Json(deny_unknown_fields: true)`, truncated syntax inside a field value (`{"title": "abc`), trailing bytes, integer overflow on `u64`/`i64`, `.Open`/`.OpenList` (`std.json.Token` object/array opener) mismatches, and duplicate declared vs. unknown object keys? Does `std.json.Cursor` safely reject excessive nesting without a separate `check_depth_at` pre-pass?
*   **Question 2 (Blood `0.0.25` workspace migration inventory & CLI/JSON checks):** Which exact call sites fail under `BLOOD_TOOLCHAIN=local`, `blood pkg update`, and `blood rewrite --to 0.0.24 --from 0.0.23` dry-run (including `.clone()`/`.view_of_mut()` ownership tightening, `std.tasks.Tasks` restrictions in `pkg/vein/http/{server,runtime}.blood`, legacy JSON `"output_type": "OkOut"` decoding into `Option<str>` in `core_tests.blood`, and confirming `std.os.args()` requires only `.Env`, not `.Process`)? Does `cli.Attrs.choices` enforce allowed values on `.Option`, and does `SpanContext.child` still mask `flags & 1` and set `is_remote: false` on `0.0.25`?
*   **Question 3 (Blood `0.0.25` archive SHA-256 checksums, hashes, and `blood fmt`):** What are the official Blood `0.0.25` release archive SHA-256 checksums (`linux-x86_64`, `linux-arm64`, `macos-arm64`), commit hash, and store vintage needed by `.github/actions/setup-blood/action.yml`, `.github/ISSUE_TEMPLATE/bug.yml`, and repo docs, and does `blood fmt` remain unshipped in `0.0.25`?

## Critical User Journeys (CUJs)

### CUJ 1: Developer Builds, Tests, and Traces a Service on Blood `0.0.25`

*   **Given:** A Vein `v0.3.0` checkout (or project generated by `vein new demo` after release prep) running on Blood `0.0.25` with no `BLOOD_TOOLCHAIN` override, configured with distinct `remote_parent_*` and `local_parent_*` rules on `Sampler.parent_based_with`.
*   **When:** The developer runs `./scripts/check.sh` and `./scripts/security-check.sh`, then sends requests with (a) one valid W3C `traceparent` header (with optional multi-line `tracestate` and `baggage`), (b) duplicate `traceparent` headers, and (c) a non-UTF-8 `traceparent` header alongside `tracestate` and `baggage`.
*   **Then:** `vein-cli`, all 4 examples, and `vein-docs` build, and all workspace packages including `benchmarks/vein` pass `blood --json check`, `blood lint`, `blood lint --dead`, and `blood test` with zero lint findings and zero dead definitions. Case (a) produces `root_span.parent_is_remote == true` (evaluating the remote parent sampling branch) while `ctx.trace` holds the local server span (`is_remote == false`), so in-process child spans produce `child_span.parent_is_remote == false` (evaluating the local parent branch). Cases (b) and (c) still return `200 OK` on a fresh root trace, drop `traceparent`, `tracestate`, and `baggage`, emit a low-cardinality `Warn` log (`"vein.trace.parent_rejected"`, or `Debug` on probe routes if demoted), and tag the root span with `vein.trace.parent_rejected`.

### CUJ 2: Client Sends Malformed, Duplicate-Key, or Field-Invalid JSON to `POST` or `QUERY`

*   **Given:** A Vein `v0.3.0` service using `decode_json<T>` on `POST`, `decode_json_bytes<T>` on `QUERY` (both cached and with `Cache-Control: no-transform` or `sensitive: true`, on `application/json` and `*+json`), and DTOs with `@std.Json(deny_unknown_fields: true)`.
*   **When:** A client sends (a) an empty or whitespace-only body, broken root/nested syntax (`{"title": "abc`), or wrong root type (`[]`), (b) duplicate JSON object keys (including an attacker-crafted long key), (c) missing `title`, wrong value type (`{"title": 123}`), or an unknown key containing `\x1bé`, ANSI CSI/OSC, Unicode bidi overrides, and `> 64` bytes, and (d) an empty-string `title` rejected by `Violations`.
*   **Then:** Case (a) returns `400` (`empty_body` or `invalid_json`, `errors` omitted). Case (b) returns `400` (`duplicate_json_key`, static message `"duplicate JSON object key is not allowed"`, `errors` omitted) identically across cached and `no-transform`/`sensitive` `QUERY` requests with zero raw key interpolation. Case (c) returns `422` (`invalid_json_field`) with 1 `FieldViolation` carrying a sanitized plain field name (`<= 64` bytes, `\x1bé` intact without wiping the string, zero control/ANSI/bidi bytes) and closed-vocabulary code/message (or `400 invalid_json` if `raw.len() > 256` or sanitizing yields empty). Case (d) returns `422` with `path: "title"`, matching case (c).

### CUJ 3: Client Submits Invalid Query-String, Form, or `Content-Type` Headers

*   **Given:** A Vein `v0.3.0` route using `decode_query<Q>` (`GET /tasks?done=...`) or `decode_form<Q>` (`POST /login/form`).
*   **When:** A client sends (a) duplicate or non-UTF-8 `Content-Type` headers, (b) invalid UTF-8 bytes or malformed query/form syntax, (c) a wrong `Content-Type` on `POST /login/form`, or (d) a missing required field, duplicate field, or invalid typed value (including a sensitive password field value).
*   **Then:** Cases (a) and (b) return `400` (`duplicate_content_type`, `invalid_content_type`, `invalid_query_utf8`, `invalid_form_utf8`, `invalid_query_string`, or `invalid_form_body`; static messages, `errors` omitted), caught before any empty-form short-circuit. Case (c) returns `415` with a static message from `codec.blood`. Case (d) returns `422` with 1 sanitized `FieldViolation` (`<= 64` bytes) using closed-vocabulary codes (`required`, `duplicate_field`, `invalid_value`) and static messages that never echo raw parameter values or `QueryError.InvalidField.detail`.

### CUJ 4: Pre-Buffering `413`, Bodyless `303` OpenAPI `3.2.0`, and `.Process`-Free `vein-cli`

*   **Given:** A service running with default `ServeConfig.max_body_bytes` (`1 MiB`), `examples/auth-api` declaring `POST /login/form` (`303`, `produced_media_types: []`, `output_type: .None`), and `vein-cli` compiled without `.Process`.
*   **When:** (a) Clients send non-chunked `Content-Length` exceeding `0` bytes to `.Discard`/WS/`OPTIONS`/bodyless routes (`GET /healthz`, `POST /logout`) or exceeding `1 MiB` to body routes or unmatched URLs; (b) `./scripts/regen.sh` exports `examples/auth-api/openapi.json`; and (c) an operator runs `vein new demo --preset production-proxy` and `vein new demo --preset https://example.com/tpl.git`.
*   **Then:** Case (a) returns RFC 9457 `413` via `status_problem_response` before body buffering, with `X-Request-Id`, `AccessRecord.bytes_in == 0u64`, and root span attributes `vein.error.code`, `vein.http.max_body_bytes`, and `http.request.body.size == head.content_length`. Case (b) removes `EmptyOutput` from `components.schemas` while continuing to omit `responses.303.content` in `examples/auth-api/openapi.json`. Case (c) scaffolds a project whose manifest pins Vein via `.Git` (tagged `v0.3.0`) with byte-synced `deploy/Caddyfile` (including security headers and `1MiB` cap) and rejects the git URL preset with exit `2` because `choices` is restricted to `["minimal", "production-proxy"]` and `vein-cli` holds zero `.Process` capability.

## Technical Plan (Architecture)

Vein `v0.3.0` preserves the four-layer boundary ([`ADR-024`](../DECISIONS.md#adr-024-v020-four-layer-boundary-value-adding-wrapper-rule--opt-in-otlp)), `vein.core` purity (`caps: []`, `deps: []`), `vein-cli` depending solely on `vein.core` ([`ADR-002`](../DECISIONS.md#adr-002-zero-cap-pure-veincore-bottom-up-dag--sql-free-boundary)), and single-source `SchemaIR`. Proxy template parity and observability field checks are verified by unit/template tests rather than separate CUJs.

### Capability Ceilings (`caps` / `test_caps` / `deps` / `grants`) & DAG Delta

| Package / Manifest | `caps` / `test_caps` Delta | `deps` / DAG Delta |
| --- | --- | --- |
| `vein.core` | Unchanged (`[]` / `[]`) | Unchanged (`[]`) |
| `vein.config`, `vein.log`, `vein.trace`, `vein.http`, `vein.auth`, `vein.test` | Unchanged | Unchanged (`vein.http` already depends on `vein.log`; `vein.auth` already depends on `vein.http`) |
| `cmd/vein-cli` | Drop `.Process` from both `caps` and `test_caps` (`[.Fs, .Env, .Stdio, .Clock]`) | Unchanged (`[vein.core]`) |
| `workspace.blood` `grants` | n/a | Deduplicated transitive grants unchanged (re-verified by `blood pkg update` in Slice 1a) |

### 1. Blood `0.0.25` Upgrade, Unified `std.log.SpanContext` & Shared Header Parsing

Blood `0.0.25` merges `TraceId`, `SpanId`, and `SpanContext` into `std.log` across `std.log`, `pkg/otel`, and `pkg/http`, wraps `otel.TraceContext { span: std.log.SpanContext, trace_state: otel.TraceState }`, changes `otel.Tracer.start_span` to take `parent: Option<otel.TraceContext>`, changes `otel.Span.parent_span_id` and `otel.SpanData.parent_span_id` to `Option<std.log.SpanId>`, and adds `is_remote: bool = false` to `std.log.SpanContext` (included in `Eq`, `Hash`, and `Show`).

```text
Incoming HTTP Request
  |
  v
pkg/vein/http/headers.blood :: single_header_checked(req, "traceparent")
                             + collect_header_values(req, "tracestate")
                             + collect_header_values(req, "baggage")
  |-- .Single(tp)                --> pass tp; comma-join tracestate & baggage (drop on .Err)
  |-- .Absent                    --> omit traceparent and tracestate; comma-join baggage
  +-- .Duplicate | .InvalidUtf8  --> omit traceparent, tracestate, AND baggage;
                                     return reject_reason: Option<str> ("duplicate" | "invalid_utf8")
  v
pkg/vein/trace/context.blood :: apply_incoming_headers(mut ctx, tp, ts, bag, policy) -> Option<otel.TraceContext>
  [direct string parse via otel.extract_trace_context_from_str & otel.parse_baggage]
  |-- on .Some(parent): parent.span.is_remote == true;
  |                     sets ctx.trace_state and ctx.parent_span_id = .Some(parent.span.span_id)
  +-- on .None:         fresh root trace
  v
pkg/vein/http/adapter.blood :: start_server_span(mut ctx, name, parent)
  |-- Tracer.start_span(name, .Server, parent) -> otel.Span
  |     [root_span.parent_is_remote == true iff parent.span.is_remote == true]
  |-- ctx.trace = .Some(span.context.span)       [LOCAL span: is_remote == false]
  |-- ctx.parent_span_id = span.parent_span_id   [overwrites from started span, incl. .None]
  +-- if reject_reason is .Some(reason):
        Warn "vein.trace.parent_rejected" (target "vein.http", reason, request_id; optional Debug on probes)
        + root_span.set_str("vein.trace.parent_rejected", reason)
  v
In-process child spans (in_span, in_span_result, ClientPropagator, vein.auth/password.blood)
  |-- vein.trace.trace_context_of(ctx) -> Option<otel.TraceContext>
  |     [wraps local ctx.trace (is_remote == false) + parsed ctx.trace_state]
  +-- child_span.parent_is_remote == false (takes Sampler.parent_based LOCAL branch)
```

*   **Why `http.RequestMeta.trace` is not used alone:** Blood `0.0.24`/`0.0.25` exposes `http.RequestMeta.trace`, but Vein also extracts multi-line `tracestate`, allowlisted `baggage`, and distinct `"duplicate"` vs. `"invalid_utf8"` rejection reasons for logging and span attributes.
*   **`parent_is_remote` and rejection ownership:** Only incoming `parent: Option<otel.TraceContext>` carries `is_remote == true`, setting `root_span.parent_is_remote == true` for `Sampler.parent_based`'s remote-parent branch. `ctx.trace` stores the local server span (`is_remote == false`), so in-process child spans take the local-parent branch. Header extraction remains pure; `adapter.blood` (`reply_early_head` and `execute_request_compiled`) emits the log and span attribute once after `start_server_span`. An empty `baggage_allowlist` drops all baggage.
*   **Trace shim deletion (`pkg/vein/trace/`):**
    *   Delete `to_log_span_context`, `to_log_span_id`, and `from_log_span_context` from `context.blood`, delete single-expression `dropped_spans_total` from `otlp.blood` ([`ADR-019`](../DECISIONS.md#adr-019-agent-first-ergonomics-p0-scaffoldopenapi-fixes--pre-v010-surface-simplification)), and remove all `otel.SpanContext.invalid()` sentinels.
    *   Add `to_trace_context(sc: std.log.SpanContext, trace_state: str = "") -> otel.TraceContext` (preserving `sc.is_remote`; keep `priv fn` unless a non-test caller outside `vein.trace` needs it) and `pub fn trace_context_of(ctx: vein.core.Context) -> Option<otel.TraceContext>`.
    *   Change `vein.trace.Tracer.start_span` to take `parent: Option<otel.TraceContext>`, keeping `start_span` and `finish_span` inline inside each of the four built-in `Tracer` layers.
    *   In `pkg/vein/log/sink.blood`, use `parent_sc.child(child_sid)` (per Blood `0.0.24` `std.sig`, masks `flags & 1` and sets `is_remote: false`; confirm on `0.0.25` in Slice 0).
*   **Shared HTTP header helper (`pkg/vein/http/headers.blood`):**
    *   Move `collect_header_values` (keeping `pub fn`), `trim_ascii_ws`, and `slice_eq_ascii_ci` out of `cookies.blood` into `headers.blood` (keeping `ascii_lower_byte` `pub fn` in `cookies.blood`). ASCII-lowercase **both** operands inside `slice_eq_ascii_ci` and rename parameter `target_lower` -> `target` so mixed-case `ProxyAuthConfig` header names match.
    *   Add `pub enum HeaderCheck { Absent, Single(str), Duplicate, InvalidUtf8 }` and `pub fn single_header_checked(req: http.Request, name: str) -> HeaderCheck` where `.InvalidUtf8` takes precedence over `.Duplicate` (failing closed on the first non-UTF-8 `obs-text` line).
    *   Route `traceparent`, `content-type` (via `codec.blood::checked_content_type`), `ProxyAuth` identity/secret headers, `JwtAuth.authenticate`, and WS `origin`/`sec-websocket-version`/`sec-websocket-key` (`ws.blood`) through `single_header_checked` (without refactoring `header_has_token`). Comma-join multi-line W3C `tracestate` and `baggage` (`adapter.blood`) via `collect_header_values` (dropping on `.Err(())` or when `traceparent` is `.Absent`/rejected for `tracestate`).
    *   **`ProxyAuth` `.Duplicate` / `.InvalidUtf8` mapping:**

        | Header | `HeaderCheck` | `has_any_proxy_identity_header` | Outcome |
        | --- | --- | --- | --- |
        | `proxy_secret_header` | `.Duplicate` \| `.InvalidUtf8` | n/a | `401 UntrustedProxy` |
        | Identity headers (`subject`/`scopes`/`tenant`) | `.Duplicate` \| `.InvalidUtf8` | counted present (`true`) | `401 UntrustedProxy` if `proxy_secret` is `.Some` and missing; `401 InvalidCredentials` if `proxy_secret` matches or is `.None` (trusted hop) |
        | Non-empty `scopes_header` or `tenant_header` (even when `subject_header` is `.Absent`/empty) | `.Duplicate` \| `.InvalidUtf8` | counted present (`true`) | Same fail-closed `401` outcome as above (never delegates inward); guard `!config.scopes_header.trim().is_empty()` consistently |

*   **Toolchain, CI, and scaffold staging:**
    *   Bump `toolchain` from `"0.0.23"` to `"0.0.25"` across `workspace.blood`, `.github/actions/setup-blood/action.yml`, `scripts/check.sh`, `scripts/fmt-check.sh`, `.github/ISSUE_TEMPLATE/bug.yml`, docs, and `site/`. Run `blood rewrite --to 0.0.24 --from 0.0.23` (with `--allow-dirty` on uncommitted checkouts) to migrate `.blood` source files separately from `BLOOD_TOOLCHAIN=local blood pkg update` refreshing `package.lock`.
    *   Add a TOML array layering test in `pkg/vein/config/config_tests.blood` locking upstream Blood `#6562`'s array-replacement semantics.
    *   Stage `cmd/vein-cli/scaffold.blood`'s `toolchain: "0.0.25"` bump inside Slice 4 alongside `VEIN_VERSION = "0.3.0"` in `cmd/vein-cli/main.blood` so `vein new` never emits `toolchain: "0.0.25"` against Vein tag `v0.2.0`. `scripts/check.sh` strips `toolchain:` from generated `demo/package.blood` when assembling `demo-ws`, so bumping `demo-ws/workspace.blood` in Slice 1a keeps Slices 1a–3 green.

### 2. Unified `400`/`422` Request-Decoding, `sanitize_field_path` & `QueryCache` Parity

All four request extractors (`decode_json<T>`, `decode_json_bytes<T>`, `decode_query<Q>`, `decode_form<Q>`) and `QueryCache` follow one rule: **`400 InvalidInput` (`errors` omitted)** for wire framing, encoding, syntax, empty/whitespace-only body, root type, and duplicate JSON object keys; **`422 Unprocessable` (1 sanitized plain-name `FieldViolation`)** for named field decode failures.

```mermaid
flowchart TD
    A["HTTP Request or QUERY raw bytes"] --> B{"Entrypoint"}
    B -->|"decode_json(req)"| C["checked_content_type + codec.blood static 400/415"]
    C --> D["decode_json_bytes(body)"]
    B -->|"QUERY (JSON or *+json via QueryCache)"| E["walk_query_json(raw, emit_canonical)"]
    E -->|"empty, dup key, depth, trailing bytes"| EERR["400 empty_body / duplicate_json_key / json_too_deep / trailing_json_bytes / invalid_json"]
    E -->|"Cached: !no-transform && !sensitive"| F["emit_canonical=true -> SipHash key -> cache lookup"]
    F -->|"Hit"| FHIT["Return cached response"]
    F -->|"Miss"| D
    E -->|"Uncached: no-transform or sensitive (if Slice 0 requires)"| G["emit_canonical=false (no value buffer) -> decode_json_bytes"]
    D --> H{"skip_ws(body) >= body.len()?"}
    H -->|"Yes"| I["400 empty_body (errors omitted)"]
    H -->|"No"| J["std.json.decode_bytes&lt;T&gt;(body)"]
    J -->|"Ok(T)"| K["Return T"]
    J -->|"Bad { field, found }"| L{"field == None OR syntax/framing token?"}
    L -->|"Yes"| M["400 invalid_json (errors omitted)"]
    L -->|"No (named field)"| N["extract.blood :: sanitize_field_path(field)"]
    N -->|"None (raw.len() > 256 or empty)"| M
    N -->|"Some(path <= 64 bytes)"| O["422 invalid_json_field + 1 closed-vocab FieldViolation"]
    B -->|"decode_query / decode_form"| P["UTF-8 + checked_content_type (form) -> codec.blood static 400/415"]
    P -->|"Wrong Content-Type"| P415["415 unsupported_media_type"]
    P -->|"MalformedQuery"| Q["400 invalid_query_string / invalid_form_body (errors omitted)"]
    P -->|"Missing / Duplicate / InvalidField"| R["extract.blood :: sanitize_field_path(name)"]
    R -->|"None (raw.len() > 256 or empty)"| Q
    R -->|"Some(path <= 64 bytes)"| S["422 + 1 closed-vocab FieldViolation"]
```

**Canonical Error Table (`codec.blood`, `decode_json`, `decode_json_bytes`, `QueryCache`, `decode_query`, `decode_form`):**

| Source / Failure Case | HTTP | Top-Level `Error.code` | Top-Level `Error.message` | `FieldViolation` (`path` <= 64 bytes, plain) |
| --- | --- | --- | --- | --- |
| Duplicate `Content-Type` (`checked_content_type`) | `400` | `duplicate_content_type` | `"duplicate Content-Type header is not allowed"` | omitted |
| Non-UTF-8 or malformed `Content-Type` (`codec.blood`) | `400` | `invalid_content_type` | `"malformed Content-Type header"` | omitted |
| Wrong `Content-Type` (`codec.blood`) | `415` | `unsupported_media_type` | `"unsupported Content-Type media type"` | omitted |
| Unsatisfiable `Accept` (`codec.blood`) | `406` | `not_acceptable` | `"Accept header cannot be satisfied"` | omitted |
| Empty or whitespace-only JSON body (`decode_json_bytes` or `QueryCache`) | `400` | `empty_body` | `"JSON request body must not be empty"` | omitted |
| Duplicate JSON object key (`QueryCache` JSON/`*+json`; non-`QueryCache` conditional on Slice 0) | `400` | `duplicate_json_key` | `"duplicate JSON object key is not allowed"` | omitted |
| JSON nesting `> std.json.MAX_DEPTH` (`QueryCache`) | `400` | `json_too_deep` | `"JSON nesting exceeds maximum depth"` | omitted |
| Trailing bytes (`QueryCache`; `decode_json_bytes` emits `invalid_json` unless Slice 0 distinguishes) | `400` | `trailing_json_bytes` | `"unexpected trailing bytes after JSON value"` | omitted |
| JSON root syntax, root wrong type, nested syntax token, or field failing `sanitize_field_path` | `400` | `invalid_json` | `"malformed JSON request body"` | omitted |
| JSON missing required field (exact Slice 0 tuple) | `422` | `invalid_json_field` | `"request body failed field decoding"` | `{ path, code: "required", message: "missing required field" }` |
| JSON unknown field (`@std.Json(deny_unknown_fields: true)`, exact Slice 0 tuple) | `422` | `invalid_json_field` | `"request body failed field decoding"` | `{ path, code: "unknown_field", message: "unknown field is not allowed" }` |
| JSON value mismatch (exact Slice 0 tuple, incl. numeric overflow) | `422` | `invalid_json_field` | `"request body failed field decoding"` | `{ path, code: "invalid_value", message: "invalid field value" }` |
| Query/form invalid UTF-8 | `400` | `invalid_query_utf8` / `invalid_form_utf8` | `"request query string is not valid UTF-8"` / `"request form body is not valid UTF-8"` | omitted |
| Query/form `MalformedQuery` or field failing `sanitize_field_path` | `400` | `invalid_query_string` / `invalid_form_body` | `"malformed query string"` / `"malformed form request body"` | omitted |
| Query/form `MissingField` | `422` | `missing_query_param` / `missing_form_field` | `"missing required field"` | `{ path, code: "required", message: "missing required field" }` |
| Query/form `DuplicateField` | `422` | `duplicate_query_param` / `duplicate_form_field` | `"duplicate field is not allowed"` | `{ path, code: "duplicate_field", message: "duplicate field is not allowed" }` |
| Query/form `InvalidField` (ignoring `InvalidField.detail`) | `422` | `invalid_query_param` / `invalid_form_field` | `"invalid field value"` | `{ path, code: "invalid_value", message: "invalid field value" }` |

*Exact `std.json.Bad` token match arms are recorded in [`docs/spike-notes.md`](../spike-notes.md) during Slice 0 before starting Slice 2.*

*   **Shared `Content-Type` helper (`codec.blood::checked_content_type`):** Add `checked_content_type(req: http.Request) -> Option<str> fails { vein.core.Error }` in `pkg/vein/http/codec.blood` mapping `single_header_checked(req, "content-type")` (`.Duplicate` -> `400 duplicate_content_type`, `.InvalidUtf8` -> `400 invalid_content_type`, `.Absent` -> `.None`, `.Single(v)` -> `.Some(v)`). All five call sites (`check_request_head`, SSE `QUERY`/fallback `POST`, `decode_json`, `decode_form`, `validate_query_request`) reuse it.
*   **`decode_json_bytes<T>` contract (`pkg/vein/http/extract.blood`):**
    *   Signature: `pub fn decode_json_bytes<T: std.Json>(body: [u8]) -> T fails { vein.core.Error }`.
    *   Empty check uses `std.json.skip_ws(body, 0u64) >= body.len()` to match `QueryCache` on whitespace-only bodies.
    *   Runs single-pass `std.json.decode_bytes<T>`, emitting `400 invalid_json` on trailing bytes (or aligning to `trailing_json_bytes` if Slice 0 distinguishes trailing bytes) and mapping duplicate JSON keys to `400 duplicate_json_key` **only** if Slice 0 confirms a matching `std.json.Bad` tuple (otherwise non-`QueryCache` last-write-wins behavior — including `POST`/`PUT`/`PATCH` and cacheless `ROUTE_SSE_QUERY` — is documented in [Risks & Limits](#risks--limits)).
    *   All four `examples/*` apps (`auth-api` via `match try` — Blood's error-catching match idiom — inside `get_or_compute`; `realtime-chat` on `ROUTE_SSE_QUERY`, calling `decode_json_bytes<T>` directly without `QueryCache`) and `benchmarks/vein/main.blood` replace manual `std.json.decode_bytes` catches with `decode_json_bytes<T>`.
*   **Single parameterized cursor walker in `QueryCache` (`pkg/vein/http/query_cache.blood`):**
    *   Add shared `is_json_media_type(ct: str) -> bool` on lowercased `parse_media_type(ct)`: `mt == "application/json" || (mt.contains("/") && mt.ends_with("+json") && !mt.ends_with("/+json"))` (rejecting `"application/+json"`).
    *   Replace `push_canonical_cursor` plus the redundant `end_cur.skip_value()` pass with one private cursor walker (`walk_query_json`, parameterized by `emit_canonical: bool` and `Option<std.crypto.SipKey>`) tracking root end offset inline. Track seen decoded keys per object with `std.SecureMap.with_key(sip_key)` when keyed (never unseeded `std.Map`), or sorted `Vec<str>` when unkeyed (`canonicalize_json` delegates with `emit_canonical: true`). This avoids serialized value/output buffering before duplicate detection, while key tracking still scales with unique key count up to `ServeConfig.max_body_bytes`.
    *   Gate running `walk_query_json(..., emit_canonical: false)` in `get_or_compute` (for `route.sensitive` and `no_transform` JSON/`*+json`) on Slice 0 confirming what `std.json.decode_bytes<T>` fails to reject. Keep `compute_key(..., no_transform: true)` hashing raw bytes as a cache-key helper for direct callers (noting direct callers bypass duplicate-key validation). Check `std.json.Cursor` depth safety in Slice 0 before removing `check_depth_at`.
*   **Single audited sanitizer (`vein.log.sanitize_str` reused by `extract.blood::sanitize_field_path`):**
    *   Extend `vein.log.sanitize_str` directly rather than calling Blood `0.0.25`'s `ansi.strip_into` because Vein also strips C0/C1/DEL (replaced with `' '`), `U+2028`/`U+2029`, and Unicode bidi controls for CRI logs. Fix the bare-`ESC` arm to consume `next` **only** when `bs[next] < 0x80u8` (keeping `\x1bé` intact instead of wiping the string to `""`), delete Unicode bidi formatting code points (`U+202A..=U+202E`, `U+2066..=U+2069`, `U+200E..=U+200F`, `U+061C`) with zero output bytes, and keep the existing EOF-terminating loop for unclosed OSC sequences (already a valid UTF-8 boundary; no cap/abort mode added to `vein.log`).
    *   Implement `priv fn sanitize_field_path(raw: str) -> Option<str>` inside `pkg/vein/http/extract.blood` without duplicating the byte scanner: short-circuit `if raw.len() > 256u64 { return .None }` in O(1), call `vein.log.sanitize_str(raw)`, trim whitespace, truncate via `floor_char_boundary` to `<= 64` valid UTF-8 bytes, trim trailing whitespace, and return `.None` if empty. Callers map `.None` to their `400` code (`invalid_json`, `invalid_query_string`, or `invalid_form_body`).
*   **Plain `Violations` path alignment:** Update `"$.<field>"` literals to `"<field>"` across tests, all four examples, and `benchmarks/vein`. Keep `vein.core.Violations` and `path_param<T>` (`400 InvalidInput`) unchanged.

### 3. Core HTTP Head Validation (`413`, `Content-Type`), Symmetric `OpDef.output_type` & Layer 0 Headers

*   **`CompiledRoutes` normalization (`pkg/vein/http/routes.blood`):**
    *   Keep `ServeConfig.max_body_bytes` as the single reactor ceiling (no `reactor_max_body` split and no `MAX_ROUTE_BODY_CEILING` `64 MiB` widening while `BodyPlan.Spool` is deferred).
    *   Add `pub default_max_body: u64 = 1_048_576u64` to `CompiledRoutes` (populated from `CompiledRoutes.compile`).
    *   Check `if r.ws.is_some() { 0u64 }` **before** matching `r.body_plan` (`.Discard => 0u64`, `.Buffer { max_bytes: .Some(m) } => m`, `.Worker { max_bytes: .Some(m) } => m`, else `r.max_body ?? default_max_body`), documenting that `.Discard` and WS routes normalize `eff_max` to `0u64` (overriding any explicit `r.max_body`). Write `eff_max` into both `mr.max_body` and `r.max_body`.
    *   Reject any route declaring `eff_max > default_max_body` at startup with `RouteConflict.InvalidPattern` naming the route path, declared `max_body`, and `VEIN_MAX_BODY_BYTES`.
    *   Share one private `.Spool | .Pipe` validation helper between `CompiledRoutes.compile` and `register_compiled_routes`, removing stale `"in v0.2.0"` phrasing.
*   **`check_request_head` refactor and early `413`/`400` (`pkg/vein/http/adapter.blood`):**
    *   `should_validate` selects `QUERY`, `compat_post_fallback` `POST`, and body-write methods (`POST`/`PUT`/`PATCH`) for `Content-Type` checks. The empty-form short-circuit skips `validate_content_type` on form routes with no `Content-Type`, non-chunked framing, and `content_length == 0`.
    *   Extract private `reply_early_head` (taking optional `(max_body_bytes, content_length)` for `413` span attributes, or splitting `init_early_head`) and delegate to existing `finish_early_outcome`. Keep `AccessRecord.bytes_in = 0u64` on **all** pre-buffering rejects including `413` so unauthenticated headers cannot skew ingress-byte metrics; record declared `head.content_length` solely on root span attribute `http.request.body.size`.
    *   Keep `405` discovery first. Run `!head.chunked && head.content_length > limit` **before** `should_validate` and `.Discard` / `accepted_media_types.len() == 0` early returns: enforce `0u64` when `meta.route_id >= OPTIONS_OFFSET` (resolving `(span_name, route_path, is_probe)` via `compiled.find_path_by_options_id(meta.route_id)`), synchronized `mr.max_body` on matched routes, and `compiled.default_max_body` on unmatched non-`405` routes (`route_path = ""`, `span_name = method_name`, `is_probe = false`).
    *   Emit `413` via existing `vein.http.status_problem_response(413u16, "payload_too_large", "request body exceeds maximum allowed size", ...)`, recording root span attributes `vein.error.code = "payload_too_large"`, `vein.http.max_body_bytes = limit`, and `http.request.body.size = head.content_length` (`vein.core.Error` stays at 13 variants).
    *   Before the empty-form short-circuit on body-validated routes (and on SSE `QUERY`/fallback `POST`), call `codec.blood::checked_content_type(req)`.
*   **Symmetric `OpDef.output_type: Option<str> = .None` (`pkg/vein/core/{op,openapi}.blood`):**
    *   Change `pub output_type: str` to `pub output_type: Option<str> = .None` (symmetric with `OpDef.input_type`). Update both `Registry.add_probes()` entries (`health` and `ready`) to `.Some("ProbeResponse")`.
    *   In `Registry.validate`: permit `.None` strictly when `(op.kind != .Stream && op.kind != .BidiStream)` and `op.http` is `.Some(hb)` with `hb.produced_media_types.len() == 0u64` and `(hb.success_status == 204u16 || is_redirect_status(hb.success_status))`; otherwise fail with `invalid_input("missing_output_type", ...)`.
    *   In `openapi_json`: `204` and redirects already omit `responses.<status>.content` (`EmptyOutput` leaked into `components.schemas`). Match `op.output_type` explicitly with `.Some(out_name)` / `.None => ()` (never panicking on unvalidated registries), delete placeholder `EmptyOutput` from `examples/auth-api/schema.blood`, set `output_type: .None` on `login_form` (`303`), wrap remaining literals in `.Some("...")`, and regenerate example artifacts via `./scripts/regen.sh`.
*   **Layer 0 proxy security headers (`templates/production-proxy/`):**
    *   **Caddy (`Caddyfile`, byte-synced with `cmd/vein-cli/scaffold.blood`):** Add `request_body { max_size 1MiB }` (verifying Caddy's binary unit parser in Slice 3), `header ?X-Frame-Options "DENY"`, `header ?Referrer-Policy "strict-origin-when-cross-origin"`, and commented `# header ?Content-Security-Policy "default-src 'self'"` (warning against `unsafe-inline`).
    *   **nginx (`nginx.conf`):** Add `client_max_body_size 1m;`, `map` guards for set-if-absent headers, `add_header ... always;` repeated across `/events`, `/ws`, and `/`, **and** repeat all four `proxy_set_header ... "";` clearing directives (`X-Auth-Subject`, `X-Auth-Scopes`, `X-Auth-Tenant`, `X-Vein-Proxy-Secret`) inside `/events`, `/ws`, and `/` (any `location`-level `proxy_set_header` cancels `server`-level directives). Keep `add_header X-Accel-Buffering no;` on `/events` only if downstream chained nginx proxies are supported; otherwise drop it so `add_header ... always;` can live once in `server {}` (`proxy_buffering off;` already disables buffering locally).
    *   **Envoy (`envoy.yaml`):** Add `response_headers_to_add` with `append_action: ADD_IF_ABSENT` (plus commented CSP starter), active `request_headers_to_remove: ["x-auth-subject", "x-auth-scopes", "x-auth-tenant", "x-vein-proxy-secret"]` with an ordering comment noting placement relative to `ext_authz`/`jwt_authn`/`request_headers_to_add`, and a comment explaining why `envoy.filters.http.buffer` is omitted (to avoid buffering SSE streams).

### 4. Pre-Alpha Surface Pruning, Touched-File Observability Fixes & `ADR-025`

*   **Delete `Context.deadline_ns`:** Remove the field from `vein.core.Context`, `Context.with_principal`, `child_context_for_span`, and `core_tests.blood`.
*   **Remove `<git-url>` cloning and `.Process` from `vein-cli`:** Delete `is_git_url` and the `git clone` branch from `scaffold.blood`, drop `.Process` from `cmd/vein-cli/package.blood` (`caps` and `test_caps`), `run_cli`, `main`, and `cmd_new_parsed`, add `choices: ["minimal", "production-proxy"]` via `opt_attrs` (keeping an explicit `match preset` fallback aligned with `""` handling pending Slice 0), and remove `std.sys.Process.Test` from all 7 `provide`-wrapped tests in `cli_tests.blood`.
*   **Observability fixes inside already-touched files:**
    *   `adapter.blood`: attach closed-vocabulary `vein.error.code` on root spans for all non-empty `4xx`/`5xx` error codes (keeping `SpanStatus = .Unset` for `4xx`).
    *   `runtime.blood`: at Stage 5a, trigger `"vein.trace.otlp_flush_failed"` when `!report.export_ok || report.dropped_on_timeout > 0u64 || report.stats.dropped > 0u64 || report.stats.export_errors > 0u64`, adding `dropped` and `export_errors`. In `run_otlp_export_loop`, bind `.Err(err)` and log `"vein.trace.otlp_export_failed"` with exact `std.log.Field` keys: `dropped`, `export_errors` (from `processor.stats()`), `error_kind`, `http_status` (when present), `retryable`, and optional `error_detail` passed through `vein.trace.sanitize_url_credentials` + `vein.log.sanitize_str`.
    *   `password.blood`: attach `ctx.trace` and `request_id` on `argon2_phc_rejected` log calls inside `verify_optional`.
    *   `sink.blood`: parameterize `extract_sanitized_field(rec, key: str, max_bytes: u64)` (returning `.None` on non-`Str`/empty, without reserving `"error_code"`), emit `parent_span_id` (omitted when `.None`), `trace_sampled`, and `error_code` (`<= 64` bytes), and add one `include_extras: bool` retry dropping those three optional fields before `no_rid_trunc` (updating the baseline-cap comment).
*   **Governance (`ADR-025`):** Record `ADR-025` in [`docs/DECISIONS.md`](../DECISIONS.md) covering: (a) Blood `0.0.25` unified `std.log.SpanContext` / `Option<otel.TraceContext>` and fail-closed header checks, (b) unified `400`/`422` decoding + `codec.blood` zero-echo + `sanitize_field_path` reuse, (c) HTTP/OpenAPI fixes (`status_problem_response(413)`, symmetric `OpDef.output_type: Option<str> = .None`), (d) pre-alpha pruning (`deadline_ns`, `<git-url>`/`.Process`, `dropped_spans_total`), and (e) deferrals (`BodyPlan.Spool`/files, MCP, `@derive(std.JsonSchema)`).

## Alternatives Considered

### Alternative A: Shipping `examples/files-web/` With Vendored `htmx.min.js`, `htmx.blood`, and `BrowserAuthRedirect`

*   **Pros:** Demonstrates end-to-end server-rendered HTML, htmx partial swaps, and bounded uploads in one copyable example.
*   **Cons:** Vendors a third-party frontend library inside the repository, ties example helpers and tests to `HX-*` wire behavior, and introduces a fifth example binary plus generated OpenAPI/registry drift checks.
*   **Reason for Rejection:** Violates third-party framework neutrality ([`ADR-024`](../DECISIONS.md#adr-024-v020-four-layer-boundary-value-adding-wrapper-rule--opt-in-otlp)); Vein does not bind core docs, examples, or adapters to a single frontend library during pre-alpha.

### Alternative B: Shipping `download_response`, `sanitize_filename`, and Buffered or Multipart File Uploads Before `BodyPlan.Spool`

*   **Pros:** Provides safe attachment headers and basic upload handling on Blood `0.0.25`.
*   **Cons:** Blood `0.0.25` still leaves `http.CompletedBody.Spooled`, `BodyPlan.Spool`, and Layer 1 RFC 7578 multipart parsing unimplemented. Writing a custom multipart wire parser duplicates Layer 1 `pkg/http` work, buffered multi-MiB uploads stay resident in reactor RAM, and dropping `examples/files-web/` leaves `download_response` with zero non-test callers under `blood lint --dead`'s `"only tests use it"` check ([`ADR-019`](../DECISIONS.md#adr-019-agent-first-ergonomics-p0-scaffoldopenapi-fixes--pre-v010-surface-simplification)).
*   **Reason for Rejection:** Defer file upload/download helpers until upstream Blood implements `CompletedBody.Spooled`, `BodyPlan.Spool`, and Layer 1 multipart support.

### Alternative C: Keeping Per-Route `reactor_max_body`, `MAX_ROUTE_BODY_CEILING` (`64 MiB`), `HarnessConfig.max_body_bytes`, `put_bytes`, and `MediaKind.{Text,Binary}` OpenAPI Schemas

*   **Pros:** Allows individual `.Worker` routes to declare larger buffered body limits than `ServeConfig.max_body_bytes` and emits binary/text OpenAPI schemas without placeholder JSON structs.
*   **Cons:** No repository example declares `max_body > 1 MiB`, binary `PUT`, or `text/*` `Registry` operations once `examples/files-web/` is dropped. Raising global `http.Config.max_body` up to `64 MiB` widens the chunked-body buffering ceiling for unmatched `404` URLs inside e.g., `256 MiB` containers, and `vein.test.{Client,App}.put_bytes` introduces asymmetric test-only surface with no `post_bytes`/`patch_bytes` counterpart.
*   **Reason for Rejection:** Defer upload-driven `max_body` decoupling, `put_bytes`, and `MediaKind.{Text,Binary}` OpenAPI branches until `BodyPlan.Spool` and a real non-test caller exist. Apps needing `> 1 MiB` buffered payloads today raise `VEIN_MAX_BODY_BYTES` explicitly.

### Alternative D: Adding a 14th `vein.core.Error.PayloadTooLarge` Variant

*   **Pros:** Gives future `.Worker` handlers a typed `fail vein.core.payload_too_large(...)` error for dynamic per-user upload quotas.
*   **Cons:** Breaks every exhaustive `match` on `vein.core.Error`, breaks `v0.2.0` JSON variant tags, and forces updates to `core_tests.blood` (`13u64` -> `14u64`), `http_tests.blood`, and OpenAPI `413` responses across all examples — even though zero handlers emit dynamic `413` errors while uploads are deferred.
*   **Reason for Rejection:** Reuse existing `vein.http.status_problem_response(413u16, "payload_too_large", ...)` (already used for `405`, `426`, `501`, and `503`) to emit correlated RFC 9457 `413` responses with zero `vein.core.Error` enum churn.

### Alternative E: Using Sentinel Empty String `OpDef.output_type: ""` Instead of `Option<str> = .None`

*   **Pros:** Avoids changing `output_type` literals from `"Foo"` to `.Some("Foo")` in existing `schema.blood` files.
*   **Cons:** Sits directly beside `OpDef.input_type: Option<str> = .None`, introducing two different encodings of "no JSON schema" on adjacent fields and forcing sentinel `""` checks across `Registry.validate`, `openapi.blood`, and future consumers.
*   **Reason for Rejection:** Vein is pre-`1.0` ([`ADR-001`](../DECISIONS.md#adr-001-track-latest-blood--zero-backward-compatibility)); change `OpDef.output_type` to `Option<str> = .None` strictly for bodyless `204`/`3xx` non-streaming operations so it matches `input_type` and removes `EmptyOutput` from `examples/auth-api/schema.blood`.

### Alternative F: Returning `422 duplicate_field` Instead of `400 duplicate_json_key` for Duplicate JSON Object Keys on `QUERY`

*   **Pros:** Uses the same `422` HTTP status code as duplicate query-string and form parameters.
*   **Cons:** Duplicate JSON object keys are an RFC 7493 / [`ADR-008`](../DECISIONS.md#adr-008-rfc-10008-http-query-security--caching-defaults) wire parser-differential hazard (unlike duplicate URL/form parameters, which are valid wire syntax colliding with a single-value struct field). Keeping `400` inside `QueryCache` while letting `no-transform` / `sensitive: true` return `422` creates an inconsistent status code on the same endpoint.
*   **Reason for Rejection:** Standardize duplicate JSON object keys on `400 InvalidInput` (`code: "duplicate_json_key"`, static message `"duplicate JSON object key is not allowed"`, `errors` omitted) across both cached and uncached `no-transform` / `sensitive: true` `QUERY` requests (and `*+json`), removing raw `'$k'` interpolation.

### Alternative G: Shipping an MCP Server (`vein-cli` Stdio MCP or `pkg/vein/mcp` Runtime Adapter)

*   **Pros:** Exposes Vein CLI commands or application operations directly to MCP-enabled clients.
*   **Cons:** For developer tooling, coding agents already call `vein * --json`, `blood map --sig`, `skills/vein/SKILL.md`, and `/llms.txt` on demand without running a daemon or paying per-turn MCP tool-schema token costs, and adding `pkg/mcp` to `cmd/vein-cli` breaks [`ADR-002`](../DECISIONS.md#adr-002-zero-cap-pure-veincore-bottom-up-dag--sql-free-boundary) (`vein-cli` depends solely on `vein.core`). For runtime apps, Blood `0.0.25`'s `pkg/mcp` is `(early)` and `stdio`-only with no Streamable HTTP transport.
*   **Reason for Rejection:** Skip MCP for `v0.3.0`; revisit `pkg/vein/mcp` only after upstream Blood stabilizes `pkg/mcp` and ships Streamable HTTP transport.

### Alternative H: Adopting Blood `0.0.25` `@derive(std.JsonSchema)` or `http.ApiContract` (Wholesale or Hybrid)

*   **Pros:** Could reduce manual `TypeDef`/`FieldDef` definitions in `schema.blood` files.
*   **Cons:** `std.JsonSchema.json_schema()` emits inline `std.json.Value` trees without `#/components/schemas/<Name>` `$ref` graphs, `std.json.Value` lacks `std.Eq` (breaking `Registry` round-trip equality tests), and Blood `0.0.25` lacks format/deprecation attributes and recursive `Box<T>` support. Adding a parallel hybrid `TypeKind.JsonSchema` branch violates [`ADR-019`](../DECISIONS.md#adr-019-agent-first-ergonomics-p0-scaffoldopenapi-fixes--pre-v010-surface-simplification) ("one canonical API per task").
*   **Reason for Rejection:** Defer `@derive(std.JsonSchema)` and `http.ApiContract` evaluation until upstream Blood adds `$ref` graphs, `std.Eq` on `std.json.Value`, and schema attributes.

### Alternative I: Keeping Unwired `Context.deadline_ns`

*   **Pros:** Preserves the existing field on `vein.core.Context` without touching call sites.
*   **Cons:** Zero runtime readers or writers exist anywhere in Vein or examples, adding dead state copied across `with_principal` and `child_context_for_span`.
*   **Reason for Rejection:** Delete `Context.deadline_ns` so `vein.core.Context` exposes only active fields ([`ADR-019`](../DECISIONS.md#adr-019-agent-first-ergonomics-p0-scaffoldopenapi-fixes--pre-v010-surface-simplification)).

### Alternative J: Keeping `vein new --preset <git-url>` and `.Process` in `vein-cli`

*   **Pros:** Preserves the existing CLI flag for cloning arbitrary external template repositories.
*   **Cons:** Executes an unvalidated `git clone --depth 1` subprocess with no external template ecosystem and forces `.Process` onto `cmd/vein-cli/package.blood` (`caps` and `test_caps`).
*   **Reason for Rejection:** Remove `<git-url>` cloning and drop `.Process` from `vein-cli`, restricting `--preset` to `["minimal", "production-proxy"]`.

### Alternative K: Adding Speculative `Violations` Helpers or Runtime JSON Schema Validation

*   **Pros:** Runtime JSON Schema validation could enforce string formats and numeric bounds without handler code.
*   **Cons:** None of the four examples call anything on `Violations` beyond `require_non_empty` and `require_max_len`, and a runtime JSON Schema `2020-12` engine duplicates `@derive(std.Json)` decoding while adding regex/ReDoS/`$ref` surface.
*   **Reason for Rejection:** Keep `Violations` unchanged and rely on static `@derive(std.Json)` decoding plus explicit `Violations` checks ([`ADR-019`](../DECISIONS.md#adr-019-agent-first-ergonomics-p0-scaffoldopenapi-fixes--pre-v010-surface-simplification)).

## Risks & Limits

| Risk / Limit | Impact | Mitigation |
| --- | --- | --- |
| Blood `0.0.24`/`0.0.25` ownership and `std.tasks.Tasks` migration blast radius | Larger Slice 1a diff across `pkg/vein/http/{server,runtime}.blood` and tests if `.clone()`/`.view_of_mut()` or `Tasks` rules tighten unexpectedly. | Run Slice 0 dry-run (`BLOOD_TOOLCHAIN=local`, `blood rewrite --to 0.0.24 --from 0.0.23`) and record every failing site in [`docs/spike-notes.md`](../spike-notes.md) before Slice 1a edits. |
| Duplicate JSON keys outside `QueryCache` (`POST`/`PUT`/`PATCH` and cacheless `QUERY` such as `ROUTE_SSE_QUERY`) if `std.json.decode_bytes` uses last-write-wins | Non-`QueryCache` JSON endpoints could differ from `QueryCache`'s `400 duplicate_json_key` rejection. | Record Slice 0 empirical behavior in [`docs/spike-notes.md`](../spike-notes.md); map duplicate keys to `400` in `map_json_bad` if emitted, otherwise document the upstream limit here and in [`site/content/web.md`](../../site/content/web.md). |
| `QUERY` JSON key tracking memory/CPU on adversarial `1 MiB` payloads | Collecting and normalizing unique keys inside `QueryCache` scales with key count up to `ServeConfig.max_body_bytes` (`1 MiB` default). | Use `std.SecureMap.with_key(sip_key)` when keyed (never unseeded `std.Map`), avoid serialized value/output buffering on `emit_canonical: false`, and cap request bodies at `1 MiB`. |
| `Transfer-Encoding: chunked` `413` bypasses `check_request_head` | Oversized chunked payloads hit Blood's reactor `413` backstop without `X-Request-Id`, `AccessRecord`, or OTel spans. | Enable Layer 0 proxy `413` logging and streaming-safe `1 MiB` caps in Caddy (`1MiB`) and nginx (`1m`) ([`templates/production-proxy/README.md`](../../templates/production-proxy/README.md)) until Blood exposes reactor rejection hooks. |
| nginx `location`-level `add_header` and `proxy_set_header` inheritance (plus `always`) | Any `location` setting `add_header` or `proxy_set_header` silently drops `server`-level directives, and omitting `always` drops headers on `4xx`/`5xx`. | Repeat `map`-guarded `add_header ... always;` and all four `proxy_set_header ... "";` clearing directives explicitly in `/events`, `/ws`, and `/` inside [`templates/production-proxy/nginx.conf`](../../templates/production-proxy/nginx.conf). |
| Unauthenticated `traceparent` `Warn` logs on high-volume probes/traffic | Malformed duplicate or non-UTF-8 `traceparent` headers emit log records per request if not demoted on probes. | Rely on Layer 0 rate limits and `AsyncSink` priority dropping (optional 1-line `Debug` demotion when `is_probe` is true; no in-framework rate limiter). |
| Unstripped `X-Auth-*`/`X-Vein-Proxy-Secret` headers in copied proxy configs | Operators deploying proxy templates without active header stripping allow clients to spoof identity headers if `ProxyAuth` is misconfigured. | Enable active header stripping in all three templates (`Caddyfile`, `nginx.conf`, and `envoy.yaml`). |

## Non-Functional Requirements

*   **Security & Privacy:**
    *   `QueryCache` stops interpolating raw duplicate JSON object keys (`'$k'`), and `pkg/vein/http/codec.blood` stops interpolating raw `Content-Type` and `Accept` headers.
    *   `vein.log.sanitize_str` fixes bare-`ESC` consumption (`< 0x80u8`) and deletes Unicode bidi formatting code points with zero output bytes. `extract.blood`'s `sanitize_field_path` short-circuits `raw.len() > 256` in O(1), reuses `vein.log.sanitize_str`, and truncates to `<= 64` valid UTF-8 bytes.
    *   Extractor `FieldViolation.message` and top-level `Error.message` values use static strings only — never echoing `std.json.Bad.expected`, `http.QueryError.InvalidField.detail`, raw headers, or raw `QUERY`/form payloads.
    *   Duplicate or non-UTF-8 `traceparent` headers drop `traceparent`, `tracestate`, and `baggage` fail-closed. Duplicate or non-UTF-8 `Content-Type` headers fail closed with `400` before the empty-form short-circuit.
    *   Dropping `<git-url>` cloning removes an unvalidated `git clone` subprocess path and removes `.Process` from `cmd/vein-cli/package.blood` (`caps` and `test_caps`).
    *   Layer 0 proxy templates use set-if-absent security headers and active `X-Auth-*`/`X-Vein-Proxy-Secret` stripping (see [Technical Plan §3](#3-core-http-head-validation-413-content-type-symmetric-opdefoutput_type--layer-0-headers) and [Risks & Limits](#risks--limits)).
*   **Performance & Latency:**
    *   Valid-path `decode_json<T>` and `decode_json_bytes<T>` run `std.json.decode_bytes<T>` once with zero extra passes; `sanitize_field_path` runs only on error paths with an O(1) `256`-byte guard and `64`-byte output cap.
    *   Uncached `no-transform` / `sensitive: true` JSON `QUERY` requests run `walk_query_json(..., emit_canonical: false)` only if Slice 0 confirms `std.json.decode_bytes` misses duplicate keys or trailing bytes.
    *   Deferring `64 MiB` buffered per-route `reactor_max_body` keeps unmatched and chunked reactor buffering ceilings pinned at `ServeConfig.max_body_bytes` (`1 MiB` default) inside e.g., `256 MiB` containers.
    *   Deleting trace conversion helpers removes per-span conversion work.
*   **Rollout, Compatibility & Rollback:**
    *   Pre-`1.0` breaking release ([`ADR-001`](../DECISIONS.md#adr-001-track-latest-blood--zero-backward-compatibility), zero compatibility shims). Callers upgrading from `v0.2.0` must move to Blood `0.0.25`, update custom `vein.trace.Tracer` layers to `Option<otel.TraceContext>`, wrap `OpDef.output_type` in `.Some("...")` (or `.None` on bodyless `204`/`3xx` routes), remove `Context.deadline_ns` references, stop passing `--preset <git-url>` to `vein new`, and expect `400` on JSON syntax/duplicate-key failures plus `422` with sanitized plain-name `FieldViolation` on named field failures.
    *   See [Technical Plan §1](#1-blood-0025-upgrade-unified-stdlogspancontext--shared-header-parsing) for `scaffold.blood` staging alongside `VEIN_VERSION = "0.3.0"` and [Risks & Limits](#risks--limits) for chunked `413` behavior.
    *   Rollback is reverting the PR or tag and restoring `toolchain: "0.0.23"` and the previous `package.lock`.

--------------------------------------------------------------------------------

## Additional Resources

*   [PHILOSOPHY.md](../PHILOSOPHY.md) — 7 core principles and 10-point pre-change gate.
*   [DECISIONS.md](../DECISIONS.md) — `ADR-001`–`ADR-024` (extended with `ADR-025` in Slice 4).
*   [ROADMAP.md](../../ROADMAP.md) — Strategic roadmap and deferred backlog (`#2`–`#10`).
*   [spike-notes.md](../spike-notes.md) — Empirical Blood mechanics and pitfalls.
*   [vein-v020-boundary.md](./vein-v020-boundary.md) & [vein-v020-stabilization.md](./vein-v020-stabilization.md) — Prior `v0.2.0` specs.
*   Blood `0.0.24` / `0.0.25` toolchain migration bundles (installed under `~/.blood/toolchains/v0.0.25/share/migrations/` and `share/skill/`: `UPGRADE.md`, `to-0.0.24.blood`, `std.sig`, `pkg.sig`).

## Future Improvements

*   **Streaming uploads, multipart parsing, and safe downloads (`v0.4+`):** Revisit `BodyPlan.Spool`, `CompletedBody.Spooled`, Layer 1 RFC 7578 multipart parsing, per-route `reactor_max_body` isolation, `download_response`, and `MediaKind.{Text,Binary}` OpenAPI `3.2.0` schemas once upstream Blood implements spooled bodies and multipart.
*   **`@derive(std.JsonSchema)` and `http.ApiContract` convergence (`v0.4+`):** Revisit once Blood adds named `$ref` graphs, `std.Eq` on `std.json.Value`, and schema format/doc attributes so Vein can replace (not duplicate) `SchemaIR`.
*   **`pkg/vein/mcp` runtime adapter:** Revisit once upstream Blood moves `pkg/mcp` out of `(early)` and ships Streamable HTTP transport.
*   **Dotted ancestor JSONPaths:** Adopt once Blood extends `std.meta.derive_json` so `std.json.Bad.path()` returns full ancestor paths instead of only the innermost field name.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

All changes execute across six sequential vertical slices (`Slice 0`, `Slice 1a`, `Slice 1b`, `Slice 2`, `Slice 3`, and `Slice 4`), each mapping 1:1 to a `v0.3.0` GitHub Issue and PR after this spec reaches `Accepted`. Every file touched by the plan is enumerated below. Slice 0 verifies upstream behavior without editing source code and appends findings to `docs/spike-notes.md`; Slices 1a through 4 each leave the repository compiling and passing `./scripts/check.sh`.

### Target Files to Create/Modify/Delete

#### Slice 0 — Empirical Spike on Blood `0.0.25`

##### 1. `docs/spike-notes.md` (Modify)
*   **Type / Scope:** Empirical Blood toolchain log.
*   **Proposed Changes:** Run temporary scratchpad checks outside the repository (deleted after verification) and append a `v0.3.0` Blood `0.0.25` section recording: (a) exact `(bad.field, bad.expected, bad.found)` tuples from `std.json.decode_bytes<T>` for `@std.Json(deny_unknown_fields: true)`, truncated syntax inside a field value (`{"title": "abc`), trailing bytes, `u64`/`i64` overflow, `.Open`/`.OpenList` mismatches, and duplicate declared vs. unknown object keys; (b) whether `std.json.Cursor` safely rejects excessive nesting without `check_depth_at`; (c) `BLOOD_TOOLCHAIN=local`, `blood pkg update`, and `blood rewrite --to 0.0.24 --from 0.0.23` dry-run inventory covering ownership (`.clone()`, `.view_of_mut()`), `std.tasks.Tasks` restrictions in `pkg/vein/http/server.blood` and `pkg/vein/http/runtime.blood`, legacy JSON `"output_type": "OkOut"` decoding into `Option<str>` (`pkg/vein/core/core_tests.blood:597`), and confirmation that `std.os.args()` requires only `.Env` (not `.Process`); (d) whether `cli.Attrs.choices` enforces `.Option` values and whether `SpanContext.child` (`std.sig`) still masks `flags & 1` and sets `is_remote: false` on `0.0.25`; (e) whether `blood fmt` remains unshipped in `0.0.25`; and (f) verified Blood `0.0.25` release archive SHA-256 checksums (`linux-x86_64`, `linux-arm64`, `macos-arm64`), commit hash, and store vintage.

#### Slice 1a — Blood `0.0.25` Upgrade & Unified `std.log.SpanContext`

##### 2. `workspace.blood` and `package.lock` (Modify)
*   **Type / Scope:** Workspace manifest, `.blood` source rewrite, and dependency lockfile.
*   **Proposed Changes:** Raise `toolchain` pin from `"0.0.23"` to `"0.0.25"` in `workspace.blood`. Run `blood rewrite --to 0.0.24 --from 0.0.23` (passing `--allow-dirty` on an uncommitted checkout) to update `.blood` source files, then separately refresh `package.lock` via `BLOOD_TOOLCHAIN=local blood pkg update`, preserving deduplicated `grants` and package `caps` ceilings.

##### 3. `.github/actions/setup-blood/action.yml` and `.github/ISSUE_TEMPLATE/bug.yml` (Modify)
*   **Type / Scope:** CI setup action and issue template.
*   **Proposed Changes:** Bump the supported Blood version pin from `"0.0.23"` to `"0.0.25"` in `action.yml` (otherwise CI exits `1`) and replace all three verified archive SHA-256 checksums (`linux-x86_64`, `linux-arm64`, `macos-arm64`); update the Blood version and commit hash in the placeholder string at `bug.yml:25` (no store vintage exists in `bug.yml`).

##### 4. `scripts/check.sh` and `scripts/fmt-check.sh` (Modify)
*   **Type / Scope:** Repository verification and formatting scripts.
*   **Proposed Changes:** Bump the embedded `demo-ws/workspace.blood` heredoc at `scripts/check.sh:93` from `toolchain: "0.0.23"` to `toolchain: "0.0.25"` (noting `scripts/check.sh:120` strips `toolchain:` from generated `demo/package.blood` in `demo-ws`); verify existing `scripts/check.sh` commands (`blood pkg lock --offline`, `blood --json check`, `blood lint`, `blood lint --dead`, `blood test`) against Blood `0.0.24`/`0.0.25` CLI behavior; update the `v0.0.23` `blood fmt` comment in `scripts/fmt-check.sh` based on Slice 0 findings.

##### 5. `pkg/vein/trace/context.blood`, `pkg/vein/trace/spans.blood`, `pkg/vein/trace/memory.blood`, `pkg/vein/trace/otlp.blood`, and `pkg/vein/trace/trace_tests.blood` (Modify)
*   **Type / Scope:** Tracing library package and unit tests.
*   **Proposed Changes:**
    *   `context.blood`: Delete `to_log_span_context` (`:10-20`), `to_log_span_id` (`:22-24`), and `from_log_span_context` (`:28-39`); add `to_trace_context(sc: std.log.SpanContext, trace_state: str = "") -> otel.TraceContext` (preserving `sc.is_remote`; keep `priv fn` if only `trace_tests.blood` calls it) and `pub fn trace_context_of(ctx: vein.core.Context) -> Option<otel.TraceContext>`; migrate `apply_incoming_headers` directly to string-based `otel.extract_trace_context_from_str` / `otel.parse_baggage` returning `Option<otel.TraceContext>` (setting `ctx.parent_span_id = .Some(parent.span.span_id)`); update `0.0.23` comment references.
    *   `spans.blood`: Update `child_context_for_span` and `start_server_span` for `Option<otel.TraceContext>`, `parent.trace_state`, `span.context.span`, and `Option<std.log.SpanId>` `span.parent_span_id`; assign `ctx.trace = .Some(span.context.span)` (local span, `is_remote == false`); replace repeated `match ctx.trace` blocks and `otel.SpanContext.invalid()` sentinels with `trace_context_of(ctx)`.
    *   `memory.blood` and `otlp.blood`: Change `Tracer.start_span` signature to take `parent: Option<otel.TraceContext>` (keeping `start_span` and `finish_span` inline); delete single-expression `dropped_spans_total` (`otlp.blood:83-85`).
    *   `trace_tests.blood`: Update existing call sites (`:17-18, 117, 169, 255, 323, 327, 331, 335, 339, 342, 367, 396, 417, 425-437`) for `Option<otel.TraceContext>`, `span.context.span`, and `Option<std.log.SpanId>` (replacing `:342` `assert dropped_spans_total(proc) == 1u64` with `assert proc.stats().dropped == 1u64`); add regression tests verifying `root_span.parent_is_remote == true` and `child_span.parent_is_remote == false` under distinct `remote_parent_*` vs. `local_parent_*` `Sampler.parent_based_with` rules, and `to_trace_context` `is_remote` preservation.

##### 6. `pkg/vein/log/sink.blood` and `pkg/vein/log/log_tests.blood` (Modify)
*   **Type / Scope:** Structured logging package and tests (pure `0.0.25` upgrade).
*   **Proposed Changes:** Replace manual `SpanContext` construction in `sink.blood` with Blood `0.0.25`'s `parent_sc.child(child_sid)`; account for `SpanContext.is_remote: bool = false` in `log_tests.blood`.

##### 7. `pkg/vein/http/adapter.blood`, `pkg/vein/http/runtime.blood`, `pkg/vein/http/http_tests.blood`, `pkg/vein/auth/password.blood`, `pkg/vein/auth/session.blood`, `pkg/vein/auth/auth_tests.blood`, `pkg/vein/test/harness.blood`, `pkg/vein/test/assertions.blood`, and `pkg/vein/test/test_tests.blood` (Modify)
*   **Type / Scope:** `Tracer` layer and caller migration to `Option<otel.TraceContext>` (pure `0.0.25` upgrade).
*   **Proposed Changes:** Migrate inline `start_span` in `ServiceRuntime.Runtime` and `Harness.Runtime` to `parent: Option<otel.TraceContext>`; update `password.blood:234,304` (`.None` in `hash_password`, `trace_context_of(ctx)` in `verify_optional`); update `0.0.23` comments in `session.blood`; update `assertions.blood` (`expect_request_id_chain`, `expect_span_tree`), `auth_tests.blood:415-422,429,438`, `http_tests.blood` existing `start_span`/`SpanData` assertions, and `test_tests.blood` ownership fixes.

##### 8. `pkg/vein/config/config_tests.blood` (Modify)
*   **Type / Scope:** Configuration package tests.
*   **Proposed Changes:** Add a TOML array layering test verifying upstream Blood `#6562` array-replacement semantics alongside any Slice 0 ownership updates.

#### Slice 1b — Shared `headers.blood`, Trace/WS/Baggage Hardening & Touched-File Observability Fixes

##### 9. `pkg/vein/http/headers.blood` (Create) and `pkg/vein/http/cookies.blood` (Modify)
*   **Type / Scope:** Shared HTTP header utilities (`namespace vein.http`).
*   **Proposed Changes:** Move `collect_header_values` (keeping `pub fn`), `trim_ascii_ws` (`priv fn`), and `slice_eq_ascii_ci` (`priv fn`) out of `cookies.blood:147,171` into `headers.blood` (keeping `ascii_lower_byte` `pub fn` in `cookies.blood`). ASCII-lowercase both operands inside `slice_eq_ascii_ci` and rename `target_lower` -> `target`. Add `pub enum HeaderCheck { Absent, Single(str), Duplicate, InvalidUtf8 }` and `pub fn single_header_checked(req: http.Request, name: str) -> HeaderCheck` (`.InvalidUtf8` takes precedence over `.Duplicate`; callers map `.Absent` to `.None` before `validate_content_type`).

##### 10. `pkg/vein/http/adapter.blood`, `pkg/vein/http/ws.blood`, `pkg/vein/http/runtime.blood`, `pkg/vein/http/http_tests.blood`, `pkg/vein/auth/jwt.blood`, and `pkg/vein/auth/password.blood` (Modify)
*   **Type / Scope:** Header hardening and runtime/auth observability fixes.
*   **Proposed Changes:**
    *   `adapter.blood`: Keep traceparent/tracestate/baggage extraction pure using `single_header_checked(req, "traceparent")` and comma-joined `collect_header_values(req, "tracestate")` & `collect_header_values(req, "baggage")` (`:83`), dropping on `.Err(())` (and dropping `tracestate`/`baggage` on duplicate/non-UTF-8 `traceparent`); emit `Warn` `"vein.trace.parent_rejected"` (target `"vein.http"`, fields `reason`, `request_id`; optional `Debug` when `is_probe`) and root span attribute `vein.trace.parent_rejected = reason` once after `start_server_span`. Attach closed-vocabulary `vein.error.code` on root spans for all non-empty `4xx`/`5xx` error codes (keeping `SpanStatus = .Unset` on `4xx`).
    *   `ws.blood`: Route `origin`, `sec-websocket-version`, and `sec-websocket-key` inside `validate_ws_upgrade` through `single_header_checked` (without refactoring `header_has_token`).
    *   `jwt.blood`: Collapse existing `collect_header_values` (`:568`) and redundant `req.header("authorization")` check (`:586`) onto `single_header_checked(req, "authorization")`.
    *   `password.blood`: Attach `ctx.trace` and `request_id` on `argon2_phc_rejected` logs inside `verify_optional`.
    *   `runtime.blood`: At Stage 5a (`:641`), trigger `"vein.trace.otlp_flush_failed"` when `!report.export_ok || report.dropped_on_timeout > 0u64 || report.stats.dropped > 0u64 || report.stats.export_errors > 0u64`, adding `dropped` and `export_errors`. In `run_otlp_export_loop` (`:216-220`), bind `.Err(err)` and log `"vein.trace.otlp_export_failed"` with fields `dropped`, `export_errors` (from `processor.stats()`), `error_kind`, `http_status` (when present), `retryable`, and optional `error_detail` (via `vein.trace.sanitize_url_credentials` at `spans.blood:84` + `vein.log.sanitize_str`).
    *   `http_tests.blood`: Update `:2292` if asserting exact `"vein.trace.otlp_flush_failed"` fields; add tests for valid single `traceparent` + multi-line `tracestate`/`baggage`, duplicate/non-UTF-8 `traceparent`, duplicate/non-UTF-8 WS `Origin`, and `vein.error.code` on `4xx` root spans.

##### 11. `pkg/vein/log/sink.blood` and `pkg/vein/log/log_tests.blood` (Modify)
*   **Type / Scope:** CRI truncated-line correlation fields.
*   **Proposed Changes:** Parameterize `extract_sanitized_field(rec, key: str, max_bytes: u64)` (returning `.None` on non-`Str`/empty, without adding `"error_code"` to reserved envelope keys). In `write_truncated_json` (`:149-174`) and `format_jsonl_line` (`:188-199`), emit `parent_span_id` (omitted when `.None`), `trace_sampled`, and `error_code` (`<= 64` bytes), adding one `include_extras: bool` retry dropping those three optional fields before `no_rid_trunc`, and update `sink.blood:175`'s `expected >= 27` comment.

#### Slice 2 — Unified `400`/`422` Request-Decoding Contract, `codec.blood` Zero-Echo, `redact.blood` Fix & `QueryCache` Parity

*Gate: Before starting Slice 2 PR work, record Slice 0's exact `std.json.Bad` match arms in `docs/spike-notes.md` and copy them into Item 13.*

##### 12. `pkg/vein/log/redact.blood` and `pkg/vein/log/log_tests.blood` (Modify)
*   **Type / Scope:** Control-sequence sanitizer and unit tests.
*   **Proposed Changes:** Fix the bare-`ESC` arm (`:43`) to consume `next` only when `bs[next] < 0x80u8` (preventing `\x1bé` from wiping the entire string to `""`); delete Unicode bidirectional formatting code points (`U+202A..=U+202E`, `U+2066..=U+2069`, `U+200E..=U+200F`, `U+061C`) with zero output bytes; keep the existing EOF-terminating loop for unclosed OSC sequences (`:33-42`, no cap/abort mode added to `vein.log`); add regression tests for `\x1bé` preservation and bidi deletion.

##### 13. `pkg/vein/http/codec.blood` and `pkg/vein/http/extract.blood` (Modify)
*   **Type / Scope:** HTTP media-type codec and request extractors (`vein.http`).
*   **Proposed Changes:**
    *   `codec.blood`: Replace raw header interpolation on lines `:32` -> `"malformed Content-Type header"`, `:39` -> `"unsupported Content-Type media type"`, and `:116` -> `"Accept header cannot be satisfied"`. Add `checked_content_type(req: http.Request) -> Option<str> fails { vein.core.Error }` wrapping `single_header_checked(req, "content-type")` with static messages (`"duplicate Content-Type header is not allowed"`, `"malformed Content-Type header"`).
    *   `extract.blood`: Add `pub fn decode_json_bytes<T: std.Json>(body: [u8]) -> T fails { vein.core.Error }` using `std.json.skip_ws(body, 0u64) >= body.len()` for `400 empty_body` and mapping `std.json.Bad` via private `map_json_bad` using the Slice 0 match arms (`required`, `unknown_field`, `invalid_value`, or `400 duplicate_json_key` if emitted by `std.json.decode_bytes`; `400 invalid_json` on trailing bytes unless Slice 0 shows a distinct tuple). Route `decode_json<T>` through `checked_content_type(req)?`, `validate_content_type`, and `decode_json_bytes<T>`. Implement `priv fn sanitize_field_path(raw: str) -> Option<str>` as `if raw.len() > 256u64 { return .None }`, calling `vein.log.sanitize_str(raw)`, trimming whitespace, truncating via `floor_char_boundary` to `<= 64` bytes, trimming trailing whitespace, and returning `.None` if empty (callers map `.None` to `400 invalid_json`, `invalid_query_string`, or `invalid_form_body`). Unify `decode_query<Q>` and `decode_form<Q>` using the Canonical Error Table messages (and `checked_content_type(req)?` for forms). Leave `path_param<T>` unchanged.

##### 14. `pkg/vein/http/query_cache.blood`, `pkg/vein/http/query.blood`, and `pkg/vein/http/auth.blood` (Modify)
*   **Type / Scope:** RFC 10008 `QUERY` cache, validator, and `ProxyAuth` header checks.
*   **Proposed Changes:**
    *   `query_cache.blood`: Add shared `is_json_media_type(ct)` rejecting `"application/+json"` (replacing `:270`); replace `push_canonical_cursor` + redundant `end_cur.skip_value()` with one private parameterized cursor walker (`emit_canonical: bool`, `Option<std.crypto.SipKey>` using `std.SecureMap.with_key` when keyed or sorted `Vec<str>` when unkeyed); change `:76` to `empty_body` (`"JSON request body must not be empty"`) and `:178` to static `"duplicate JSON object key is not allowed"`; gate running the non-emitting walk in `get_or_compute` (for `route.sensitive` and `no_transform`) on Slice 0 confirming what `std.json.decode_bytes<T>` misses; remove `check_depth_at` only if Slice 0 confirms `std.json.Cursor` depth safety.
    *   `query.blood`: Call `codec.blood::checked_content_type(req)?` inside `validate_query_request`.
    *   `auth.blood`: Route `ProxyAuth` identity/secret header reads through `single_header_checked`, enforcing the complete `ProxyAuth` matrix from `Technical Plan -> §1` and adding `!config.scopes_header.trim().is_empty()` guard at `:585`.

##### 15. `pkg/vein/http/http_tests.blood`, `pkg/vein/http/security_tests.blood`, and `pkg/vein/core/core_tests.blood` (Modify)
*   **Type / Scope:** Unit tests, adversarial security suite, and VM fuzzers.
*   **Proposed Changes:** Update extractor and `codec.blood` static-message assertions to the unified `400`/`422` contract (`invalid_query_string` vs. `invalid_query_param`) and plain `FieldViolation.path` (`http_tests.blood:59` `"$.q"` -> `"q"`, `core_tests.blood` `"$.title"` -> `"title"`, etc.); add matrix tests for `decode_json`, `decode_json_bytes` (including whitespace-only bodies and `@std.Json(deny_unknown_fields: true)`), `decode_query`, `decode_form`, and cached vs. `no-transform` / `sensitive: true` / `*+json` `QUERY` duplicate-key parity; add `security_tests.blood` tests pinning `sanitize_field_path` (`\x1bé`, ANSI CSI/OSC, C0/C1/DEL, `U+2028`/`U+2029`, bidi overrides including `U+061C`, `> 64`-byte multi-byte UTF-8, `> 256`-byte key O(1) rejection, empty-after-strip `400` fallback, `ProblemPolicy.Redact` non-leakage), plus mixed-case and malformed `ProxyAuth` headers (including `proxy_secret == .None` and absent `subject_header`); and add a `@tag("fuzz")` test exercising `decode_json_bytes` + `sanitize_field_path` on arbitrary bytes.

##### 16. `examples/notes-api/app.blood`, `examples/notes-api/notes_tests.blood`, `examples/tasks-api/app.blood`, `examples/tasks-api/tasks_tests.blood`, `examples/auth-api/app.blood`, `examples/auth-api/auth_tests.blood`, `examples/realtime-chat/app.blood`, `examples/realtime-chat/realtime_tests.blood`, and `benchmarks/vein/main.blood` (Modify)
*   **Type / Scope:** All four example apps, their test suites, and the Vein benchmark binary.
*   **Proposed Changes:** Replace manual `std.json.decode_bytes` error catches with `vein.http.decode_json_bytes<T>` (`match try` inside `auth-api`'s `get_or_compute` closure; direct call in `realtime-chat`'s `ROUTE_SSE_QUERY`; `SearchInput` in `benchmarks/vein/main.blood:85`). Replace `"$.<field>"` `Violations` paths with plain `"<field>"` names across every app and benchmark, and update test assertions in all four `*_tests.blood` files to the unified `400`/`422` plain-path contract.

#### Slice 3 — Core HTTP Head Validation, Symmetric `OpDef.output_type: Option<str>` & Proxy Security Headers

##### 17. `pkg/vein/http/routes.blood` and `pkg/vein/http/adapter.blood` (Modify)
*   **Type / Scope:** Route compilation and pre-buffering request-head validation.
*   **Proposed Changes:**
    *   `routes.blood`: Add `pub default_max_body: u64 = 1_048_576u64` to `CompiledRoutes` (set in `CompiledRoutes.compile`); check `if r.ws.is_some() { 0u64 }` before matching `r.body_plan`; write normalized `eff_max` into both `mr.max_body` and `r.max_body`; reject `eff_max > default_max_body` with `RouteConflict.InvalidPattern` naming the route path and `VEIN_MAX_BODY_BYTES`; share one private `.Spool | .Pipe` validation helper between `compile` and `register_compiled_routes`, removing stale `"in v0.2.0"` phrasing at `:432` and `:576`.
    *   `adapter.blood`: Extract private `reply_early_head` (taking optional `(max_body_bytes, content_length)` for `413` span attrs, or split `init_early_head`) delegating to `finish_early_outcome` (`:335`) with **`AccessRecord.bytes_in = 0u64` on all pre-buffering rejects including `413`** (declared `head.content_length` on span `http.request.body.size`); keep `405` first; run `!head.chunked && head.content_length > limit` before `should_validate` and `.Discard`/`accepted_media_types.len() == 0` early returns (`0u64` when `meta.route_id >= OPTIONS_OFFSET`, resolving `(span_name, route_path, is_probe)` via `compiled.find_path_by_options_id(meta.route_id)`; synchronized `mr.max_body` on matched routes; `compiled.default_max_body` on unmatched non-`405` routes) using `vein.http.status_problem_response(413u16, "payload_too_large", "request body exceeds maximum allowed size", ...)`. Call `codec.blood::checked_content_type(req)?` before the empty-form short-circuit (`:218-220`) and on SSE `QUERY`/fallback `POST` (`:458-465`).

##### 18. `pkg/vein/core/op.blood` and `pkg/vein/core/openapi.blood` (Modify)
*   **Type / Scope:** `SchemaIR` core model and OpenAPI `3.2.0` exporter (`caps: []`, `deps: []`).
*   **Proposed Changes:** Change `OpDef.output_type` from `str` to `Option<str> = .None`; update both `Registry.add_probes()` entries (`op.blood:137-138, 156-157`) to `.Some("ProbeResponse")`; in `Registry.validate`, allow `.None` strictly when `(op.kind != .Stream && op.kind != .BidiStream)` and `op.http` is `.Some(hb)` with `hb.produced_media_types.len() == 0u64` and `(hb.success_status == 204u16 || is_redirect_status(hb.success_status))` (failing with `invalid_input("missing_output_type", ...)` otherwise); in `openapi.blood` (`:386` already omits `responses.<status>.content` on `204`/redirects), match `op.output_type` explicitly with `.Some(out_name)` / `.None => ()` at `:391` (`.Stream`) and `:400` (non-`.Stream`).

##### 19. `examples/auth-api/schema.blood`, `examples/notes-api/schema.blood`, `examples/realtime-chat/schema.blood`, `examples/tasks-api/schema.blood`, `cmd/vein-cli/scaffold.blood`, `cmd/vein-cli/cli_tests.blood`, `pkg/vein/core/core_tests.blood`, `pkg/vein/http/http_tests.blood`, `pkg/vein/http/security_tests.blood`, `pkg/vein/auth/auth_tests.blood`, `pkg/vein/test/test_tests.blood`, `examples/auth-api/auth_tests.blood`, `examples/notes-api/notes_tests.blood`, `examples/realtime-chat/realtime_tests.blood`, and `examples/tasks-api/tasks_tests.blood` (Modify)
*   **Type / Scope:** Schema definitions, scaffold output, and test suites affected by `OpDef.output_type: Option<str> = .None` and Slice 3 HTTP checks.
*   **Proposed Changes:** Remove `EmptyOutput` from `examples/auth-api/schema.blood` and set `output_type: .None` on `login_form` (`303`); update embedded `output_type: \"PingOutput\"` -> `.Some(\"PingOutput\")` at `cmd/vein-cli/scaffold.blood:23`; wrap all other `output_type` literals in `.Some("...")` across schemas and any direct `OpDef` literals in tests; add tests covering `output_type: .None` validation/rejection (`missing_output_type`), `POST /logout`/manual-WS/`OPTIONS` `0`-byte normalization, pre-buffering `413` (`bytes_in == 0`, span `http.request.body.size`), and duplicate/non-UTF-8 `Content-Type` (`400`) ahead of the empty-form bypass and on SSE `QUERY`.

##### 20. `examples/auth-api/registry.json`, `examples/auth-api/openapi.json`, `examples/notes-api/registry.json`, `examples/notes-api/openapi.json`, `examples/realtime-chat/registry.json`, `examples/realtime-chat/openapi.json`, `examples/tasks-api/registry.json`, and `examples/tasks-api/openapi.json` (Modify — Generated)
*   **Type / Scope:** Generated example schema artifacts (never hand-edited).
*   **Proposed Changes:** Regenerate via `./scripts/regen.sh` after editing `schema.blood` and `op.blood`/`openapi.blood` so `EmptyOutput` (`openapi.json:956`) is removed from `auth-api` `components.schemas` (`303` at `:316-331` already omits `content`) and `output_type` reflects `Option<str>` serialization across all four apps.

##### 21. `templates/production-proxy/Caddyfile`, `templates/production-proxy/envoy.yaml`, `templates/production-proxy/nginx.conf`, `templates/production-proxy/README.md`, and `cmd/vein-cli/scaffold.blood` (Modify)
*   **Type / Scope:** Layer 0 reverse-proxy blueprints and byte-synced scaffold `Caddyfile`.
*   **Proposed Changes:**
    *   `Caddyfile`: Add `request_body { max_size 1MiB }` (verifying Caddy binary unit parsing), `header ?X-Frame-Options "DENY"`, `header ?Referrer-Policy "strict-origin-when-cross-origin"`, and commented `# header ?Content-Security-Policy "default-src 'self'"`.
    *   `nginx.conf`: Add `client_max_body_size 1m;`, `map` guards + `add_header ... always;` **and** all four `proxy_set_header ... "";` clearing directives (`X-Auth-Subject`, `X-Auth-Scopes`, `X-Auth-Tenant`, `X-Vein-Proxy-Secret`) repeated inside `/events`, `/ws`, and `/`; document keeping `add_header X-Accel-Buffering no;` on `/events` only if downstream chained nginx proxies are supported.
    *   `envoy.yaml`: Add `response_headers_to_add` with `append_action: ADD_IF_ABSENT` (plus commented CSP starter), active `request_headers_to_remove: ["x-auth-subject", "x-auth-scopes", "x-auth-tenant", "x-vein-proxy-secret"]` with an ordering comment relative to `ext_authz`/`jwt_authn`/`request_headers_to_add`, and a comment explaining why `envoy.filters.http.buffer` is omitted.
    *   `README.md`: Document Layer 0 chunked `413` logging and `1 MiB` caps.
    *   `cmd/vein-cli/scaffold.blood`: Update the embedded `Caddyfile` string byte-for-byte with `templates/production-proxy/Caddyfile`.

#### Slice 4 — Pre-Alpha Pruning, Docs/Site Sync & `v0.3.0` Release Prep

##### 22. `pkg/vein/core/context.blood`, `pkg/vein/trace/spans.blood`, and `pkg/vein/core/core_tests.blood` (Modify)
*   **Type / Scope:** Removal of unwired `Context.deadline_ns`.
*   **Proposed Changes:** Delete `deadline_ns` from `vein.core.Context`, `Context.with_principal`, `child_context_for_span` (`spans.blood`), and `core_tests.blood` assertions.

##### 23. `cmd/vein-cli/package.blood`, `cmd/vein-cli/main.blood`, `cmd/vein-cli/scaffold.blood`, `cmd/vein-cli/guide.blood`, and `cmd/vein-cli/cli_tests.blood` (Modify)
*   **Type / Scope:** `.Process`-free `vein-cli`, `--preset` `choices`, CLI guide, and `v0.3.0` release bump.
*   **Proposed Changes:** Remove `is_git_url` and the `git clone` branch from `scaffold.blood` (updating stale `<git-url>` strings at `:63, 71, 104, 107` and aligning `"" => false` at `:102` with `choices`); remove `.Process` from `package.blood` (`caps`, `test_caps`), `main.blood` (`run_cli`, `main`), and `scaffold.blood` (`cmd_new_parsed`); add `choices` param to `opt_attrs` (`main.blood:28-38`), set `choices: ["minimal", "production-proxy"]` and updated help text on `--preset` in `main.blood` (keeping an explicit `match preset` fallback pending Slice 0); remove `std.sys.Process.Test` from all 7 `provide`-wrapped tests in `cli_tests.blood`, delete **only** lines `:330-332` (`git clone --depth 1` check) inside composite test `:314`, rename `:314`, and add a negative exit-`2` check for `--preset https://example.com/vein-template.git`; update `guide.blood` for `decode_json_bytes<T>`, `0.0.25` traps, and `output_type: Option<str>`; bump `VEIN_VERSION = "0.3.0"` in `main.blood`, `toolchain: "0.0.25"` in `scaffold.blood`, and matching assertions in `cli_tests.blood` together in the same PR.

##### 24. `docs/designs/vein-v030-blood-024-decoding.md` (Delete), `docs/designs/vein-v030-web-files.md` (Delete), and `docs/designs/README.md` (Modify)
*   **Type / Scope:** Design doc consolidation.
*   **Proposed Changes:** Delete the two superseded split `v0.3.0` drafts, remove their rows from `docs/designs/README.md`, and mark `vein-v030-roadmap.md` as `Status: Implemented` with linked issue numbers once all Slice 0–4 PRs merge to `main` (leaving prior `v0.1.1`/`v0.2.0` rows intact).

##### 25. `docs/DECISIONS.md`, `docs/PHILOSOPHY.md`, `docs/benchmarks.md`, `AGENTS.md`, `PLAN.md`, `README.md`, `ROADMAP.md`, `SECURITY.md`, `CHANGELOG.md`, `skills/vein/SKILL.md`, and `.agents/agents/vein-reviewer.md` (Modify)
*   **Type / Scope:** Governance docs, ADRs, agent cheat sheet, and release notes.
*   **Proposed Changes:** Append `ADR-025` to `docs/DECISIONS.md`; update Blood `0.0.23` -> `0.0.25` across all listed files (updating Blood `0.0.25` commit hash in `AGENTS.md:3`, `docs/PHILOSOPHY.md:16`, and `ROADMAP.md:11`, and updating store vintage in `ROADMAP.md:11` only); document `decode_json_bytes<T>`, unified `400`/`422` decoding, `codec.blood` zero-echo, `QueryCache` duplicate-key parity, `status_problem_response(413)`, `OpDef.output_type: Option<str>`, `deadline_ns`, `dropped_spans_total`, and `<git-url>`/`.Process` removals, and deferred tracks in `CHANGELOG.md` (`## [0.3.0]`) and `ROADMAP.md`; keep `skills/vein/SKILL.md` `<= 250` lines.

##### 26. `site/benchmarks_view.blood`, `site/home_view.blood`, `site/layout.blood`, `site/pages.blood`, `site/site_tests.blood`, `site/content/agent-setup.md`, `site/content/architecture.md`, `site/content/auth.md`, `site/content/benchmarks.md`, `site/content/cli-testing.md`, `site/content/core.md`, `site/content/guides.md`, `site/content/http-lanes.md`, `site/content/http-query.md`, `site/content/index.md`, `site/content/observability.md`, `site/content/openapi.md`, `site/content/packages.md`, `site/content/quickstart.md`, `site/content/realtime.md`, `site/content/security.md`, `site/content/upgrading.md`, and `site/content/web.md` (Modify)
*   **Type / Scope:** Pure-Blood documentation site (`vein-docs`) and site tests.
*   **Proposed Changes:** Update displayed Blood toolchain versions (`0.0.23` -> `0.0.25`) and Vein version (`0.3.0`), updating `site/site_tests.blood` (`:384` `llms_full.contains("Vein v0.2.0")` and `:395` test title/checks) and checking `agent-setup.md`, `architecture.md`, `realtime.md`, and `cli-testing.md` for stale `v0.2.0`/`0.0.23` text; update `output_type` snippets to `.Some("...")` / `.None`; replace `"$.field"` snippets with plain `"field"` names; update the `web.md` extractor status-code table (`400` vs. `422` + `FieldViolation`, `invalid_query_string` vs. `invalid_query_param`, 1-error fail-fast, innermost-field caveat, and any Slice 0 non-`QueryCache` duplicate-key limit); and add a consolidated `v0.2.0 -> v0.3.0` Before/After migration table in `site/content/upgrading.md`.

### Verification Plan

*   **Fast Inner Loop (per touched package):** `./scripts/check.sh fast pkg/vein/core`, `./scripts/check.sh fast pkg/vein/config`, `./scripts/check.sh fast pkg/vein/log`, `./scripts/check.sh fast pkg/vein/trace`, `./scripts/check.sh fast pkg/vein/http`, `./scripts/check.sh fast pkg/vein/auth`, `./scripts/check.sh fast pkg/vein/test`, and `./scripts/check.sh fast cmd/vein-cli`.
*   **Artifact Regeneration:** Run `./scripts/regen.sh` after Slice 3 and inspect `git diff` to confirm `examples/auth-api/openapi.json` removes `EmptyOutput` from `components.schemas` and continues to omit `responses.303.content` (drift verification runs inside `./scripts/check.sh`).
*   **Full Finish Gate (CI-enforced on `linux-x86_64`, `linux-arm64`, and `macos-arm64` with default Blood `0.0.25`):** `./scripts/check.sh` must exit `0`, passing `fmt-check.sh`, `blood --json check`, `blood lint` (`0` findings), `blood lint --dead` (`0` dead definitions), full `blood test`, builds of `vein-cli`, all 4 examples, and `site/` (`--export-static` and static-site grep checks; `benchmarks/vein` is covered by workspace check/lint/test), `vein doctor --strict --json`, OpenAPI/registry `diff -u` + `vein-cli openapi --check --json` on all 4 examples, byte-identical `Caddyfile` diff, `demo-minimal`/`demo-proxy-orig` parity diff, `demo/package.blood` grant check, and the offline `vein new demo` smoke test.
*   **Manual Dead-Export Audit:** Inspect `blood lint --dead`'s `"only tests use it"` output before each PR merge and delete any unjustified test-only wrapper.
*   **Security, Sanitizers & Fuzz Gate (CI-enforced):** `./scripts/security-check.sh pr` (`--asan`, `--ubsan`, `--fuzz 200 --tag fuzz` on `linux-x86_64`; `FUZZ_PKGS` already includes `pkg/vein/http` for Slice 2's fuzzer) on each slice PR, and `./scripts/security-check.sh deep` (`--asan`, `--ubsan`, `--tsan`, `--release` with `--skip-tag fuzz`, plus `--fuzz 15s --tag fuzz` when `VEIN_SKIP_FUZZ="0"` — default — on `push` to `main`, `workflow_dispatch`, and release tags, with `skip_fuzz: "1"` on `linux-arm64`/`macos-arm64` in `ci.yml`).
*   **Fresh-Context Review:** Run read-only `vein-reviewer` on `git diff main...HEAD` for each slice PR (`Closes #<n>`) before requesting `@lednhatkhanh` review and merge.

--------------------------------------------------------------------------------

*Drafted with EGM*
