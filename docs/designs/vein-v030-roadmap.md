# Vein v0.3.0 — Blood 0.0.26 Upgrade, Unified Request Decoding, Core HTTP/OpenAPI Fixes & Governance

*   **Author:** Khanh Le
*   **Status:** Implemented
*   **Date:** 2026-12-29
*   **Linked Milestone / Issues:** `v0.3.0 — Blood 0.0.26 Upgrade, Unified Request Decoding, Core HTTP/OpenAPI Fixes & Governance` (`#53`, `#54`, `#55`, `#56`, `#57`, `#58`; supersedes `vein-v030-blood-024-decoding.md` and `vein-v030-web-files.md`)

--------------------------------------------------------------------------------

## Overview

Vein `v0.2.0` is pinned to Blood `0.0.23` (`#d1b78d0b`) and ships Layer 2 of the four-layer boundary across 7 library packages (`vein.core`, `vein.config`, `vein.log`, `vein.trace`, `vein.http`, `vein.auth`, `vein.test`) plus `vein-cli`. This design consolidates Vein's `v0.3.0` release around five release objectives:

1.  **Move directly from Blood `0.0.23` to Blood `0.0.26` (`#26b18274`, store vintage `#33f2e756`):** Adopt Blood `0.0.24`–`0.0.26` runtime and language changes without intermediate shims ([`ADR-001`](../DECISIONS.md#adr-001-track-latest-blood--zero-backward-compatibility)), including unified `std.log.SpanContext`, the `pkg/otel` vs. `pkg/otel/http` (`otel.http`) split, the `otel.SpanStatus` enum, private `otel.http.Exporter.config`, `#7118` pattern-binding safety (`{ CONST: CONST }`), and expanded unaudited crypto/TLS/QUIC guards in `vein doctor --strict`.
2.  **Adopt Blood `0.0.26` primitives through bounded helper replacement:** Replace up to 11 manual helper/loop sites mapped to 9 Blood `0.0.26` stdlib primitives (10 unconditional, plus `std.json.encode_pretty` pending Slice 0 parity), run automated `blood rewrite --pass` and `blood lint --fix` transforms, and apply discretionary `0.0.26` style idioms only on files already edited in feature slices.
3.  **Codify the binary Wait-for-Upstream rule in [`docs/PHILOSOPHY.md`](../PHILOSOPHY.md):** Defer *new* missing Layer 1 subsystems and *new* `(early)` Blood packages until upstream Blood ships and stabilizes them (`BodyPlan.Spool`, RFC 7578 multipart, `pkg/mcp` HTTP transport, `@derive(std.JsonSchema)` `$ref` graphs, `std.Eq` on `std.json.Value`, `pkg/metrics`, `pkg/ratelimit`, `pkg/redis`, `otel.http.LogSink`, `otel.grpc`, in-process TLS/H2/H3), with narrow ADR-enumerated exceptions for upstream splits of shipped capabilities (`otel.http` under `ADR-025`), quarantined opt-in leaf packages (`pkg/jwt` in `vein.auth` under [`ADR-023`](../DECISIONS.md#adr-023-pluggable-core-auth-seams--quarantined-pre-audit-veinauth)), or non-library targets (`site/` under [`ADR-022`](../DECISIONS.md#adr-022-static-first-github-pages-documentation-site-site-with-pkgmermaid--unified-client-search)). Fix active security defects, leaks, and RFC-compliant HTTP status codes (`400`/`401`/`403`/`405`/`406`/`413`/`415`/`422`/`204`/`3xx`) immediately on shipped surfaces via thin, retirement-tagged `// STOP-GAP(blood): ...` guards.
4.  **Maintain third-party framework neutrality:** Vein ships no htmx or frontend library bindings, vendored scripts, or reference apps inside this repository ([`ADR-024`](../DECISIONS.md#adr-024-v020-four-layer-boundary-value-adding-wrapper-rule--opt-in-otlp)).
5.  **Prune unwired pre-alpha code and tighten capabilities:** Reduce `vein.trace` from 8 capabilities to 3 (`[.Clock, .Random, .Env]`) by moving pure `sanitize_str` into `vein.core` and HTTP-coupled tracing into `vein.http`; remove `Context.deadline_ns`, `dropped_spans_total`, and `<git-url>` cloning so `cmd/vein-cli` drops `.Process`.

**Impact & Footprint:** Default checkouts build and test on Blood `0.0.26` without `BLOOD_TOOLCHAIN` overrides, with a 3-cap transport-agnostic `vein.trace`, no trace-context conversion shims, and parent sampling distinguishing remote vs. local parents via `std.log.SpanContext.is_remote`. Request handling enforces one `400`/`422` decoding error contract without echoing raw keys, headers, or field values; combines multi-`Accept` headers for RFC 9110 `406` on `QUERY` and SSE routes; and rejects oversized bodies with `413` before buffering against `ServeConfig.max_body_bytes`. OpenAPI `3.2.0` schemas make `OpDef.output_type` optional (`Option<str> = .None`) for bodyless `204`/redirect routes, `vein doctor --strict` bans Blood `0.0.26`'s unaudited crypto/TLS/QUIC packages and native `pkg/http` TLS hooks, and `vein-cli` drops `.Process`. Valid-path JSON decoding adds no extra passes beyond `std.json.decode_bytes<T>`, while HTTP error-path decoding rejects field keys over `256` bytes in O(1) and caps sanitized field paths at `<= 64` bytes.

**Slice Overview (6 sequential slices):**

*   **`Slice 0`:** Blood `0.0.26` empirical spike recorded in [`docs/spike-notes.md`](../spike-notes.md).
*   **`Slice 1a`:** Blood `0.0.26` upgrade, `otel`/`otel.http` split, `sanitize_str` moved to `vein.core`, unified `std.log.SpanContext`, `dropped_spans_total` deletion, touched-file observability fields, and `vein doctor --strict` crypto/TLS/QUIC guards.
*   **`Slice 1b`:** Bounded Blood `0.0.26` mechanical cleanup (automated `blood rewrite --pass`, `blood lint --fix`, and up to 11 manual helper/loop replacements across 9 stdlib primitives).
*   **`Slice 2`:** Temporary `headers.blood` (`STOP-GAP(blood)`) and all fail-closed header consumers (`traceparent`/`tracestate`/`baggage`, CORS `origin`, WS, `JwtAuth`, `ProxyAuth`, `codec.blood` `checked_content_type`/`checked_accept` across extractors, `QUERY`, and `adapter.blood`), unified `400`/`422`/`406` decoding, bare-`ESC` + bidi fix in `vein.core.sanitize_str`, and cached `QueryCache` parity.
*   **`Slice 3`:** Core HTTP head validation (`413`, centralized `reply_early_head` guard, `HarnessConfig.max_body_bytes` + `http.TestServer` parity), symmetric `OpDef.output_type: Option<str> = .None`, and Layer 0 proxy active stripping (Envoy `header_mutation`) plus Caddy/nginx `1 MiB` caps.
*   **`Slice 4`:** Pre-alpha pruning (`Context.deadline_ns`, `<git-url>`/`.Process`), version-independent [`docs/PHILOSOPHY.md`](../PHILOSOPHY.md), `ADR-025` with status cross-links in [`docs/DECISIONS.md`](../DECISIONS.md), docs/site updates, and `v0.3.0` release prep.

### Domain & Runtime Terms

| Term | Status | Definition |
| --- | --- | --- |
| Four-Layer Boundary ([`ADR-024`](../DECISIONS.md#adr-024-v020-four-layer-boundary-value-adding-wrapper-rule--opt-in-otlp)) | existing | Layer 0 external edge proxy (TLS, WAF, active auth-header stripping, body caps), Layer 1 Blood `std`/`pkg/*`, Layer 2 Vein (`pkg/vein/*` + `vein-cli`), Layer 3 user application. |
| `STOP-GAP(blood)` tag | proposed | Code comment (`// STOP-GAP(blood): delete when <upstream primitive> lands`) marking thin Layer 2 guards (private unless another `vein.*` package must call them) audited during every Blood bump's Slice 0. |
| `SchemaIR` / `Registry` / `OpDef` | existing | Pure `vein.core` (`caps: []`, `deps: []`) schema model serialized to `registry.json` and read offline by `vein-cli`; `OpDef` defines one operation's input/output schema names, security, and HTTP binding. |
| `caps` / `grants` / `.Process` | existing | Blood manifest capability ceilings (`caps` on a package, transitive `grants` in `workspace.blood`); `.Process` allows spawning subprocesses. Blood `0.0.26` requires a workspace dependent's `caps` to cover every workspace dependency's declared `caps`, and forbids listing a `Grant` for a direct dependency. |
| `store vintage` | existing (Blood) | Blood's package-store compatibility hash (`#33f2e756` on Blood `0.0.26`) recorded alongside the toolchain commit hash (`#26b18274`) in [`ROADMAP.md`](../../ROADMAP.md). |
| `pkg/otel` vs. `pkg/otel/http` (`otel.http`) | changed (Blood `0.0.26`) | Blood `0.0.26` splits transport-free OTel tracing (`pkg/otel`, `caps: [.Clock, .Env, .Random]`) from HTTP OTLP export and header injection (`pkg/otel/http`, `caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio]`). |
| `otel.http.Config.Endpoint` | changed (Blood `0.0.26`) | Enum `Base(str)` \| `Exact(str)` replacing the old `str` endpoint field on OTLP HTTP configuration (default `.Base("http://127.0.0.1:4318")`). |
| `otel.SpanStatus` | changed (Blood `0.0.26`) | Enum `Unset` \| `Ok` \| `Error(str)` replacing the removed struct `{ code: StatusCode, description: str }`. |
| `#7118` / `#8925` / `TOML #6562` / `.Note` | changed (Blood `0.0.24`–`0.0.26`) | Blood compiler/stdlib changes: `#7118` makes `{ CONST }` in struct/variant patterns bind a local (write `{ CONST: CONST }` to match); `#8925` rejects undeclared direct package references; `TOML #6562` makes layered TOML arrays replace rather than append; `.Note` marks non-automated `blood rewrite` advisories. |
| `std.log.SpanContext` / `otel.TraceContext` / `parent_is_remote` | changed (Blood `0.0.24`–`0.0.26`) | Unified W3C trace context (`trace_id`, `span_id`, `flags`, `is_remote: bool`), `otel.TraceContext` wrapper passed as `Option<otel.TraceContext>`, and `otel.SpanData.parent_is_remote` distinguishing remote vs. in-process parents. |
| `otel.Baggage.Parser` | existing (Blood `0.0.26`) | Streaming W3C baggage parser (`new`, `feed([u8])`, `finish() -> Baggage`) accepting raw header byte slices without comma-joining into an intermediate `str`. |
| `BodyPlan` / `BodyPlan.effective_max_body` | existing (Blood `0.0.26`) | Per-route `pkg/http` body strategy (`.Discard`, `.Buffer`, `.Worker`, `.Spool`, `.Pipe`); `effective_max_body(plan, fallback)` will be checked in Slice 0 before replacing manual matching in `routes.blood`. |
| `vein.core.sanitize_str` | proposed (moved) | Pure (`caps: []`) CRI control/ANSI/bidi string sanitizer moved from `vein.log` into `vein.core` so `vein.trace` drops its `vein.log` dependency and shrinks to `[.Clock, .Random, .Env]`. |
| `vein.http.ClientPropagator` & `vein.http.inject_trace_headers` | proposed (moved) | HTTP-coupled tracing helpers moved from `vein.trace` (`inject_http` renamed to avoid `vein.http.inject_http` lexicon stutter) into `vein.http`. |
| `headers.blood` (`STOP-GAP(blood)`) | proposed | Internal `pkg/vein/http/headers.blood` module scanning raw header bytes for duplicate and non-UTF-8 `obs-text` (`0x80..=0xFF`) handling, plus streaming raw-byte `baggage` parsing. |
| `CompiledRoutes` / `check_request_head` | existing | Startup-compiled route table (normalizing per-route `max_body` and `body_plan`) and pre-buffering request-head gate in `pkg/vein/http/adapter.blood`. |
| `status_problem_response` / `ProblemPolicy` | existing | `vein.http` helper emitting RFC 9457 `application/problem+json` responses without adding `vein.core.Error` variants; `ProblemPolicy` (`Redact` in `Production`) governs internal `500` details only, so `4xx` and `FieldViolation` text must remain static. |
| `decode_json_bytes<T>` | proposed | Bytes-level JSON decoder (`[u8] -> T fails { vein.core.Error }`) performing whitespace-empty detection and single-pass `std.json.decode_bytes<T>` without `Content-Type` validation. |
| `FieldViolation` / `Violations` | existing | RFC 9457 error detail `{ path, code, message }` (omitted on wire when empty) and `422 Unprocessable` accumulator. |
| `std.json.Bad` | existing (Blood) | Blood JSON decode error `{ at, field, expected, found }`, where `found` is a `std.json.Token` (including `.Open` for `{` and `.OpenList` for `[`) and `Bad.path()` returns only the innermost field name. |
| `QueryCache` | existing | Pod-local, SipHash-keyed RFC 10008 `QUERY` cache enforcing duplicate-key and canonical JSON checks on cached payloads per [`ADR-008`](../DECISIONS.md#adr-008-rfc-10008-http-query-security--caching-defaults). |
| `ProxyAuth` | existing | `vein.http` `Authenticator` trusting Layer 0 identity headers with optional `X-Vein-Proxy-Secret`. |
| `compat_post_fallback` | existing | Opt-in `HttpBinding` flag exposing an RFC 10008 `QUERY` operation on `POST` for proxies that cannot forward `QUERY`. |
| `ServiceRuntime` / `Harness` | existing | Production HTTP runtime (`pkg/vein/http/runtime.blood`) and deterministic test harness (`pkg/vein/test/harness.blood`). |
| `Stage 5a` / `AsyncDrain` | existing | Graceful shutdown stage flushing OTLP spans while `vein.log`'s asynchronous log drain (`AsyncDrain`) is still open ([`ADR-016`](../DECISIONS.md#adr-016-lean-phase-2--veinconfig-over-pkgconfig-cloud-agnostic-telemetry--deferred-rate-limiting)). |
| `CRI` | existing | Container Runtime Interface single-line JSONL log specification (`<= 14 KiB` in `vein.log`). |
| `(early)` | existing (Blood) | Upstream Blood stability marker for packages whose APIs or transports are incomplete and subject to change. |

## The Problem

Vein `v0.2.0` has seven defects and governance gaps:

1.  **Broken default checkout on Blood `0.0.26`, over-wide `vein.trace` capabilities, and outdated trace adapters:** Hosts running Blood `0.0.26` cannot check or test the workspace without `BLOOD_TOOLCHAIN=0.0.23`. Vein keeps obsolete trace-conversion shims (`to_log_span_context`, `to_log_span_id`, `from_log_span_context`, `otel.SpanContext.invalid()`), mutates now-private `otel.http.Exporter.config` inside `flush_traces_bounded`, reads removed `otel.SpanStatus.code`, has unaudited `#7118` pattern shorthands, and bundles HTTP-coupled tracing plus a `vein.log` dependency (used only for pure `sanitize_str`) inside `pkg/vein/trace/`. That forces `vein.trace` to carry all 8 capabilities instead of core `pkg/otel`'s 3 (`[.Clock, .Random, .Env]`).
2.  **Unaudited Blood `0.0.26` crypto/TLS/QUIC bypasses in `vein doctor --strict`:** `cmd/vein-cli/doctor.blood` checks an exact-match manifest array that allows Blood `0.0.26`'s unaudited/(early) packages (`pkg/crypto`, `pkg/crypto.openssl`, `pkg/tls.openssl`, `pkg/quic`, `pkg/http.h3`) and skips `test_deps:`. In addition, native TLS entrypoints live inside already-permitted `pkg/http` and bypass manifest-only scanning; `std.crypto.Secret` now exposes unaudited Ed25519 methods (`Secret.ed25519_*`) inside the safe allowlist; capitalized `std.hash.Blake3` bypasses lowercase `blake3` checks; and line-level `std.crypto.` allowlisting lets a banned call share a line with `std.crypto.SipKey`.
3.  **Manual helpers replaced by Blood `0.0.26` stdlib primitives:** Across `pkg/vein/*`, Vein carries up to 11 manual helper/loop sites now covered by 9 Blood `0.0.26` stdlib primitives (big-endian byte pushes, hex formatting, ASCII lowercasing, hex-nibble parsing, byte-buffer compaction, checked `u64` multiplication, and two-step JSON pretty-printing).
4.  **Header-parsing gaps and inconsistent `400`/`422`/`406` decoding errors with raw reflection:** Vein reads single `traceparent`, `baggage`, `origin`, `Accept`, `Connection`, `Sec-WebSocket-Protocol`, and `Content-Type` values via `req.header`, which fails to detect duplicate and non-UTF-8 `obs-text` headers or multi-line WS headers. `decode_json<T>` drops all `std.json.Bad` fields (`422` without `errors`), `decode_query<Q>` and `decode_form<Q>` split `422` vs. `400` and echo unsanitized field names, `codec.blood` echoes raw `Content-Type` and `Accept` headers, and `QueryCache.canonicalize_json` emits `invalid_json` on empty bodies while echoing raw duplicate attacker keys and skipping `*+json` media types. Examples and benchmarks also mix `"$.field"` with plain `"field"` paths.
5.  **Bare-`ESC` UTF-8 wipe, escape smuggling, and missing bidi stripping in `sanitize_str`:** When `sanitize_str` encounters a bare `ESC` (`0x1b`) followed by a multi-byte UTF-8 character (`\x1bé`), it skips the next byte and leaves an orphaned continuation byte that wipes the entire sanitized string to `""`; naive `< 0x80` skipping also lets `\x1b\x1b[31m` smuggle CSI/OSC sequences. Unicode bidirectional formatting code points also pass through unstripped.
6.  **Core HTTP head validation, bodyless OpenAPI, and Layer 0 proxy gaps:** `check_request_head` repeats ~35 lines of early-response wiring, skips pre-buffering `413` checks on `.Discard`/WS/`OPTIONS`/unmatched routes and bodyless `POST /logout`, omits `HarnessConfig.max_body_bytes` / `http.TestServer` parity for `> 1 MiB` routes, and lacks checked `Content-Type` validation before the empty-form short-circuit (the existing `adapter.blood` skip of `validate_content_type` on non-chunked zero-length form requests with no `Content-Type`) and on SSE `QUERY`/fallback `POST`. `OpDef.output_type: str` forces placeholder `EmptyOutput` structs into `components.schemas` on bodyless `204`/redirect routes (`examples/auth-api` `login_form`). In `templates/production-proxy/`, `nginx.conf` and `envoy.yaml` do not actively strip `X-Auth-*`/`X-Vein-Proxy-Secret` ahead of edge auth, and `Caddyfile`/`nginx.conf` lack streaming-safe `1 MiB` body caps.
7.  **Unwired pre-alpha APIs, over-broad CLI caps, missing telemetry fields, and stale governance docs:** `Context.deadline_ns` and `dropped_spans_total` are unwired; `vein new --preset <git-url>` forces `.Process` onto `cmd/vein-cli/package.blood`; `adapter.blood` omits `vein.error.code` on `4xx` root spans while `runtime.blood` (`otlp_flush_failed`/`otlp_export_failed`) and `password.blood` (`argon2_phc_rejected`) omit key correlation/error fields; and [`docs/PHILOSOPHY.md`](../PHILOSOPHY.md) embeds stale `v0.1.0`/`v0.2+`/`blood 0.0.23` phrasing without an explicit Wait-for-Upstream rule or `ADR-024` alignment.

## Goals

*   **`Slice 1a` — Blood `0.0.26` baseline, 3-cap `vein.trace`, telemetry fields & `vein doctor --strict`:** Upgrade manifests, `grants`, `scaffold.blood` `deps`/`grants`, `scripts/check.sh`, and CI checksums directly to Blood `0.0.26` (staging `scaffold.blood` toolchain/version and `docs/`/`site/` updates in Slice 4); shrink `vein.trace` to `[.Clock, .Random, .Env]` via `vein.core.sanitize_str` and the `otel`/`otel.http` split; delete `dropped_spans_total`; add missing OTLP/span/auth telemetry fields; and close all `vein doctor --strict` crypto/TLS/QUIC bypasses.
*   **`Slice 1b` — Bounded Blood `0.0.26` mechanical cleanup:** Run automated `blood rewrite --pass` and `blood lint --fix` transforms and replace up to 11 manual helper/loop sites (10 unconditional, plus `std.json.encode_pretty` pending Slice 0 parity) immediately after `Slice 1a`.
*   **`Slice 2` — Fail-closed headers & unified `400`/`422`/`406` decoding:** Introduce internal `headers.blood` (`STOP-GAP(blood)`), wire all fail-closed header checks (`traceparent`/`tracestate`/`baggage`, CORS `origin`, WS, `JwtAuth`, `ProxyAuth`, and `checked_content_type`/`checked_accept` across extractors, `QUERY`, and `adapter.blood`), unify JSON/query/form/cached-`QUERY` decoding without raw echo, and fix bare-`ESC` and bidi handling in `vein.core.sanitize_str`.
*   **`Slice 3` — Core HTTP `413`/head parity, optional `OpDef.output_type` & Layer 0 proxies:** Unify route body limits and pre-buffering `413` responses (with `HarnessConfig.max_body_bytes` + `http.TestServer` parity and centralized `reply_early_head` keep-alive protection), make `OpDef.output_type` an `Option<str> = .None` on bodyless `204`/redirect routes (deleting `EmptyOutput`), and enable active auth-header stripping across Caddy/Envoy/nginx plus `1 MiB` caps in Caddy and nginx.
*   **`Slice 4` — Pre-alpha pruning & version-independent governance:** Delete `Context.deadline_ns` and `<git-url>` cloning (dropping `.Process` from `vein-cli`), refactor [`docs/PHILOSOPHY.md`](../PHILOSOPHY.md) with the segmented binary Wait-for-Upstream rule, add a `STOP-GAP(blood)` audit step to [`ROADMAP.md`](../../ROADMAP.md), record `ADR-025` with status cross-links, and cut `v0.3.0`.

## Non-Goals

*   **Adding an 8th `pkg/vein/*` library package (`vein.trace.http`) in `v0.3.0`** (see [Alternative B](#alternative-b-creating-a-new-opt-in-veintracehttp-leaf-package)).
*   **Adopting `log.SpanTracker` in `vein.log.Sink` / `AsyncSink`** (see [Alternative C](#alternative-c-adopting-blood-0026s-logspantracker-in-veinlogsink--asyncsink)).
*   **Blanket manual style sweeps across untouched files or unconditional `as_str` renames** (see [Alternative D](#alternative-d-retiring-as_str---str-unconditionally--running-blanket-manual-style-sweeps-across-untouched-files)).
*   **Deferred runtime and proxy additions:** Uncached `QueryCache` duplicate-key walker, `sink.blood` `include_extras` truncation retry, `vein.trace.parent_rejected` `Warn` logs, and `nginx.conf` multi-location browser-header `map` directives (see [Alternative E](#alternative-e-keeping-uncached-querycache-walker-sink-retry-traceparent-warn-logs--nginx-header-maps)).
*   **`examples/files-web/`, vendored `htmx.min.js`, `htmx.blood`, and `BrowserAuthRedirect`** from the superseded `vein-v030-web-files.md` draft (see [Alternative G](#alternative-g-shipping-examplesfiles-web-with-vendored-htmxminjs-htmxblood--browserauthredirect)).
*   **`download_response`, `sanitize_filename`, buffered/multipart file uploads, per-route `reactor_max_body` (`64 MiB`), `vein.test.{Client,App}.put_bytes` (raw binary PUT test helper), a 14th `vein.core.Error.PayloadTooLarge` variant, and `MediaKind.{Text,Binary}` OpenAPI schemas** (see [Alternative H](#alternative-h-shipping-uploadsdownloads-64-mib-reactor_max_body-put_bytes--a-14th-error-variant-before-bodyplanspool)).
*   **MCP server (`vein-cli` stdio MCP and `pkg/vein/mcp`), `@derive(std.JsonSchema)` / `http.ApiContract` (Blood's experimental contract trait), `pkg/metrics`, `pkg/ratelimit`, `pkg/redis`, `otel.http.LogSink`, `otel.grpc`, `vein.grpc`, `vein.gql`, and `std.meta @derive`** (see [Alternative J](#alternative-j-shipping-an-mcp-server-or-adopting-derivestdjsonschema--httpapicontract-in-v030)).
*   **Additional `vein.core.Violations` helpers, runtime JSON Schema `2020-12` validation, and dotted ancestor JSONPaths** (see [Alternative K](#alternative-k-keeping-contextdeadline_ns-vein-new---preset-git-url--process-or-additional-violations-helpers)).

## Open Questions

Four empirical Blood `0.0.26` checks remain for **Slice 0** (recorded in [`docs/spike-notes.md`](../spike-notes.md)) before editing library source files:

*   **Question 1 (`otel.http` grants, `Config.from_env` safety checks & error variants):**
    *   What *new* transitive `grants` does `otel.http` require in `workspace.blood` (excluding direct dep `otel.http` and existing `schedule`/`tls`/`tls.io`) vs. standalone `cmd/vein-cli/scaffold.blood`?
    *   Does `otel.http.Config.from_env(.Traces)` enforce all 5 safety checks (`OTEL_EXPORTER_OTLP_PROTOCOL=grpc`, `grpc://`/`grpcs://`, URL userinfo, empty endpoints, and `timeout <= 0`)?
    *   What exact variants and fields do `otel.Error` and `otel.http.Error` expose for `run_otlp_export_loop` logging?
*   **Question 2 (Blood `0.0.26` rewrite chaining, `#7118`, `blood lint`, `encode_pretty`, `BodyPlan`, `std.Redacted`, `Vec.sort_by` & `term_hazard_at`):**
    *   Does `blood rewrite --to 0.0.26 --from 0.0.23` apply both migrations in one step or require two steps (`0.0.24` then `0.0.26`), and which workspace sites hit `#7118`, ownership tightening, `std.tasks.Tasks` (structured concurrency rules in `server.blood`/`runtime.blood`), or `blood lint` (`{"lexicon": true}` on the 6 `Copy`-enum `as_str() -> str` methods)?
    *   Does `std.json.encode_pretty<Registry>` match `format_pretty(encode<Registry>)` indentation verbatim, what does `http.BodyPlan.effective_max_body(.Discard, .Some(1024))` return (`.Some(0)` vs. `.None`), does `std.json.encode(std.Redacted.new("secret"))` emit `"[REDACTED]"` or raw text, is `Vec.sort_by` O(N log N) worst-case, and does `std.text.term_hazard_at` expose a discriminated hazard class without a second UTF-8 pass?
*   **Question 3 (`std.json.Bad`, `Cursor` depth, HTTP `413` titles, early-reply keep-alive, chunked `.Discard`, `204`, legacy `Option<str>` & CLI `choices`):**
    *   What `(bad.field, bad.expected, bad.found)` tuples does `std.json.decode_bytes<T>` return on `0.0.26` (unknown fields, truncated syntax, trailing bytes, `u64`/`i64` overflow, `.Open`/`.OpenList` mismatches, duplicate keys), and does `std.json.Cursor` / `skip_value()` enforce depth without `std.json.check_depth_at`?
    *   What does `http.ProblemDetails.from_status(code).title` return for `[400, 401, 403, 405, 406, 413, 415, 422]`?
    *   How does Blood `0.0.26`'s reactor handle (a) HTTP/1.1 connection close (`RFC 9112 §9.6`) on any `check_head` `.Reply(...)` with unread body (`Content-Length > 0` or `chunked`), (b) `Transfer-Encoding: chunked` on `BodyPlan.Discard`, and (c) `http.Response.no_content()` (`204`) headers (`RFC 9110 §15.3.5`)?
    *   Does legacy `"output_type": "OkOut"` decode into `.Some("OkOut")`, does `cli.Attrs.choices` reject unlisted values on `.Option`, and does `SpanContext.child` mask `flags & 1` with `is_remote: false`?
*   **Question 4 (Blood `0.0.26` CI archive URLs, SHA-256 checksums & `blood fmt`):** Which official release URL serves Blood `0.0.26` (`anoma.ly/release/blood/files/...` vs. GitHub Releases), what are the verified SHA-256 checksums for `linux-x86_64`, `linux-arm64`, and `macos-arm64`, and does `blood fmt` remain unshipped in `0.0.26`?

## Critical User Journeys (CUJs)

### CUJ 1: Developer Builds, Audits, and Traces a Service on Blood `0.0.26`

*   **Given:** A Vein `v0.3.0` checkout (or project generated by `vein new demo` after release prep) running on Blood `0.0.26` with no `BLOOD_TOOLCHAIN` override, `pkg/vein/trace` declaring `caps: [.Clock, .Random, .Env]`, and `Sampler.parent_based_with` configured with distinct `remote_parent_*` and `local_parent_*` rules.
*   **When:** The developer runs `./scripts/check.sh` and `./scripts/security-check.sh`, then sends requests with (a) one valid W3C `traceparent` header plus multi-line `tracestate` and `baggage`, (b) duplicate `traceparent` headers, and (c) a non-UTF-8 `traceparent` header alongside `tracestate` and `baggage`.
*   **Then:** `vein-cli`, all 4 examples, and `vein-docs` build, and all workspace packages including `benchmarks/vein` pass `blood --json check`, `blood lint` (`0` findings), `blood lint --dead` (`0` dead definitions), and `blood test`. Case (a) parses multi-line `baggage` via `otel.Baggage.Parser`, produces `root_span.parent_is_remote == true` (remote parent branch) while `ctx.trace` holds the local server span (`is_remote == false`), so in-process child spans (and outbound `vein.http.ClientPropagator` calls) produce `child_span.parent_is_remote == false`. Cases (b) and (c) return `200 OK` on a fresh root trace and fail closed by silently ignoring `traceparent`, `tracestate`, and `baggage` per W3C Trace Context without emitting per-request `Warn` logs.

### CUJ 2: Client Sends Malformed, Duplicate-Key, or Field-Invalid JSON to `POST` or `QUERY`

*   **Given:** A Vein `v0.3.0` service using `decode_json<T>` on `POST`, `decode_json_bytes<T>` on `QUERY` (with `QueryCache` active on `application/json` and `*+json`), and DTOs with `@std.Json(deny_unknown_fields: true)`.
*   **When:** A client sends (a) an empty or whitespace-only body, broken root/nested syntax (`{"title": "abc`), or wrong root type (`[]`), (b) duplicate JSON object keys (including a long attacker-crafted key) to a cached `QUERY` route, (c) missing `title`, wrong value type (`{"title": 123}`), or an unknown key containing `\x1bé`, `\x1b\x1b[31m`, ANSI CSI/OSC, Unicode bidi overrides, and `> 64` bytes, and (d) an empty-string `title` rejected by `Violations`.
*   **Then:** Case (a) returns `400` (`empty_body` or `invalid_json`, `errors` omitted). Case (b) returns `400` (`duplicate_json_key`, static message `"duplicate JSON object key is not allowed"`, `errors` omitted) with no raw key interpolation on `application/json` and `*+json`. Case (c) returns `422` (`invalid_json_field`) with 1 `FieldViolation` carrying a sanitized plain field name (`<= 64` bytes, `ESC` stripped while trailing `é` is preserved so `sanitize_str("\x1bé") == "é"`, `\x1b\x1b[31m` stripped without CSI smuggling, no control/ANSI/bidi bytes) and closed-vocabulary code/message (or `400 invalid_json` if `raw.len() > 256` or sanitization produces an empty string). Case (d) returns `422` with `path: "title"`, matching case (c).

### CUJ 3: Client Submits Invalid Query-String, Form, `Content-Type`, or Multi-`Accept` Headers

*   **Given:** A Vein `v0.3.0` route using `decode_query<Q>` (`GET /tasks?done=...`), `decode_form<Q>` (`POST /login/form`), or an RFC 10008 `QUERY` / SSE route with `Accept` negotiation.
*   **When:** A client sends (a) duplicate or non-UTF-8 `Content-Type` headers (including on zero-length form bodies), (b) invalid UTF-8 bytes or malformed query/form syntax, (c) a wrong `Content-Type` on `POST /login/form` or multiple `Accept` header lines (including non-UTF-8 `Accept` or unsatisfiable media types) on a `QUERY` or SSE route, or (d) a missing required field, duplicate field, or invalid typed value (including a sensitive password field value).
*   **Then:** Cases (a) and (b) return `400` (`duplicate_content_type`, `invalid_content_type`, `invalid_query_utf8`, `invalid_form_utf8`, `invalid_query_string`, or `invalid_form_body`; static messages, `errors` omitted). Case (c) returns `415` on wrong `Content-Type`, combines multiple `Accept` headers per RFC 9110 §5.3 (`400 invalid_accept` on invalid UTF-8 `Accept`, `406 not_acceptable` static message when unsatisfiable), and never echoes raw headers. Case (d) returns `422` with 1 sanitized `FieldViolation` (`<= 64` bytes) using closed-vocabulary codes (`required`, `duplicate_field`, `invalid_value`) and static messages that never echo raw parameter values or `QueryError.InvalidField.detail`.

### CUJ 4: Pre-Buffering `413`, Bodyless `303` OpenAPI `3.2.0`, `.Process`-Free `vein-cli`, and `vein doctor --strict`

*   **Given:** A service running with default `ServeConfig.max_body_bytes` (`1 MiB`), `examples/auth-api` declaring `POST /login/form` (`303`, `produced_media_types: []`, `output_type: .None`), and `vein-cli` compiled without `.Process`.
*   **When:**
    *   (a) Clients send non-chunked `Content-Length` exceeding `0` bytes to `.Discard`/WS/`OPTIONS`/bodyless routes (`GET /healthz`, `POST /logout`) or exceeding `1 MiB` to body routes or unmatched URLs.
    *   (b) `./scripts/regen.sh` exports `examples/auth-api/openapi.json`.
    *   (c) An operator runs `vein new demo --preset production-proxy` and `vein new demo --preset https://example.com/tpl.git`.
    *   (d) An operator runs `vein doctor --strict` against a manifest declaring `pkg/crypto`, `pkg/crypto.openssl`, `pkg/tls.openssl`, `pkg/quic`, or `pkg/http.h3` (in `deps` or `test_deps`), or source calling native `pkg/http` TLS hooks, `std.crypto.Secret.ed25519_*`, or `std.hash.Blake3`.
*   **Then:**
    *   (a) Pre-buffering `413` returns RFC 9457 Problem Details via `status_problem_response`, with `X-Request-Id`, `AccessRecord.bytes_in == 0`, and root span attributes `vein.error.code`, `vein.http.max_body_bytes`, and `http.request.body.size == head.content_length`.
    *   (b) `examples/auth-api/openapi.json` removes `EmptyOutput` from `components.schemas` while continuing to omit `responses.303.content`.
    *   (c) `vein new demo --preset production-proxy` scaffolds a project pinned to Blood `0.0.26` and Vein `v0.3.0` with byte-identical `deploy/Caddyfile` (`1MiB` cap and active auth stripping), and `--preset https://example.com/tpl.git` exits `2` without `.Process`.
    *   (d) `vein doctor --strict` exits `2` on every banned manifest prefix, native `pkg/http` TLS hook, `Secret.ed25519_*`, and `std.hash.Blake3`.

## Technical Plan (Architecture)

Vein `v0.3.0` preserves the four-layer boundary ([`ADR-024`](../DECISIONS.md#adr-024-v020-four-layer-boundary-value-adding-wrapper-rule--opt-in-otlp)), `vein.core` purity (`caps: []`, `deps: []`), `vein-cli` depending only on `vein.core` ([`ADR-002`](../DECISIONS.md#adr-002-zero-cap-pure-veincore-bottom-up-dag--sql-free-boundary)), and single-source `SchemaIR`.

### Capability Ceilings & DAG Delta

| Package / Manifest | `caps` / `test_caps` / `toolchain` Delta | `deps` / `grants` / DAG Delta |
| --- | --- | --- |
| `vein.core` | Unchanged (`[]` / `[]`) | Unchanged (`[]`); gains pure `sanitize_str` (no caps or deps) |
| `vein.config` | Unchanged | Unchanged |
| `vein.log` | Unchanged (`[.Stdio, .Fs, .Env, .Clock, .Scheduler]`) | Unchanged; deletes `vein.log.sanitize_str` and calls `vein.core.sanitize_str` |
| `vein.trace` | Shrinks both `caps` and `test_caps` from 8 to **3 (`[.Clock, .Random, .Env]`)** | Drops `http` and `vein.log` (no `otel.http`); narrows `otel` dep to `[.Clock, .Env, .Random]` |
| `vein.http` | Unchanged (already holds all 8 caps) | Adds `otel.http` (`source: .Blood`, all 8 caps); narrows `otel` and `vein.trace` deps to `[.Clock, .Env, .Random]` |
| `vein.auth` & `vein.test` | Unchanged | Narrow `otel` and `vein.trace` deps to `[.Clock, .Env, .Random]` (no `otel.http`) |
| `cmd/vein-cli` | Drops `.Process` from both `caps` and `test_caps` (`[.Fs, .Env, .Stdio, .Clock]`) | Unchanged (`[vein.core]`) |
| `workspace.blood` & `scripts/check.sh` (`demo-ws`) | `toolchain: "0.0.26"` (Slice 1a) | Narrow `otel`/`vein.trace` deps across all 10 workspace manifests; no `Grant` targeting direct workspace dep `otel.http` itself; add only new transitive deps of `otel.http` |
| Standalone `cmd/vein-cli/scaffold.blood` & `expected_grants` | `toolchain: "0.0.26"` & `VEIN_VERSION = "0.3.0"` deferred to Slice 4 | Narrow `otel`/`vein.trace` deps and add `Grant { via: ["vein.http", "otel.http"], ... }` plus any new transitive deps of `otel.http` in Slice 1a |

### 1. Blood `0.0.26` Upgrade, `otel` / `otel.http` Split, Unified `std.log.SpanContext`, Observability & `vein doctor --strict` (Slice 1a)

Blood `0.0.26` merges `TraceId`, `SpanId`, and `SpanContext` into `std.log` (`is_remote: bool = false`), wraps `otel.TraceContext { span, trace_state }`, changes `Tracer.start_span` to take `parent: Option<otel.TraceContext>`, changes `otel.SpanStatus` to `enum { Unset, Ok, Error(str) }`, splits `pkg/otel` from `pkg/otel/http` (`otel.http`), makes `otel.http.Exporter.config` private, defaults `otel.http.Config.compression` to `.Identity`, and enforces `#7118` and `#8925`.

```text
Incoming HTTP Request
  |
  v
pkg/vein/http/headers.blood [priv STOP-GAP(blood), wired in Slice 2]
  :: single_header_checked(req, "traceparent")
   + collect_header_values(req, "tracestate")
   + parse_baggage_headers(req) -> otel.Baggage [raw [u8] via otel.Baggage.Parser]
  |-- .Single(tp)                --> pass tp; comma-join valid tracestate ("" on invalid UTF-8); pass baggage
  |-- .Absent                    --> omit traceparent and tracestate; pass baggage
  +-- .Duplicate | .InvalidUtf8  --> fail closed: silently ignore traceparent, tracestate, AND baggage
                                     (W3C Trace Context: start fresh root trace, no Warn log)
  v
pkg/vein/trace/context.blood [caps: .Clock, .Random, .Env]
  :: apply_incoming_headers(mut ctx, traceparent: Option<str>, tracestate: Option<str>,
                            baggage: Option<otel.Baggage>, config: PropagationConfig)
     -> Option<otel.TraceContext>
  [uses otel.extract_trace_context_from_str & vein.core.sanitize_str; stable signature from Slice 1a]
  |-- on .Some(parent): parent.span.is_remote == true;
  |                     sets ctx.trace_state and ctx.parent_span_id = .Some(parent.span.span_id)
  +-- on .None:         fresh root trace
  v
pkg/vein/http/adapter.blood -> vein.trace.start_server_span(mut ctx, name, parent)
  |-- Tracer.start_span(name, .Server, parent) -> otel.Span
  |     [root_span.parent_is_remote == true iff parent.span.is_remote == true]
  |-- ctx.trace = .Some(span.context.span)       [LOCAL span: is_remote == false]
  +-- ctx.parent_span_id = span.parent_span_id   [overwrites from started span, including .None]
  v
In-process child spans & outbound HTTP
  |-- vein.trace.trace_context_of(ctx) -> Option<otel.TraceContext>
  |     [wraps local ctx.trace (is_remote == false) + parsed ctx.trace_state]
  |-- child_span.parent_is_remote == false (takes Sampler.parent_based LOCAL branch)
  +-- vein.http.ClientPropagator / vein.http.inject_trace_headers (over otel.http)
```

*   **`vein.trace` vs. `vein.http` split and `vein.core.sanitize_str`:**
    *   Move pure `sanitize_str` into `vein.core` (`caps: []`) and delete `vein.log.sanitize_str` ([`ADR-001`](../DECISIONS.md#adr-001-track-latest-blood--zero-backward-compatibility), [`ADR-019`](../DECISIONS.md#adr-019-agent-first-ergonomics-p0-scaffoldopenapi-fixes--pre-v010-surface-simplification)). `vein.trace` drops `http` and `vein.log`, reducing both `caps` and `test_caps` to `[.Clock, .Random, .Env]`.
    *   Keep transport-free OTel primitives in `vein.trace` (`batch.blood` replacing `otlp.blood`): `Tracer`, `Tracer.Memory`, `Tracer.Batch`, `BatchOptions`, `ExportConfig`, `build_resource_from_env`, `new_prod_tracer_state`, `is_probe_span_name`, `apply_incoming_headers`, `start_server_span`, `in_span`, `in_span_result`, and `trace_context_of`. Store `BatchOptions` on `ServiceRuntime` so `ServiceRuntime.Runtime` delegates batch span finishing through `vein.trace.Tracer.Batch` without per-span cloning or duplicated probe-unsampling logic. Delete `to_log_span_context`, `to_log_span_id`, `from_log_span_context`, `dropped_spans_total`, and `otel.SpanContext.invalid()`.
    *   Update `apply_incoming_headers` in Slice 1a to accept `baggage: Option<otel.Baggage>` so Slice 2 switches `adapter.blood` to streaming `otel.Baggage.Parser` without changing `vein.trace`.
    *   Move HTTP-coupled tracing APIs (`ClientPropagator`, `inject_trace_headers` renamed from `inject_http`, `sanitize_url_credentials`) into `vein.http` with doc cross-references from `vein.trace`. Keep OTLP HTTP export helpers internal (`priv`) behind `ServiceRuntime.serve_with_otlp()`: bounded flushing clones `otel.http.Config` with saturating duration clamping and constructs `otel.http.Exporter.new(...)` per iteration. Adopt Blood `0.0.26`'s `.Identity` OTLP compression default (matching the OTel exporter spec and refining [`ADR-016`](../DECISIONS.md#adr-016-lean-phase-2--veinconfig-over-pkgconfig-cloud-agnostic-telemetry--deferred-rate-limiting) in `ADR-025`); delete the env wrapper completely if Slice 0 confirms `otel.http.Config.from_env(.Traces)` enforces all 5 safety checks (`grpc` protocol, `grpc://`/`grpcs://`, URL userinfo, empty endpoints, `timeout <= 0`), or keep a minimal `priv` `STOP-GAP(blood)` validation guard handling `{ otel.Error, otel.http.Error }`.
    *   Migrate `otel.SpanStatus` enum matching across `vein.trace` and `vein.http`; adopt `parent_sc.child(child_sid)` in `vein.log` (keeping `SinkState`); keep `vein.trace`'s `@tag("fuzz")` target HTTP-free while relocating `sanitize_url_credentials` fuzz checks to `vein.http`.
*   **Upgrade sequence (respects `#8925`):**
    1.  Apply `0.0.24` trace unification.
    2.  Move `sanitize_str` to `vein.core` and split HTTP tracing into `vein.http`.
    3.  Update all 10 workspace manifests, root `workspace.blood` `grants`, standalone `scaffold.blood` `deps`/`grants` (deferring `toolchain: "0.0.26"` and `VEIN_VERSION = "0.3.0"` to Slice 4), and `scripts/check.sh` (`demo-ws/workspace.blood` updated to `"0.0.26"` in Slice 1a).
    4.  Run `blood pkg update` and `blood pkg lock`.
    5.  Run `blood rewrite` for `0.0.26` using the chaining strategy verified in Slice 0.
    6.  Apply `.Note` fixes, the `#7118` pattern audit, and the TOML `#6562` array-replacement test.
*   **Touched-file observability fixes (included in Slice 1a):** Attach closed-vocabulary `vein.error.code` on `4xx`/`5xx` root spans (`SpanStatus.Unset` on `4xx`); log `dropped` and `export_errors` (from `processor.stats()`) plus typed error fields (`error_kind`, `http_status`, `retryable`, bounded sanitized `error_detail`) on Stage 5a flush and export-loop failures over `{ otel.Error, otel.http.Error }`; attach `ctx.trace` and `request_id` on `argon2_phc_rejected` logs.
*   **Expanded `vein doctor --strict` security enforcement (included in Slice 1a):**
    *   Scope manifest dependency parsing separately by section: ban `crypto`, `tls`, `http.tls`, `http.h3`, `quic`, `jwt`, `bls`, `kzg`, `merkle`, and `secp256k1` (boundary prefix-family matching) across **both** `deps:` and `test_deps:` (exempting `pkg/vein/auth/` only for `"jwt"` and `std.crypto.*`), while keeping the SQL/Redis core-manifest ban on `deps:` only so existing `test_deps: [sql.sqlite]` fixtures stay valid.
    *   Scan source files with a typed `(pattern, diagnostic_code)` substring table separating `"unaudited_tls"` (covering all native `pkg/http` and `pkg/tls` entrypoints) from `"unaudited_crypto"` (`crypto.Unaudited`, `crypto.openssl.Live`), add `std.hash.Blake3`, and validate every `std.crypto.` occurrence per line with exact identifier boundaries (allowing only `SipKey`, `Secret`, `SecretBytes`, and `Wipe`, and explicitly rejecting `std.crypto.Secret.ed25519_*`).

### 2. Bounded Blood `0.0.26` Mechanical Cleanup (Slice 1b)

Executed immediately after `Slice 1a` so `Slices 2–4` build on updated `0.0.26` code without re-editing the same files:

*   Run Blood `0.0.26`'s safe syntax `blood rewrite --pass` transforms (excluding disabled `flip-visibility`) and `blood lint --fix`.
*   Replace up to 11 manual helper/loop sites with 9 Blood `0.0.26` stdlib primitives (10 unconditional, removing `pub fn vein.http.ascii_lower_byte` and updating its callers in Slice 1b, plus `std.json.encode_pretty<Registry>` preserving trailing `"\n"` pending Slice 0 indentation parity). See Detailed Plan Item 8 for the file-by-file list.
*   Keep all 6 public `Copy`-enum `as_str() -> str` methods (`vein.core.ExecutionLane`, `vein.core.ProtocolTag`, `vein.config.Profile`, `vein.config.LogFormat`, `vein.config.RequestIdPolicy`, `vein.http.AuthFailureReason`) unchanged (zero-allocation static literals matching `std.log.Level.as_str() -> str`, retaining [`ADR-015`](../DECISIONS.md#adr-015-pragmatic-standards-first-governance-blood-stdlib-lexicon--normative-open-specs) Skip #5), unless Slice 0 shows `0.0.26` `blood lint` (`{"lexicon": true}`) flags them — in which case rename all 6 to `to_str() -> str` and record the breaking change in `ADR-025`, `CHANGELOG.md`, and `upgrading.md`.
*   Apply discretionary `0.0.26` style idioms (`if ... is`, comprehensions, view/borrow-first ownership from Blood's Clone Ladder, and omitting numeric suffixes only on syntactically adjacent typed declarations/comparisons) only on files already edited in Slices `1a`–`4`.

### 3. Fail-Closed `headers.blood` (`STOP-GAP`), Unified `400`/`422`/`406` Decoding, `sanitize_str` & Cached `QueryCache` Parity (Slice 2)

*   **Internal `pkg/vein/http/headers.blood` (`// STOP-GAP(blood)`):** Keep `HeaderCheck`, `single_header_checked`, `parse_baggage_headers`, and codec wrappers `checked_content_type`/`checked_accept` **`priv`** inside `pkg/vein/http/` (zero new public stopgap APIs; tag existing `pub fn vein.http.collect_header_values` with `// STOP-GAP(blood)`):
    *   **Trace & CORS headers (`adapter.blood`):** Blood's `http.RequestMeta.trace` is not used alone because Vein needs the `.Absent` vs. `.Duplicate`/`.InvalidUtf8` distinction to fail closed on `baggage` when `traceparent` is duplicate or non-UTF-8. Per W3C Trace Context §3.3, invalid-UTF-8 `tracestate` is ignored (`""`) without discarding a valid `traceparent`. Route `apply_cors_to_head` `origin` through `priv single_header_checked` (omitting CORS headers on `.Duplicate`/`.InvalidUtf8`).
    *   **WebSocket upgrade (`ws.blood`):** Route `origin`, `sec-websocket-version`, and `sec-websocket-key` through `priv single_header_checked` with explicit `.Duplicate`/`.InvalidUtf8` rejections (`403 ws_origin_forbidden`, `426 .UpgradeRequired`, `400 invalid_ws_key`), and loop `connection`, `upgrade`, and `sec-websocket-protocol` over `collect_header_values` (removing all raw `req.header(...)` calls from `validate_ws_upgrade`).
    *   **Auth (`jwt.blood`, `auth.blood`):** `JwtAuth` reuses `vein.http.collect_header_values(req, "authorization")` and parses case-insensitive `"bearer "` directly from `auth_values[0]` (rejecting empty or internal-whitespace tokens). `ProxyAuth` maps `.Duplicate`/`.InvalidUtf8` fail-closed:

        | Header | `HeaderCheck` | `has_any_proxy_identity_header` | Outcome |
        | --- | --- | --- | --- |
        | `proxy_secret_header` | `.Duplicate` \| `.InvalidUtf8` | n/a | `401 UntrustedProxy` |
        | Identity headers (`subject`/`scopes`/`tenant`) | `.Duplicate` \| `.InvalidUtf8` | `true` | `401 UntrustedProxy` if `proxy_secret` is `.Some` and missing or mismatched; `401 InvalidCredentials` if `proxy_secret` matches or is `.None` |
        | Non-empty `scopes_header` or `tenant_header` when `subject_header` is `.Absent`/empty | `.Single(non-empty)` \| `.Duplicate` \| `.InvalidUtf8` | `true` | Same fail-closed `401` outcome (never delegates inward) |

*   **Unified `400`/`422`/`406` decoding contract:** `400 InvalidInput` (`errors` omitted) for wire framing, encoding, syntax, empty/whitespace-only body, root type, non-UTF-8 `Accept`, and cached `QUERY` duplicate keys; `422 Unprocessable` (1 sanitized plain-name `FieldViolation`) for named field decode failures.

```mermaid
flowchart TD
    A["HTTP Request or QUERY raw bytes"] --> B{"Entrypoint"}
    B -->|"decode_json(req)"| C["checked_content_type + codec.blood static 400/415"]
    C -->|"Duplicate / bad / wrong CT"| CERR["400 / 415 static problem"]
    C -->|"Valid application/json"| D["decode_json_bytes(body)"]
    B -->|"Cached QUERY (checked_content_type + checked_accept)"| E["canonicalize_json(raw)"]
    E -->|"empty, syntax, dup key, depth, trailing bytes"| EERR["400 empty_body / duplicate_json_key / json_too_deep / trailing_json_bytes / invalid_json"]
    E -->|"Valid canonical bytes -> SipHash key"| F{"Cache lookup"}
    F -->|"Hit"| FHIT["Return cached response"]
    F -->|"Miss"| D
    B -->|"Uncached QUERY (checked_content_type + checked_accept)"| D
    D --> H{"skip_ws(body) >= body.len()?"}
    H -->|"Yes"| I["400 empty_body (errors omitted)"]
    H -->|"No"| J["std.json.decode_bytes(body)"]
    J -->|"Ok(T)"| K["Return T"]
    J -->|"Bad { field, found }"| L{"field == None OR syntax/framing token?"}
    L -->|"Yes"| M["400 invalid_json (errors omitted)"]
    L -->|"No (named field)"| N["sanitize_field_path(field) -> vein.core.sanitize_str"]
    N -->|"None (raw.len() > 256 or empty)"| M
    N -->|"Some(path <= 64 bytes)"| O["422 invalid_json_field + 1 closed-vocab FieldViolation"]
    B -->|"decode_query / decode_form"| P["UTF-8 + checked_content_type (form)"]
    P -->|"Invalid UTF-8 or bad Content-Type"| P400["400 static problem (errors omitted)"]
    P -->|"Wrong Content-Type"| P415["415 unsupported_media_type"]
    P -->|"Valid bytes & framing"| PDEC["http.Query / http.Form decode"]
    PDEC -->|"Ok(Q)"| PQOK["Return Q"]
    PDEC -->|"MalformedQuery"| Q["400 invalid_query_string / invalid_form_body (errors omitted)"]
    PDEC -->|"Missing / Duplicate / InvalidField"| R["sanitize_field_path(name)"]
    R -->|"None (raw.len() > 256 or empty)"| Q
    R -->|"Some(path <= 64 bytes)"| S["422 + 1 closed-vocab FieldViolation"]
```

**Canonical Error Table (`codec.blood`, `decode_json`, `decode_json_bytes`, cached `QueryCache`, `decode_query`, `decode_form`):**

| Source / Failure Case | HTTP | Top-Level `Error.code` | Top-Level `Error.message` | `FieldViolation` (`path` <= 64 bytes, plain) |
| --- | --- | --- | --- | --- |
| Missing `Content-Type` (`validate_content_type`, retained) | `400` | `missing_content_type` | `"Content-Type header is required"` | omitted |
| Duplicate `Content-Type` (`checked_content_type`) | `400` | `duplicate_content_type` | `"duplicate Content-Type header is not allowed"` | omitted |
| Non-UTF-8 or malformed `Content-Type` (`codec.blood`) | `400` | `invalid_content_type` | `"malformed Content-Type header"` | omitted |
| Non-UTF-8 `Accept` (`checked_accept`) | `400` | `invalid_accept` | `"malformed Accept header"` | omitted |
| Wrong `Content-Type` (`codec.blood`) | `415` | `unsupported_media_type` | `"unsupported Content-Type media type"` | omitted |
| Unsatisfiable combined `Accept` (`codec.blood`, RFC 9110 §5.3) | `406` | `not_acceptable` | `"Accept header cannot be satisfied"` | omitted |
| Empty or whitespace-only JSON body (`decode_json_bytes` or `QueryCache`) | `400` | `empty_body` | `"JSON request body must not be empty"` | omitted |
| Duplicate JSON object key (cached `QueryCache` JSON/`*+json`; non-`QueryCache` conditional on Slice 0) | `400` | `duplicate_json_key` | `"duplicate JSON object key is not allowed"` | omitted |
| JSON nesting `> std.json.MAX_DEPTH` (`QueryCache`) | `400` | `json_too_deep` | `"JSON nesting exceeds maximum depth"` | omitted |
| Trailing bytes (`QueryCache`; `decode_json_bytes` emits `invalid_json` unless Slice 0 confirms `std.json.Bad` distinguishes trailing bytes) | `400` | `trailing_json_bytes` | `"unexpected trailing bytes after JSON value"` | omitted |
| JSON root syntax, root wrong type, nested syntax token, or field failing `sanitize_field_path` | `400` | `invalid_json` | `"malformed JSON request body"` | omitted |
| JSON missing required field (exact `std.json.Bad` tuple verified in Slice 0) | `422` | `invalid_json_field` | `"request body failed field decoding"` | `{ path, code: "required", message: "missing required field" }` |
| JSON unknown field (`@std.Json(deny_unknown_fields: true)`, verified in Slice 0) | `422` | `invalid_json_field` | `"request body failed field decoding"` | `{ path, code: "unknown_field", message: "unknown field is not allowed" }` |
| JSON value mismatch (including numeric overflow, verified in Slice 0) | `422` | `invalid_json_field` | `"request body failed field decoding"` | `{ path, code: "invalid_value", message: "invalid field value" }` |
| Query/form invalid UTF-8 | `400` | `invalid_query_utf8` / `invalid_form_utf8` | `"request query string is not valid UTF-8"` / `"request form body is not valid UTF-8"` | omitted |
| Query/form `MalformedQuery` or field failing `sanitize_field_path` | `400` | `invalid_query_string` / `invalid_form_body` | `"malformed query string"` / `"malformed form request body"` | omitted |
| Query/form `MissingField` | `422` | `missing_query_param` / `missing_form_field` | `"missing required field"` | `{ path, code: "required", message: "missing required field" }` |
| Query/form `DuplicateField` | `422` | `duplicate_query_param` / `duplicate_form_field` | `"duplicate field is not allowed"` | `{ path, code: "duplicate_field", message: "duplicate field is not allowed" }` |
| Query/form `InvalidField` (ignoring `InvalidField.detail`) | `422` | `invalid_query_param` / `invalid_form_field` | `"invalid field value"` | `{ path, code: "invalid_value", message: "invalid field value" }` |

*   **Shared `Content-Type` and multi-`Accept` codecs:** Add internal `priv` `checked_content_type` and `checked_accept` helpers in `codec.blood` while keeping `pub fn negotiate_accept(header: Option<str>, produced: [str])` intact for direct callers (`site/pages.blood` and tests). Wire `checked_content_type` across extractors, `QUERY`, and `adapter.blood` (`check_request_head` ahead of the empty-form short-circuit, and SSE `QUERY`/fallback `POST`, using `match try` inside infallible `adapter.blood` functions) and wire `checked_accept` into `QUERY` and SSE routes. Remove all raw header echo in `codec.blood`.
*   **`decode_json_bytes<T>` & `QueryCache`:** `decode_json_bytes<T>` performs whitespace-empty detection and single-pass `std.json.decode_bytes<T>` with no `Content-Type` check (replacing manual catches across examples and `benchmarks/vein`); `decode_json<T>` stays strict `application/json` (`*+json` routes pair `validate_content_type` with `decode_json_bytes<T>`). In `QueryCache`, keep `pub fn canonicalize_json(raw: [u8]) -> Vec<u8> fails { vein.core.Error }` `SipKey`-free on `std.json.Cursor` (retaining `end_cur.skip_value()` so RFC 8259 root scalars stay valid, using adjacent comparison on already-sorted keys pending Slice 0 `Vec.sort_by` verification), emit `400 empty_body` and static `400 duplicate_json_key`, and accept `application/json` plus `*+json` via an `is_json_media_type` helper.
*   **`vein.core.sanitize_str` & field-path sanitization:** Keep Vein's two-tier CRI policy (**delete** ANSI/ECMA-48 escapes and Unicode bidi controls without emitting replacement bytes; **replace** C0/C1/DEL/`U+2028`/`U+2029` with `' '`, stripping bare `ESC` cleanly so trailing `é` is preserved and `\x1b\x1b` cannot smuggle CSI/OSC; reuse `std.text.term_hazard_at` only if Slice 0 confirms it provides discriminated hazard classes without a second UTF-8 pass). Reject error-path field keys `> 256` bytes in O(1), sanitize via `vein.core.sanitize_str`, trim, and truncate on a UTF-8 boundary to `<= 64` bytes. Align `"$.<field>"` `Violations` paths to plain `"<field>"`.

### 4. Core HTTP Head Validation (`413`, `Harness` Parity), Symmetric `OpDef.output_type` & Layer 0 Proxy Defenses (Slice 3)

*   **Single route body-limit resolver & `HarnessConfig.max_body_bytes`:** Add `CompiledRoutes.default_max_body` (`1_048_576` default) and compute each route's effective limit once during `CompiledRoutes.compile`, synchronizing compiled route `max_body` and `body_plan` (`max_bytes`). Reject non-zero manual `max_body` on `.Discard` or WS routes (normalizing `.None`/`.Some(0)` to `0`), reject conflicting explicit `max_body` vs. `body_plan.max_bytes`, reject effective limits exceeding `default_max_body`, and share one `.Spool | .Pipe` check. Add `pub max_body_bytes: u64 = 1_048_576` to `HarnessConfig` and thread it through `vein.test.with_app` into both `CompiledRoutes.compile` and `Client.new` -> `http.TestServer.new(http.Config { max_body: ... })` to preserve [`ADR-013`](../DECISIONS.md#adr-013-consumer-only-veintest-with-harness--dual-lane-testexchange) parity.
*   **Pre-buffering `413`, centralized keep-alive protection & `401` / `204` RFC checks:** Extract a shared early-response helper used by both pre-buffering head rejections and post-buffering early outcomes, keeping `AccessRecord.bytes_in = 0` on all pre-buffering rejections and attaching `413` size attributes only on `413`. After `405` discovery and before body-method or `.Discard` early returns, reject non-chunked `Content-Length > limit` (`0` on synthetic `OPTIONS`, compiled route limit on matched routes, `default_max_body` on unmatched routes with low-cardinality span names) via `status_problem_response(413, ...)`. Add minimal `// STOP-GAP(blood)` guards if Slice 0 reveals gaps: (a) centralized `Connection: close` on **all** pre-buffering head replies (`400`/`405`/`406`/`413`/`415`) carrying unread bodies (`RFC 9112 §9.6`), (b) rejecting chunked requests on `.Discard` routes if drained instead of rejected, (c) a single-status `413` `"Content Too Large"` title override if `from_status(413)` is empty/generic, and (d) stripping forbidden `204` framing/content headers (`RFC 9110 §15.3.5`). Keep `401 WWW-Authenticate` opt-in ([`ADR-015`](../DECISIONS.md#adr-015-pragmatic-standards-first-governance-blood-stdlib-lexicon--normative-open-specs)) and document it in `site/content/auth.md`.
*   **Symmetric `OpDef.output_type: Option<str> = .None`:** Match `OpDef.input_type` by changing `OpDef.output_type` to `Option<str> = .None`. `Registry.validate` enforces:
    *   `op.http == .None` or `BidiStream` (`101`): requires `.Some(...)` (`missing_output_type`).
    *   `204`: requires empty `produced_media_types` and `.None` (`unexpected_output_type` if `.Some`).
    *   Redirects (`is_redirect_status`: `301 | 302 | 303 | 307 | 308`): empty `produced_media_types` requires `.None` (`unexpected_output_type` if `.Some`); non-empty `produced_media_types` requires `.Some(...)`.
    *   All other operations: require `.Some(...)` (`missing_output_type`).
    Delete `EmptyOutput` from `examples/auth-api/schema.blood`, set `output_type: .None` on `login_form` (`303`), wrap remaining literals in `.Some("...")`, and regenerate example artifacts via `./scripts/regen.sh`.
*   **Layer 0 proxy active stripping & Caddy/nginx `1 MiB` caps (`templates/production-proxy/`):**
    *   **Caddy (`Caddyfile`, byte-identical with `scaffold.blood`):** Add `request_body { max_size 1MiB }` alongside existing active `X-Auth-*`/`X-Vein-Proxy-Secret` stripping.
    *   **nginx (`nginx.conf`):** Add `client_max_body_size 1m;` and repeat all four `proxy_set_header ... "";` clearing directives inside `/events`, `/ws`, and `/` (because `location`-level `proxy_set_header` cancels `server`-level directives).
    *   **Envoy (`envoy.yaml`, `v1.40+`):** Place `envoy.filters.http.header_mutation` **first** in `http_filters` to strip `x-auth-subject`, `x-auth-scopes`, `x-auth-tenant`, and `x-vein-proxy-secret` before commented `jwt_authn`/`ext_authz` and `envoy.filters.http.router`. Omit `envoy.filters.http.buffer` and document Envoy's full-body RAM buffering and Vein's Layer 2 `1 MiB` cap.

### 5. Pre-Alpha Pruning, Version-Independent `PHILOSOPHY.md` & `ADR-025` (Slice 4)

*   **Pre-alpha pruning:** Delete `Context.deadline_ns` across `vein.core` and `vein.http`. Remove `<git-url>` cloning and drop `.Process` from `cmd/vein-cli`, restricting `--preset` to `["minimal", "production-proxy"]` via `cli.Attrs.choices` (with fallback check if Slice 0 shows `choices` does not enforce `.Option`), and stage `VEIN_VERSION = "0.3.0"` and `toolchain: "0.0.26"` together in `scaffold.blood`.
*   **Version-independent [`docs/PHILOSOPHY.md`](../PHILOSOPHY.md) restructuring:**
    *   Remove all hardcoded release labels (`v0.1.0`, `v0.2+`, `blood 0.0.23`, `ADR-001`–`ADR-024` upper bound); reference `workspace.blood` and [`ROADMAP.md`](../../ROADMAP.md) for active toolchain pins.
    *   **Principle 3:** Adopt current Blood style/naming conventions without embedding `0.0.26` version labels, and add HTTP Spec-Maturity Balance (finalized wire RFCs vs. pragmatic escape hatches such as `compat_post_fallback` and Layer 0 H2/H3 termination).
    *   **Principle 4 ("Four-Layer Boundary, Wait-for-Upstream & Value-Adding Wrappers"):** Fold in [`ADR-024`](../DECISIONS.md#adr-024-v020-four-layer-boundary-value-adding-wrapper-rule--opt-in-otlp) and the segmented **binary Wait-for-Upstream rule**: (1) defer all *new* missing Layer 1 subsystems and *new* `(early)` Blood packages with no stopgap subsystems, allowing only narrow ADR-enumerated exceptions (upstream splits of shipped capabilities such as `otel.http` under `ADR-025`, quarantined opt-in leaf packages with doctor/startup warnings such as `pkg/jwt` under [`ADR-023`](../DECISIONS.md#adr-023-pluggable-core-auth-seams--quarantined-pre-audit-veinauth), or non-library targets such as `site/` under [`ADR-022`](../DECISIONS.md#adr-022-static-first-github-pages-documentation-site-site-with-pkgmermaid--unified-client-search)); (2) ship thin Layer 2 guards (`priv` unless another `vein.*` package must call them) only for active security bypasses, leaks, or wrong RFC status codes on shipped surfaces, tagged `// STOP-GAP(blood): delete when <upstream primitive> lands` and audited via a grep step added to [`ROADMAP.md`](../../ROADMAP.md)'s Continuous Latest-Blood Upgrade Playbook.
    *   **10-Point Checklist:** Remove `v0.2+` wording from #1; expand #2 to Four-Layer, Blood-first & Wait-for-Upstream check; align #5 with GitHub Issues & Milestones; update #7 DAG to `core -> {config, log, trace [Clock/Random/Env]} -> http [otel.http] -> {auth, test}` and `core -> vein-cli [.Fs, .Env, .Stdio, .Clock]`.
    *   **`PHILOSOPHY.md` §3 Security & §4 Blood-First Composition Rules:** Sync the expanded banned crypto/TLS/QUIC + native `pkg/http` TLS list (keeping `pkg/vein/auth/` limited to `"jwt"` and `std.crypto.*`), note Unicode bidi deletion, and add Blood `0.0.26` rules (without embedding version labels: `{ CONST: CONST }` pattern safety and `Vec<u8>` over removed `bytes.Writer`).
*   **[`docs/DECISIONS.md`](../DECISIONS.md) (`ADR-025`) & cross-links:** Remove the mutable toolchain pin from the header, append **`ADR-025`** (including the `.Identity` OTLP default refinement of [`ADR-016`](../DECISIONS.md#adr-016-lean-phase-2--veinconfig-over-pkgconfig-cloud-agnostic-telemetry--deferred-rate-limiting)), and add `refined by ADR-025` status cross-links across affected ADRs (`ADR-001`, `ADR-002`, `ADR-009`, `ADR-010`, `ADR-011`, `ADR-015`, `ADR-016`, `ADR-019`, `ADR-023`, `ADR-024`).

## Alternatives Considered

### Alternative A: Moving All of `pkg/vein/trace/otlp.blood` Into `vein.http` (and Leaving `sanitize_str` in `vein.log`)

*   **Pros:** Keeps `otlp.blood` as one file without splitting `batch.blood` from HTTP export helpers, and avoids moving `sanitize_str` into `vein.core`.
*   **Cons:** Moves transport-agnostic OTel primitives (`Tracer.Batch`, `ExportConfig`, `build_resource_from_env`, `new_prod_tracer_state`, `is_probe_span_name`) out of `vein.trace`, splits `Tracer.Memory` from `Tracer.Batch`, and forces future non-HTTP transports to depend on `vein.http`. Leaving `sanitize_str` in `vein.log` forces `vein.trace` to retain `.Fs`, `.Stdio`, and `.Scheduler` (6 caps instead of 3) solely for one pure string function.
*   **Reason for Rejection:** Split on the `pkg/otel` vs. `pkg/otel/http` seam and extract pure `sanitize_str` into `vein.core` (`caps: []`) so `vein.trace` drops to `[.Clock, .Random, .Env]` while keeping `Tracer.Batch` transport-agnostic.

### Alternative B: Creating a New Opt-In `vein.trace.http` Leaf Package

*   **Pros:** Mirrors Blood `0.0.26`'s `pkg/otel` + `pkg/otel/http` split 1:1 and keeps `(early)` `otel.http` out of non-OTLP `vein.http` applications.
*   **Cons:** `ServiceRuntime.serve_with_otlp()` already lives in `pkg/vein/http/runtime.blood` to own Stage 5a graceful shutdown ([`ADR-006`](../DECISIONS.md#adr-006-built-in-5-stage-graceful-shutdown--serverlifecycle)/[`ADR-017`](../DECISIONS.md#adr-017-phase-3-realtime-http-sse--websocket-in-veinhttp--phase-4-peer-protocols)), and `vein.http` already holds all 8 capabilities required by `otel.http`. Creating an 8th `pkg/vein/*` library package adds manifest/import overhead or callback inversion for no capability reduction on `vein.http`.
*   **Reason for Rejection:** For `v0.3.0`, place the HTTP-coupled tracing APIs and private OTLP HTTP export helpers in `vein.http` to keep the package count unchanged and Stage 5a shutdown self-contained; revisit a separate leaf package only if `otel.grpc` or non-HTTP OTLP exporters land later.

### Alternative C: Adopting Blood `0.0.26`'s `log.SpanTracker` in `vein.log.Sink` / `AsyncSink`

*   **Pros:** Reuses Blood `0.0.26`'s span-tracking state machine instead of keeping `SinkState.{next_span_id, next_trace_id}`.
*   **Cons:** `log.SpanTracker` maintains an ambient mutable active-span stack (`current()`, `Preflight.Full | Shadow`, retained `Vec<OwnedField>`) built for forwarding sinks. Vein's `Sink`/`AsyncSink` are stateless terminal sinks shared across concurrent `WorkerPool` threads via `Shared<Mutex<SinkState>>`, where an ambient mutable span stack risks cross-request trace contamination and contradicts [`ADR-005`](../DECISIONS.md#adr-005-explicit-context-envelope--cancelsource-sharing) (explicit `mut ctx: vein.core.Context`).
*   **Reason for Rejection:** Keep `SinkState` and adopt Blood's 1-line `parent_sc.child(child_sid)`.

### Alternative D: Retiring `as_str() -> str` Unconditionally & Running Blanket Manual Style Sweeps Across Untouched Files

*   **Pros:** Aligns every file and enum verb with Blood `0.0.26` `guide/style.md` and `guide/naming.md` in one release.
*   **Cons:** Changing the 6 `Copy`-enum `as_str() -> str` methods to `-> view str` ties view lifetimes to unit-enum receivers and triggers `live_view`/`view_escapes` refusals on zero-allocation static literals (`cap == 0`), while unconditionally renaming them to `to_str()` diverges from Blood `0.0.26`'s own `std.log.Level.as_str() -> str`. Manual numeric-suffix stripping across 40+ untouched files triggers Blood's `untyped_literal` refusal and creates large, low-signal diffs.
*   **Reason for Rejection:** Bound `Slice 1b` to automated passes plus up to 11 manual helper/loop replacements (10 unconditional, plus `std.json.encode_pretty` pending Slice 0 parity; discretionary idioms on touched files only), and keep `Copy`-enum `as_str() -> str` unchanged unless `0.0.26` `blood lint` flags it.

### Alternative E: Keeping Uncached `QueryCache` Walker, Sink Retry, `traceparent` Warn Logs & nginx Header Maps

*   **Pros:** Enforces duplicate-key rejection on `no-transform`/`sensitive` `QUERY` routes, tries to retain optional fields on `> 14 KiB` truncated logs, logs rejected `traceparent` headers, and bundles HTML browser headers in `nginx.conf`.
*   **Cons:** Uncached `QUERY` routes have no cache-vs-origin parser differential (building a second walker duplicates Layer 1 `std.json` work while `POST`/`PUT`/`PATCH` remain last-write-wins); `write_truncated_json` already preserves `trace_id`, `span_id`, and `request_id`; W3C Trace Context specifies silently ignoring malformed `traceparent` headers (per-request `Warn` logs create an unauthenticated log-flood vector); and repeating `map`-guarded HTML browser headers across three nginx `location` blocks adds frontend proxy directives to a JSON/SSE/WS framework.
*   **Reason for Rejection:** Exclude all four items under Wait-for-Upstream and [`ADR-019`](../DECISIONS.md#adr-019-agent-first-ergonomics-p0-scaffoldopenapi-fixes--pre-v010-surface-simplification)/[`ADR-024`](../DECISIONS.md#adr-024-v020-four-layer-boundary-value-adding-wrapper-rule--opt-in-otlp) while keeping active auth-header stripping, Caddy/nginx `1 MiB` caps, cached `QueryCache` parity, and RFC HTTP status-code fixes.

### Alternative F: Targeting Blood `0.0.25` First, Then Upgrading to Blood `0.0.26` Later

*   **Pros:** Defers adapting to Blood `0.0.26`'s `otel`/`otel.http` split and private `Exporter.config`.
*   **Cons:** Blood `0.0.26` (`#26b18274`) is already released upstream and [`ADR-001`](../DECISIONS.md#adr-001-track-latest-blood--zero-backward-compatibility) requires tracking the latest Blood toolchain directly without intermediate shims.
*   **Reason for Rejection:** Target Blood `0.0.26` directly in `v0.3.0`.

### Alternative G: Shipping `examples/files-web/` With Vendored `htmx.min.js`, `htmx.blood` & `BrowserAuthRedirect`

*   **Pros:** Demonstrates end-to-end server-rendered HTML, htmx partial swaps, and bounded uploads in one copyable example.
*   **Cons:** Vendors a third-party frontend library inside the repository, ties example helpers and tests to `HX-*` wire behavior, and adds a fifth example binary plus generated artifact drift checks.
*   **Reason for Rejection:** Violates third-party framework neutrality ([`ADR-024`](../DECISIONS.md#adr-024-v020-four-layer-boundary-value-adding-wrapper-rule--opt-in-otlp)).

### Alternative H: Shipping Uploads/Downloads, `64 MiB` `reactor_max_body`, `put_bytes` & a 14th Error Variant Before `BodyPlan.Spool`

*   **Pros:** Provides attachment helpers, per-route buffered limits `> 1 MiB`, `MediaKind.{Text,Binary}` schemas, and a typed `vein.core.Error.PayloadTooLarge` variant on Blood `0.0.26`.
*   **Cons:** Blood `0.0.26` still leaves `CompletedBody.Spooled`, `BodyPlan.Spool`, and Layer 1 RFC 7578 multipart parsing unimplemented. Building stopgaps duplicates Layer 1 `pkg/http` work, widens chunked-body buffering ceilings on unmatched `404` URLs inside `256 MiB` containers, breaks exhaustive `vein.core.Error` matches with no handler callers, and creates test-only public APIs ([`ADR-019`](../DECISIONS.md#adr-019-agent-first-ergonomics-p0-scaffoldopenapi-fixes--pre-v010-surface-simplification)).
*   **Reason for Rejection:** Defer file uploads/downloads, `reactor_max_body`, `put_bytes`, and `MediaKind.{Text,Binary}` under Wait-for-Upstream until Blood ships `BodyPlan.Spool` and multipart; reuse `vein.http.status_problem_response(413, ...)` instead of adding a 14th `Error` variant.

### Alternative I: Using Sentinel Empty String `OpDef.output_type: ""` Instead of `Option<str> = .None`

*   **Pros:** Avoids wrapping `output_type` literals in `.Some("...")` across existing `schema.blood` files.
*   **Cons:** Creates two inconsistent encodings of "no JSON schema" on adjacent fields (`input_type: Option<str>` vs. `output_type: ""`).
*   **Reason for Rejection:** Vein is pre-`1.0` ([`ADR-001`](../DECISIONS.md#adr-001-track-latest-blood--zero-backward-compatibility)); change `OpDef.output_type` to `Option<str> = .None` for bodyless `204`/redirect non-streaming operations.

### Alternative J: Shipping an MCP Server or Adopting `@derive(std.JsonSchema)` / `http.ApiContract` in `v0.3.0`

*   **Pros:** Exposes Vein commands/ops over MCP or reduces manual `TypeDef`/`FieldDef` declarations.
*   **Cons:** Coding agents already use `vein * --json`, `blood map --sig`, `skills/vein/SKILL.md`, and `/llms.txt` without per-turn MCP tool-schema token overhead or breaking [`ADR-002`](../DECISIONS.md#adr-002-zero-cap-pure-veincore-bottom-up-dag--sql-free-boundary); Blood `0.0.26`'s `pkg/mcp` remains `(early)` and `stdio`-only with no Streamable HTTP transport; and `std.JsonSchema` still lacks `#/components/schemas/<Name>` `$ref` graphs, `std.Eq` on `std.json.Value`, and OpenAPI format/doc attributes.
*   **Reason for Rejection:** Defer MCP and `@derive(std.JsonSchema)` under Wait-for-Upstream until upstream Blood ships Streamable HTTP MCP and `$ref`/`std.Eq` schema support.

### Alternative K: Keeping `Context.deadline_ns`, `vein new --preset <git-url>` + `.Process`, or Additional `Violations` Helpers

*   **Pros:** Avoids removing existing pre-alpha fields/flags or adds extra validation helpers.
*   **Cons:** `Context.deadline_ns` has no readers or writers; `<git-url>` runs an unvalidated `git clone` subprocess that forces `.Process` onto `cmd/vein-cli`; none of the four examples call anything on `Violations` beyond `require_non_empty` and `require_max_len`.
*   **Reason for Rejection:** Delete unwired `Context.deadline_ns` and `<git-url>`/`.Process`, and keep `Violations` minimal ([`ADR-019`](../DECISIONS.md#adr-019-agent-first-ergonomics-p0-scaffoldopenapi-fixes--pre-v010-surface-simplification)).

## Risks & Limits

| Risk / Limit | Impact | Mitigation |
| --- | --- | --- |
| Silent Blood `0.0.26` `#7118` `{ CONST }` pattern shorthand break | Existing struct/variant patterns matching a `const` or unit variant silently turn into catch-all local bindings instead of failing compile. | Run a workspace grep and dry-run audit in Slice 0 and update every hit to `{ CONST: CONST }` inside Slice 1a before behavioral changes. |
| `std.Redacted<T>` gaining `impl std.Json` in Blood `0.0.26` | If `std.json.encode(std.Redacted.new("secret"))` emits raw secret text rather than `"[REDACTED]"`, response structs holding `std.Redacted<T>` could leak secrets. | Check serialization output in Slice 0; if raw text is emitted, document the restriction in [`docs/PHILOSOPHY.md`](../PHILOSOPHY.md) §3 and `site/content/security.md` (no heuristic regex scanner in `doctor.blood`). |
| `Vec.sort_by` worst-case complexity in `QueryCache.canonicalize_json` | If Blood `0.0.26`'s `Vec.sort_by` has O(N²) worst-case behavior, adversarial `1 MiB` JSON objects with crafted keys could trigger CPU DoS on cached `QUERY` routes. | Verify `Vec.sort_by` worst-case complexity in Slice 0; if O(N²), switch `canonicalize_json` to a deterministic O(N log N) merge/heapsort or enforce an object-key cap. |
| Duplicate JSON keys on uncached routes (`POST`/`PUT`/`PATCH`, `no-transform`/`sensitive` `QUERY`, SSE `QUERY`) | Uncached JSON endpoints call upstream `std.json.decode_bytes<T>` directly (last-write-wins unless upstream rejects duplicates), whereas cached `QUERY` rejects duplicates with `400 duplicate_json_key`. | Record Slice 0 behavior in [`docs/spike-notes.md`](../spike-notes.md) and document the upstream limit in [`site/content/web.md`](../../site/content/web.md); wait for upstream `std.json` rather than building a parallel Layer 2 parser. |
| HTTP/1.1 keep-alive desync (`RFC 9112 §9.6`) or chunked `413` bypass on `.Discard`/body routes | Returning any pre-buffering head rejection (`400`/`405`/`406`/`413`/`415`) with an unread body on a kept-alive TCP socket risks request smuggling; oversized chunked payloads bypass `Content-Length` checks. | Probe reactor connection-close and chunked `.Discard` behavior on Blood `0.0.26` in Slice 0; add centralized `Connection: close` on all early head replies with unread bodies or `head.chunked && limit == 0` `STOP-GAP(blood)` guards if needed, and enforce Layer 0 `1 MiB` caps in Caddy (`1MiB`) and nginx (`1m`). |
| Future edits adding a new `location` block to `nginx.conf` | Any new `location` block declaring `proxy_set_header` silently drops `server`-level `proxy_set_header` clearing, risking unstripped `X-Auth-*` headers. | Keep all four `proxy_set_header ... "";` directives repeated inside `/events`, `/ws`, and `/` in [`templates/production-proxy/nginx.conf`](../../templates/production-proxy/nginx.conf) with an explicit inheritance warning comment. |
| Blood `0.0.26` CI archive URL drift (`anoma.ly/release/...` vs. GitHub Releases) | CI setup action could fail downloading `0.0.26` archives if the upstream host changed. | Verify `0.0.26` URLs and SHA-256 checksums for all three platforms in Slice 0 before updating `.github/actions/setup-blood/action.yml` in Slice 1a. |

## Non-Functional Requirements

*   **Security & Privacy:**
    *   `vein doctor --strict` bans `pkg/crypto*`, `pkg/tls*` (`tls.io`, `tls.openssl`), `pkg/http.tls`, `pkg/http.h3`, `pkg/quic`, `pkg/jwt`, `pkg/bls`, `pkg/kzg`, `pkg/merkle`, and `pkg/secp256k1` across both `deps:` and `test_deps:` (exempting `pkg/vein/auth/` only for `"jwt"` and `std.crypto.*`, while keeping the SQL/Redis core ban on `deps:` only); scans source against the typed native `pkg/http` / `pkg/tls` / `pkg/crypto` pattern table plus `std.hash.Blake3`; and checks each `std.crypto.` token with exact identifier boundaries (rejecting `std.crypto.Secret.ed25519_*`).
    *   `vein.trace` reduces both `caps` and `test_caps` to `[.Clock, .Random, .Env]`, and `vein-cli` drops `.Process`.
    *   All decoding error messages and `FieldViolation.message` values are static strings with no raw key, header, or payload reflection; error-path field sanitization rejects keys `> 256` bytes in O(1) and caps output at `<= 64` valid UTF-8 bytes after stripping ANSI/ECMA-48 escapes and Unicode bidi controls without emitting replacement bytes.
    *   Duplicate or non-UTF-8 `traceparent`, CORS `origin`, `Content-Type`, `Accept`, `ProxyAuth`, `JwtAuth`, and WS upgrade headers fail closed; Layer 0 proxy templates actively strip `X-Auth-*`/`X-Vein-Proxy-Secret` across Caddy, Envoy (`header_mutation` first in `http_filters`), and nginx, with `1 MiB` caps in Caddy and nginx.
*   **Performance & Latency:**
    *   Valid-path `decode_json<T>` and `decode_json_bytes<T>` run `std.json.decode_bytes<T>` once with no extra passes; `otel.Baggage.Parser` parses raw `[u8]` `baggage` headers without allocating a comma-joined `str`; `QueryCache.canonicalize_json` stays `SipKey`-free with no per-object hash-table allocation; and `ServiceRuntime` stores `BatchOptions` to avoid per-span `Vec<str>` cloning.
    *   Keeping `ServeConfig.max_body_bytes` (`1 MiB` default) as the single ceiling avoids widening unmatched/chunked buffering ceilings inside `256 MiB` containers.
*   **Rollout, Compatibility & Rollback:**
    *   Pre-`1.0` breaking release ([`ADR-001`](../DECISIONS.md#adr-001-track-latest-blood--zero-backward-compatibility), no compatibility shims). Callers upgrading from `v0.2.0` must:
        *   Upgrade to Blood `0.0.26` (`#26b18274`, store vintage `#33f2e756`).
        *   Update imports for moved/removed/changed symbols: `vein.trace.ClientPropagator` -> `vein.http.ClientPropagator`, `vein.trace.inject_http` -> `vein.http.inject_trace_headers`, `vein.trace.sanitize_url_credentials` -> `vein.http.sanitize_url_credentials`, `vein.log.sanitize_str` -> `vein.core.sanitize_str`, `vein.http.ascii_lower_byte` -> `std.text.ascii_lower`; remove references to deleted `to_log_span_context`, `to_log_span_id`, `from_log_span_context`, and `dropped_spans_total`; migrate OTLP HTTP export callers to `ServiceRuntime.serve_with_otlp()` (OTLP HTTP export helpers are now `priv`, or deleted if upstream enforces all 5 safety checks, and OTLP compression now defaults to `.Identity` unless `OTEL_EXPORTER_OTLP_COMPRESSION=gzip` is set).
        *   Update `otel.SpanStatus` usage to enum matching, `vein.trace.apply_incoming_headers` to take `Option<otel.Baggage>`, and `start_server_span` / custom `Tracer` layers to `Option<otel.TraceContext>`.
        *   Wrap `OpDef.output_type` in `.Some("...")` (or `.None` on bodyless `204`/redirect routes), remove `Context.deadline_ns` references, stop passing `--preset <git-url>` to `vein new`, and update any `Copy`-enum `.as_str()` calls to `.to_str()` if Slice 0 shows `0.0.26` `blood lint` flags them.
        *   Remove references to newly banned crypto/TLS/QUIC packages, native `pkg/http` TLS hooks, `Secret.ed25519_*`, or `std.hash.Blake3`, and expect `400`/`422`/`406` responses under the unified decoding contract.
    *   Standalone `vein new` is supported after Slice 4 cuts `v0.3.0` (`scaffold.blood` updates `deps`/`grants` in Slice 1a for `scripts/check.sh`'s `demo-ws` smoke test and defers `VEIN_VERSION = "0.3.0"` and `toolchain: "0.0.26"` to Slice 4).
    *   To roll back, revert the PR or tag and restore `toolchain: "0.0.23"` and the previous `package.lock`.

--------------------------------------------------------------------------------

## Additional Resources

*   [PHILOSOPHY.md](../PHILOSOPHY.md) — 7 core principles and 10-point pre-change gate (refactored to version-independent wording in Slice 4).
*   [DECISIONS.md](../DECISIONS.md) — `ADR-001`–`ADR-024` (extended with `ADR-025` and cross-links in Slice 4).
*   [ROADMAP.md](../../ROADMAP.md) — Strategic roadmap and deferred backlog (`#2`–`#10`).
*   [spike-notes.md](../spike-notes.md) — Empirical Blood mechanics and pitfalls.
*   [upstream-blood.md](../upstream-blood.md) — Living tracker of upstream Blood blockers, `STOP-GAP(blood)` workarounds, accepted constraints, and retired shims.
*   [vein-v020-boundary.md](./vein-v020-boundary.md) & [vein-v020-stabilization.md](./vein-v020-stabilization.md) — Prior `v0.2.0` specs.
*   Blood `0.0.26` toolchain migration & guide bundle (installed under `<toolchain-root>/share/migrations/{UPGRADE.md,api-diff.txt,to-0.0.24.blood,to-0.0.26.blood}`, `share/skill/{SKILL.md,std.sig,pkg.sig}`, and `share/guide/{style,naming,ownership,packages,upgrading,traps}.md`).

## Future Improvements

*   **Header-sanitized downloads, streaming uploads, and multipart parsing (`v0.4+`):** Revisit `BodyPlan.Spool`, `CompletedBody.Spooled`, Layer 1 RFC 7578 multipart parsing, per-route `reactor_max_body` isolation, `download_response`, and `MediaKind.{Text,Binary}` OpenAPI `3.2.0` schemas once upstream Blood implements spooled bodies and multipart.
*   **`@derive(std.JsonSchema)` and `http.ApiContract` convergence (`v0.4+`):** Revisit once Blood adds named `$ref` graphs, `std.Eq` on `std.json.Value`, and schema format/doc attributes so Vein can replace `SchemaIR`.
*   **`pkg/vein/mcp` runtime adapter & `vein.trace.http` / `otel.grpc`:** Revisit `pkg/vein/mcp` once Blood moves `pkg/mcp` out of `(early)` with Streamable HTTP transport, and evaluate splitting OTLP exporters into leaf packages if `otel.grpc` stabilizes.
*   **Dotted ancestor JSONPaths & uncached duplicate-key JSON rejection:** Adopt once Blood extends `std.meta.derive_json` and `std.json.decode_bytes<T>` upstream.
*   **`STOP-GAP(blood)` retirement:** Delete `pkg/vein/http/headers.blood` and other tagged guards on the first Blood release shipping their upstream Layer 1 primitives.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

Changes land across 6 sequential slices (`Slice 0`, `Slice 1a`, `Slice 1b`, `Slice 2`, `Slice 3`, and `Slice 4`), each mapping 1:1 to a `v0.3.0` GitHub Issue and PR after this spec reaches `Accepted`. Planned file changes are listed below (automated passes in Slice 1b and any Slice 0 `#7118` hits may touch additional workspace `.blood` files). Slice 0 verifies upstream Blood `0.0.26` behavior without editing source code and appends findings to `docs/spike-notes.md`; Slices 1a through 4 each leave the repository compiling and passing `./scripts/check.sh`.

### Target Files to Create/Modify/Delete

#### Slice 0 — Empirical Spike on Blood `0.0.26`

##### 1. `docs/spike-notes.md` (Modify)
*   **Type / Scope:** Blood `0.0.26` verification log.
*   **Proposed Changes:** Run throwaway checks outside the repository (delete after verification) and append a `v0.3.0` Blood `0.0.26` section recording these 8 checks:
    1.  Inspect `otel.http` manifest `caps` and transitive `grants` (`blood pkg add otel.http` in a throwaway copy) for root `workspace.blood` (excluding direct dep `otel.http` and existing `schedule`/`tls`/`tls.io`) and standalone `cmd/vein-cli/scaffold.blood`. Verify whether `otel.http.Config.from_env(.Traces)` enforces all 5 safety checks (`OTEL_EXPORTER_OTLP_PROTOCOL=grpc`, `grpc://`/`grpcs://`, URL userinfo, empty endpoints, and `timeout <= 0`), and record exact `otel.Error` and `otel.http.Error` variants and fields for Slice 1a Item 6.
    2.  Run `BLOOD_TOOLCHAIN=0.0.26 blood pkg update --dry-run`, verify `blood rewrite` chaining (`--to 0.0.26 --from 0.0.23` vs. two-step `0.0.24` then `0.0.26`), and run `blood lint --fix --dry-run`. Audit the workspace for `#7118` (`{ CONST }` pattern shorthand), ownership tightening, `std.tasks.Tasks` restrictions in `pkg/vein/http/server.blood` and `pkg/vein/http/runtime.blood`, and whether `0.0.26` `blood lint` (`{"lexicon": true}`) flags Vein's 6 `Copy`-enum `as_str() -> str` methods.
    3.  Verify `std.json.encode_pretty<Registry>` indentation and trailing-newline parity against `examples/*/registry.json`. Test `http.BodyPlan.effective_max_body(.Discard, .Some(1024))` (`.Some(0)` vs. `.None`), `std.json.encode(std.Redacted.new("secret"))` (`"[REDACTED]"` vs. raw text), `Vec.sort_by` worst-case O(N log N) complexity, and whether `std.text.term_hazard_at` returns a discriminated hazard class without a second UTF-8 pass.
    4.  Record `std.json.decode_bytes<T>` `(bad.field, bad.expected, bad.found)` tuples (unknown fields, truncated syntax inside a value, trailing bytes, `u64`/`i64` overflow, `.Open`/`.OpenList` mismatches, duplicate keys) and confirm whether `std.json.Cursor` and `skip_value()` enforce depth without `std.json.check_depth_at`.
    5.  Check `http.ProblemDetails.from_status(code).title` for `[400, 401, 403, 405, 406, 413, 415, 422]`. Probe Blood `0.0.26`'s reactor for HTTP/1.1 connection close (`RFC 9112 §9.6`) on any `check_head` `.Reply(...)` carrying an unread body (`Content-Length > 0` or `chunked`), probe `Transfer-Encoding: chunked` on `BodyPlan.Discard`, verify `http.TestServer.new(http.Config { max_body: ... })` above `1 MiB`, and inspect `http.Response.no_content()` (`204`) headers (`RFC 9110 §15.3.5`).
    6.  Test legacy `"output_type": "OkOut"` JSON decoding into `Option<str>` (`core_tests.blood:605`), `cli.Attrs.choices` enforcement on `.Option`, and `SpanContext.child` (`flags & 1`, `is_remote: false`).
    7.  Confirm whether `blood fmt` remains unshipped in `0.0.26`.
    8.  Verify Blood `0.0.26` (`#26b18274`, store vintage `#33f2e756`) CI archive URLs (`anoma.ly/release/blood/files/...` vs. GitHub Releases) and record SHA-256 checksums for `linux-x86_64`, `linux-arm64`, and `macos-arm64`.

#### Slice 1a — Blood `0.0.26` Upgrade, `otel`/`otel.http` Split, `sanitize_str` -> `vein.core`, Unified `std.log.SpanContext`, Observability Fields & `vein doctor --strict`

*Gate: Before starting Slice 1a, copy Slice 0's `otel.Error` and `otel.http.Error` variant-to-`error_kind`/`retryable`/`http_status` mapping from `docs/spike-notes.md` into Item 6.*

##### 2. `workspace.blood`, `package.lock`, `pkg/vein/{trace,http,auth,test}/package.blood`, `examples/{notes-api,realtime-chat,tasks-api,auth-api}/package.blood`, `benchmarks/vein/package.blood`, and `site/package.blood` (Modify)
*   **Type / Scope:** Workspace manifest, lockfile, and package capability ceilings.
*   **Proposed Changes:**
    *   Set `toolchain: "0.0.26"` in `workspace.blood` and add only *new* transitive deps of `otel.http` (deduplicated against `schedule`/`tls`/`tls.io`; never a `Grant` targeting direct workspace dep `otel.http`).
    *   Narrow both `caps` and `test_caps` in `pkg/vein/trace/package.blood` to `[.Clock, .Random, .Env]`, dropping `http` and `vein.log` from `deps`.
    *   Add `Dep { name: "otel.http", source: .Blood, caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio] }` to `pkg/vein/http/package.blood`.
    *   Narrow `otel` and `vein.trace` dep `caps` to `[.Clock, .Env, .Random]` across all 10 workspace package manifests.
    *   Run `BLOOD_TOOLCHAIN=0.0.26 blood pkg update`, `blood pkg lock`, and `blood rewrite` with `--apply --allow-dirty` using the chaining strategy verified in Slice 0, then update any `#7118` `{ CONST: CONST }` pattern hits across the workspace.

##### 3. `.github/actions/setup-blood/action.yml`, `.github/ISSUE_TEMPLATE/bug.yml`, `scripts/check.sh`, `scripts/fmt-check.sh`, and `cmd/vein-cli/scaffold.blood` (Modify)
*   **Type / Scope:** CI setup action, verification scripts, and standalone scaffold `deps`/`grants`.
*   **Proposed Changes:**
    *   Update `action.yml` to Blood `"0.0.26"` with verified download URLs and SHA-256 checksums for all 3 platforms; update Blood version and `#26b18274` in `bug.yml:25`.
    *   Update `scripts/check.sh:92-102` (`demo-ws/workspace.blood` `toolchain: "0.0.26"` and any new transitive `otel.http` grants mirroring root `workspace.blood`).
    *   Update `scripts/check.sh:108-113` (`expected_grants`) and `cmd/vein-cli/scaffold.blood` (`Grant { via: ["vein.http", "otel.http"], caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio] }`, any new Slice 0 transitive `otel.http` grants deduplicated against `schedule`/`tls`/`tls.io`, and narrowed `otel`/`vein.trace` caps; defer updating `scaffold.blood`'s `toolchain` to `"0.0.26"` and `VEIN_VERSION` to `"0.3.0"` until Slice 4).
    *   Update the `blood fmt` comment in `scripts/fmt-check.sh` per Slice 0.

##### 4. `pkg/vein/core/sanitize.blood` (Create), `pkg/vein/core/core_tests.blood`, `pkg/vein/log/redact.blood`, `pkg/vein/log/sink.blood`, and `pkg/vein/log/log_tests.blood` (Modify)
*   **Type / Scope:** Pure string sanitizer extraction (`caps: []`, `deps: []`).
*   **Proposed Changes:** Move `pub fn sanitize_str` into `pkg/vein/core/sanitize.blood` (bare-`ESC` and bidi fixes land in Slice 2), delete `pub fn vein.log.sanitize_str` from `pkg/vein/log/redact.blood`, update callers in `redact.blood`, `sink.blood`, and all 14 `sanitize_str(...)` call sites in `pkg/vein/log/log_tests.blood` to `vein.core.sanitize_str` (preserving the CRI fuzz test in `log_tests.blood`), and add baseline unit tests in `core_tests.blood`.

##### 5. `pkg/vein/trace/context.blood`, `pkg/vein/trace/spans.blood`, `pkg/vein/trace/memory.blood`, `pkg/vein/trace/otlp.blood` (Delete), `pkg/vein/trace/batch.blood` (Create), `pkg/vein/trace/trace_tests.blood`, `pkg/vein/http/otlp.blood` (Create), `pkg/vein/http/client_trace.blood` (Create), `pkg/vein/http/http_tests.blood`, `pkg/vein/http/security_tests.blood`, and `examples/notes-api/app.blood` (Modify)
*   **Type / Scope:** `pkg/otel` vs. `pkg/otel/http` split and unified `std.log.SpanContext` migration.
*   **Proposed Changes:**
    *   `pkg/vein/trace/context.blood`: Call `vein.core.sanitize_str`; delete `to_log_span_context`, `to_log_span_id`, and `from_log_span_context`; add `to_trace_context` (preserving `is_remote`) and `pub fn trace_context_of(ctx: vein.core.Context) -> Option<otel.TraceContext>`; update `pub fn apply_incoming_headers` to `(mut ctx: vein.core.Context, traceparent: Option<str>, tracestate: Option<str>, baggage: Option<otel.Baggage>, config: PropagationConfig) -> Option<otel.TraceContext>`; add `/// See vein.http.ClientPropagator` doc cross-reference on `PropagationConfig`.
    *   `pkg/vein/trace/spans.blood` and `pkg/vein/trace/memory.blood`: Update `start_server_span`, `in_span`, `in_span_result`, and `Tracer.start_span` to `Option<otel.TraceContext>`, `Option<std.log.SpanId>`, and `otel.SpanStatus` enum (`.Error(msg)`); remove `otel.SpanContext.invalid()` sentinels; add `/// See vein.http.ClientPropagator` on `Tracer`; remove `inject_http`, `ClientPropagator`, `sanitize_url_credentials`, and `priv fn child_context_for_span`. (Confirm `new_tracer_state` at `memory.blood:71` remains used by `pkg/vein/test/harness.blood`.)
    *   `pkg/vein/trace/batch.blood` (replacing `pkg/vein/trace/otlp.blood`): Keep transport-free core `otel` items (`ExportConfig`, `build_resource_from_env`, `new_prod_tracer_state`, `is_probe_span_name`, `BatchOptions`, `pub layer Tracer.Batch`), update `!(data.status is .Error(_))`, and delete `dropped_spans_total`.
    *   `pkg/vein/http/client_trace.blood`: Move `pub struct ClientPropagator`, `pub fn inject_trace_headers` (renamed from `inject_http`), `pub fn sanitize_url_credentials`, and `priv fn child_context_for_span` over `otel.http`; update `examples/notes-api/app.blood:49` to `vein.http.ClientPropagator`.
    *   `pkg/vein/http/otlp.blood`: Move `priv struct FlushReport` and `priv fn flush_traces_bounded(config: otel.http.Config, ...)` from `pkg/vein/trace/otlp.blood` and update them for `Config.Endpoint`, `std.time.Duration`, and `{ otel.Error, otel.http.Error }`. In `flush_traces_bounded`, clone `config`, saturating-clamp `remaining_ms` to `i64::MAX` / `config.timeout` (`>= 1` ms) and `max_retries = 0`, and call `otel.http.Exporter.new(iter_cfg)` per flush iteration. Adopt Blood `0.0.26`'s `.Identity` default: omit `build_otlp_config_from_env` if Slice 0 confirms `otel.http.Config.from_env(.Traces)` enforces all 5 safety checks (`OTEL_EXPORTER_OTLP_PROTOCOL=grpc`, `grpc://`/`grpcs://`, URL userinfo, empty endpoints, and `timeout <= 0`), or keep a minimal `priv fn build_otlp_config_from_env` tagged `// STOP-GAP(blood)` enforcing only the missing safety checks with no compression override.
    *   `pkg/vein/trace/trace_tests.blood`, `pkg/vein/http/http_tests.blood`, and `pkg/vein/http/security_tests.blood`: Keep `validate_request_id`, `apply_incoming_headers` and `build_allowlisted_baggage` (without `http.ClientHeaders`), `in_span`/`in_span_result`, `MemoryCollector`, `Tracer.Batch` probe unsampling (replacing `dropped_spans_total(proc)` at `:335` with `proc.stats().dropped`), `build_resource_from_env`, `parent_based` remote vs. local sampling, and the `http`-free `@tag("fuzz")` test in `trace_tests.blood`. Move `inject_trace_headers`, `ClientPropagator`, OTLP env config, and `flush_traces_bounded` tests (updating `Compression.None` -> `otel.Compression.Identity` at `:347, 382, 415`) to `pkg/vein/http/http_tests.blood`, and move `sanitize_url_credentials` unit and fuzz assertions (`:461-474`) to `pkg/vein/http/security_tests.blood`.

##### 6. `pkg/vein/log/sink.blood`, `pkg/vein/log/log_tests.blood`, `pkg/vein/http/adapter.blood`, `pkg/vein/http/runtime.blood`, `pkg/vein/http/http_tests.blood`, `pkg/vein/auth/password.blood`, `pkg/vein/auth/auth_tests.blood`, `pkg/vein/test/harness.blood`, `pkg/vein/test/assertions.blood`, `pkg/vein/test/test_tests.blood`, and `pkg/vein/config/config_tests.blood` (Modify)
*   **Type / Scope:** `Tracer` layers, `SpanStatus` enum, `SpanContext.child`, observability fields, and TOML `#6562` test.
*   **Proposed Changes:**
    *   `pkg/vein/log/sink.blood` and `log_tests.blood`: Switch manual `SpanContext` construction in `sink.blood` to `parent_sc.child(child_sid)` (updating `log_tests.blood` for `is_remote: false` and `flags & 1` masking).
    *   `pkg/vein/http/adapter.blood`: Update all 3 `apply_incoming_headers` call sites (passing `req.header("baggage")` parsed via `otel.parse_baggage`), delete `req_to_client_headers`, update `otel.SpanStatus` calls, and attach closed-vocabulary `vein.error.code` on root spans for all non-empty `4xx`/`5xx` error codes (keeping `SpanStatus.Unset` on `4xx`).
    *   `pkg/vein/http/runtime.blood`:
        *   Replace `probe_paths` and `unsample_probes` fields on `ServiceRuntime` with a single `priv batch_options: vein.trace.BatchOptions` field, delegating `finish_span`'s `.Some(proc)` arm via `provide { vein.trace.Tracer.Batch(proc, rt.tracer_state, rt.batch_options) } { vein.trace.Tracer.finish_span(move span) }` while keeping `start_span`/`next_request_id` direct.
        *   Update `clamp_otlp_exporter_config`, `cfg.endpoint` (`runtime.blood:322`), `ServiceRuntime.init` (`{ otel.Error, otel.http.Error }`), and Stage 5a `runtime.blood:639-640` (passing `Config` directly into `flush_traces_bounded`).
        *   Log `"vein.trace.otlp_flush_failed"` in Stage 5a when `!report.export_ok || report.dropped_on_timeout > 0 || report.stats.dropped > 0 || report.stats.export_errors > 0`, adding `Uint` fields `dropped` and `export_errors`.
        *   In `run_otlp_export_loop`, read `processor.stats()` for `Uint` `dropped` and `export_errors`, and log `"vein.trace.otlp_export_failed"` from `{ otel.Error, otel.http.Error }` using the Slice 0 variant table (`Str` `error_kind`, optional `Uint` `http_status`, `Bool` `retryable`, and `Str` `error_detail` passed through `sanitize_url_credentials` + `vein.core.sanitize_str` + `<= 256`-byte UTF-8 boundary cap).
    *   `pkg/vein/auth/password.blood` and `auth_tests.blood`: Migrate to `Option<otel.TraceContext>`, and attach `ctx.trace` and `request_id` on `argon2_phc_rejected` logs inside `verify_optional`.
    *   `pkg/vein/test/{harness,assertions,test_tests}.blood` and `pkg/vein/http/http_tests.blood`: Migrate `http_tests.blood:1039-1044` (`otel.OtlpHttpConfig` / `.None` -> `otel.http.Config` / `.Identity`), update `Harness.Runtime`, assertions, and tests for `Option<otel.TraceContext>`, `otel.SpanStatus`, `vein.error.code` on `4xx` root spans, and OTLP flush/export failure fields.
    *   `pkg/vein/config/config_tests.blood`: Add a TOML `#6562` array-replacement layering test.

##### 7. `cmd/vein-cli/doctor.blood` and `cmd/vein-cli/cli_tests.blood` (Modify)
*   **Type / Scope:** Security boundary enforcement (`vein doctor --strict`).
*   **Proposed Changes:**
    *   Parameterize `extract_deps_section(cleaned: str, section_key: str) -> str` and a shared `extract_dep_names(section_src: str) -> Vec<str>` in `doctor.blood`: scan **both** `"deps"` and `"test_deps"` (never `Package.name` or `grants:`) with boundary prefix-family matching (`dep == family || dep.starts_with("$family.")`) banning `crypto`, `tls`, `http.tls`, `http.h3`, `quic`, `jwt`, `bls`, `kzg`, `merkle`, and `secp256k1` (exempting `pkg/vein/auth/` only for `"jwt"` and `std.crypto.*`), while keeping `is_banned_sql_redis_dep` (`banned_core_dep`) strictly on `"deps"` only.
    *   Replace the separate source-pattern checks in `scan_unaudited_crypto` with one typed `(pattern, code)` substring table:
        *   `"unaudited_tls"`: `run_tls(`, `run_tls_on_signals(`, `http.accept_tls(`, `http.Client.ReactorWithTls`, `http.ClientTls`, `http.ReactorTls`, `http.H2Socket`, `http.sse_request_tls(`, `http.request_text_tls(`, `http.Socket.from_tls(`, `http.Socket.handshake(`, `http.HttpStream.open_tls`, `http.Duplex.from_tls(`, `http.Tls.connect`, `http.tls.Live`, `tls.Unaudited`, `tls.UnauditedFromStore`, `tls.openssl.Live`.
        *   `"unaudited_crypto"`: `crypto.Unaudited`, `crypto.openssl.Live`.
    *   Add `std.hash.Blake3` to the BLAKE3 check, and extract the full identifier after each `"std.crypto."` occurrence via `is_ident_byte`, allowing only exact `"SipKey"`, `"Secret"`, `"SecretBytes"`, `"Wipe"` while explicitly rejecting `"std.crypto.Secret.ed25519_"`.
    *   Add exit-`2` regression tests in `cli_tests.blood` covering `crypto`, `crypto.openssl`, `tls.openssl`, `quic`, `http.h3` (in `deps` and `test_deps`), confirming `Package { name: "crypto.demo" }` and `test_deps: [sql.sqlite]` still pass, `http.Client.ReactorWithTls` / `http.accept_tls(` / `http.Socket.from_tls(` with zero banned manifest deps, `std.hash.Blake3`, `std.crypto.Secret.ed25519_keygen()`, and same-line `std.crypto.SipKey` + banned `std.crypto.*`.

#### Slice 1b — Mechanical Blood `0.0.26` Cleanup (Runtime Behavior-Preserving)

##### 8. `pkg/vein/core/{op,openapi}.blood`, `pkg/vein/config/values.blood`, `pkg/vein/http/{query_cache,routes,cookies,extract,ws}.blood` (Modify)
*   **Type / Scope:** Automated `0.0.26` transforms and up to 11 manual helper/loop replacements across 9 stdlib primitives (plus conditional `as_str -> to_str` files `pkg/vein/core/context.blood`, `pkg/vein/config/env.blood`, `pkg/vein/http/auth.blood`, and `.as_str()` call sites in `pkg/vein/log/access.blood` and tests if flagged in Slice 0).
*   **Proposed Changes:**
    *   Run `blood rewrite --pass <pass>` for `bare-match-variant`, `leading-dot`, `callable-type`, `attribute-syntax`, `explicit-visibility`, and `drop-batches` (excluding disabled `flip-visibility`), then run `blood lint --fix`.
    *   `pkg/vein/http/query_cache.blood`: Replace `push_u64_be` (`:20`) with `Bytes.push_u64_be`, inline `status >> 8` (`:58`) with `Bytes.push_u16_be`, and `hex_digit_lower` + `format_u64_hex16` (`:39`) with `std.text.fmt_hex_u64(digest, 16)`.
    *   `pkg/vein/core/op.blood` and `pkg/vein/core/openapi.blood`: Delete `ascii_lower_str` (`op.blood:193`), update its callers in `op.blood` and `openapi.blood:295, 349` to `std.text.ascii_lower_str`, and replace `describe_json` (`op.blood:435`) with `"${std.json.encode_pretty<Registry>(reg)}\n"` (retaining `format_pretty` if Slice 0 shows indentation differs from `examples/*/registry.json`).
    *   `pkg/vein/http/routes.blood` and `pkg/vein/http/cookies.blood`: Replace `lowercase_media_types` (`routes.blood:149`) and `normalize_authority` (`cookies.blood:243`) loops with `std.text.ascii_lower_str`; delete `pub fn ascii_lower_byte` (`cookies.blood:132`) and update its callers (`routes.blood:155`, `cookies.blood:154, 165, 247`) to `std.text.ascii_lower`.
    *   `pkg/vein/http/extract.blood`: Replace `hex_val` (`:88`) with `std.enc.hex_nibble` and tag `serve_static`'s existing dotfile guard with `// STOP-GAP(blood): ...`.
    *   `pkg/vein/http/ws.blood`: Replace `compact_bytes` (`:307`) with `Bytes.consume`.
    *   `pkg/vein/config/values.blood`: Replace `checked_mul_u64` (`:30`) with `std.u64.checked_mul`.
    *   Keep the 6 `Copy`-enum `as_str() -> str` methods unchanged unless Slice 0 shows `0.0.26` `blood lint` flags them (if flagged, rename all 6 to `to_str() -> str` as a breaking API change across `op.blood`, `context.blood`, `env.blood`, `values.blood`, `auth.blood`, and call sites in `pkg/vein/log/access.blood` and tests).

#### Slice 2 — `headers.blood` (`STOP-GAP`), Fail-Closed Header Checks, Unified `400`/`422`/`406` Decoding, `sanitize_str` Fix & Cached `QueryCache` Parity

*Gate: Before starting Slice 2, copy Slice 0's `std.json.Bad` match arms from `docs/spike-notes.md` into Item 11.*

##### 9. `pkg/vein/core/sanitize.blood`, `pkg/vein/core/core_tests.blood`, and `pkg/vein/log/log_tests.blood` (Modify)
*   **Type / Scope:** Pure control/ANSI/bidi sanitizer fixes and regression tests.
*   **Proposed Changes:**
    *   Update the bare-`ESC` arm in `pkg/vein/core/sanitize.blood` to consume `next` only when `bs[next] >= 0x30 && bs[next] <= 0x7e`. On `< 0x30` (including `0x1b`/C0 and ECMA-48 intermediates `0x20..=0x2f`) or `>= 0x7f`, drop only the first `0x1b` and `continue(next)` so trailing `é` is preserved (`sanitize_str("\x1bé") == "é"`), `\x1b\x1b[31m` cannot smuggle CSI/OSC, `0x7f` (`DEL`) is stripped on the next iteration, and `ESC ( B` drops only `ESC`.
    *   Strip Unicode bidirectional formatting code points (`U+202A..=U+202E`, `U+2066..=U+2069`, `U+200E..=U+200F`, `U+061C`) without replacement (reusing `std.text.term_hazard_at` only if Slice 0 confirms it provides discriminated hazard classes without a second UTF-8 pass); keep EOF-terminating unclosed-OSC handling.
    *   Add `\x1bé` (`== "é"`), `\x1b\x1b[31m`, and bidi regression tests.

##### 10. `pkg/vein/http/headers.blood` (Create), `pkg/vein/http/cookies.blood`, `pkg/vein/http/adapter.blood`, `pkg/vein/http/ws.blood`, and `pkg/vein/auth/jwt.blood` (Modify)
*   **Type / Scope:** Internal Layer 2 header inspection (`STOP-GAP(blood)`) and trace/CORS/WS/`JwtAuth` consumers.
*   **Proposed Changes:**
    *   `pkg/vein/http/headers.blood` and `cookies.blood`: Move `pub fn collect_header_values` (tagging it `// STOP-GAP(blood)`), `priv fn trim_ascii_ws`, and `priv fn slice_eq_ascii_ci` (ASCII-lowercasing both operands, parameter `target`) out of `cookies.blood`. Define `priv enum HeaderCheck { Absent, Single(str), Duplicate, InvalidUtf8 }`, `priv fn single_header_checked`, and `priv fn parse_baggage_headers(req: http.Request) -> otel.Baggage` (passing raw `[u8]` header slices to `otel.Baggage.Parser`). Tag the module with `// STOP-GAP(blood): delete when http.Request exposes raw multi-value header lookup`.
    *   `pkg/vein/http/adapter.blood`: Use `single_header_checked(req, "traceparent")`, comma-joined `collect_header_values(req, "tracestate")` (ignoring invalid UTF-8 as `""` without discarding valid `traceparent`), and `parse_baggage_headers(req)`; on duplicate/non-UTF-8 `traceparent`, silently ignore `traceparent`, `tracestate`, and `baggage` and start a fresh root trace. Route `apply_cors_to_head` (`adapter.blood:279`) `origin` through `single_header_checked(req, "origin")` (omitting CORS headers on `.Duplicate`/`.InvalidUtf8`).
    *   `pkg/vein/http/ws.blood`: Route `origin`, `sec-websocket-version`, and `sec-websocket-key` inside `validate_ws_upgrade` through `single_header_checked` (`.Rejected(vein.core.forbidden("ws_origin_forbidden"))`, `.UpgradeRequired`, and `.Rejected(vein.core.invalid_input("invalid_ws_key", ...))` on `.Duplicate`/`.InvalidUtf8`), and loop `connection`, `upgrade`, and `sec-websocket-protocol` over `collect_header_values` (failing `400` on invalid UTF-8).
    *   `pkg/vein/auth/jwt.blood`: Reuse `vein.http.collect_header_values(req, "authorization")` (deleting the `req.header`/`req.bearer` fallback); on a single value `raw`, check `vein.http.has_ascii_prefix_ci(raw, "bearer ")`, extract `raw[7u64..raw.len()].trim()`, and reject empty or internal-whitespace tokens with `Bearer error="invalid_token"`.

##### 11. `pkg/vein/http/codec.blood`, `pkg/vein/http/extract.blood`, `pkg/vein/http/query_cache.blood`, `pkg/vein/http/query.blood`, `pkg/vein/http/auth.blood`, and `pkg/vein/http/adapter.blood` (Modify)
*   **Type / Scope:** HTTP media-type codec, multi-`Accept` `406`, request extractors, cached `QueryCache`, `ProxyAuth`, and `adapter.blood` `Content-Type`/`Accept` wiring.
*   **Proposed Changes:**
    *   `pkg/vein/http/codec.blood`: Replace all raw header interpolation with static messages (`400 invalid_content_type`, `415 unsupported_media_type`, `406 not_acceptable`, `400 invalid_accept`; retain `400 missing_content_type`). Add `priv fn checked_content_type(req: http.Request) -> Option<str> fails { vein.core.Error }` (`.Absent => .None`, `.Single(v) => .Some(v)`, `.Duplicate` -> `400 duplicate_content_type`, `.InvalidUtf8` -> `400 invalid_content_type`) and `priv fn checked_accept(req: http.Request) -> Option<str> fails { vein.core.Error }` joining `collect_header_values(req, "accept")` with `","` (`400 invalid_accept` on invalid UTF-8), keeping `pub fn negotiate_accept(header: Option<str>, produced: [str])` intact.
    *   `pkg/vein/http/query.blood` and `pkg/vein/http/adapter.blood`: Call `checked_content_type(req)?` and `checked_accept(req)?` inside `validate_query_request` (`query.blood:144-145`). Inside infallible `adapter.blood` functions (`check_request_head` ahead of the empty-form short-circuit, and `execute_request_compiled` for SSE `QUERY`, fallback `POST`, and SSE `Accept` at `:475`), call `match try checked_content_type(req)` / `match try checked_accept(req)` and route `.Err(e)` to early problem responses.
    *   `pkg/vein/http/extract.blood`:
        *   Add `pub fn decode_json_bytes<T: std.Json>(body: [u8]) -> T fails { vein.core.Error }` (whitespace-empty check via `std.json.skip_ws` -> `400 empty_body`, single-pass `std.json.decode_bytes<T>`, `priv fn map_json_bad` using Slice 0 match arms; intentionally performs no `Content-Type` validation).
        *   Route `decode_json<T>` (strict `application/json`) through `checked_content_type(req)?`, `validate_content_type`, and `decode_json_bytes<T>`.
        *   Add `priv fn sanitize_field_path(raw: str) -> Option<str>` rejecting `raw.len() > 256` bytes in O(1), calling `vein.core.sanitize_str`, trimming, truncating via `floor_char_boundary` to `<= 64` bytes, and returning `.None` if empty.
        *   Unify `decode_query<Q>` and `decode_form<Q>` (`checked_content_type(req)?` for forms, Canonical Error Table static messages).
    *   `pkg/vein/http/query_cache.blood`: Add `priv fn is_json_media_type(ct: str) -> bool` on lowercased `parse_media_type(ct)` (`mt == "application/json"` or single `'/'` at `slash > 0` with `mt.ends_with("+json")` and `mt.len() > slash + 6`). Keep `pub fn canonicalize_json(raw: [u8]) -> Vec<u8> fails { vein.core.Error }` `SipKey`-free on `std.json.Cursor` with `end_cur.skip_value()` intact (retaining `check_depth_at` unless Slice 0 confirms `Cursor`/`skip_value()` enforces depth safely), emitting `400 empty_body` and static `400 duplicate_json_key` (`"duplicate JSON object key is not allowed"`).
    *   `pkg/vein/http/auth.blood`: Route `ProxyAuth` identity and secret headers through `single_header_checked` per the `ProxyAuth` matrix and guard `!config.scopes_header.trim().is_empty()`.

##### 12. `pkg/vein/http/{http_tests,security_tests}.blood`, `pkg/vein/core/core_tests.blood`, `examples/{notes-api,tasks-api,auth-api,realtime-chat}/app.blood`, `examples/notes-api/notes_tests.blood`, `examples/tasks-api/tasks_tests.blood`, `examples/auth-api/auth_tests.blood`, `examples/realtime-chat/realtime_tests.blood`, and `benchmarks/vein/main.blood` (Modify)
*   **Type / Scope:** Unified decoding test matrices, adversarial security and fuzz tests, examples, and benchmark binary.
*   **Proposed Changes:**
    *   Update all 4 examples and `benchmarks/vein/main.blood` to call `vein.http.decode_json_bytes<T>` and use plain `"<field>"` `Violations` paths; update test assertions across `http_tests.blood`, `core_tests.blood`, and all 4 example test files to the unified `400`/`422`/`406` contract.
    *   Add header tests for multi-line `tracestate` and `otel.Baggage.Parser`, silent fail-closed duplicate/non-UTF-8 `traceparent`, duplicate/non-UTF-8 CORS `origin`, WS multi-line `connection`/`upgrade`/`sec-websocket-protocol` and duplicate/non-UTF-8 `origin`/`sec-websocket-version`/`sec-websocket-key`, case-insensitive/whitespace `JwtAuth` `Bearer` tokens, multi-`Accept` combination and non-UTF-8 `Accept` `400`, and duplicate/non-UTF-8 `Content-Type` ahead of the empty-form short-circuit and on SSE `QUERY`.
    *   Add decoding and security tests for cached `QUERY` `*+json`, root scalars (`null`, `true`, `42`, `"ok"`), `duplicate_json_key` without echoing the duplicate key, `sanitize_field_path` adversarial inputs (`\x1bé`, `\x1b\x1b[31m`, ANSI, C0/C1/DEL, `U+2028`/`U+2029`, bidi including `U+061C`, `> 64`-byte UTF-8, `> 256`-byte O(1) rejection, `ProblemPolicy.Redact`), mixed-case/malformed `ProxyAuth` headers, and a `@tag("fuzz")` test exercising `decode_json_bytes` and `sanitize_field_path`.

#### Slice 3 — Core HTTP Head Validation (`413`, `Harness` Parity), Symmetric `OpDef.output_type: Option<str>` & Layer 0 Proxy Defenses

##### 13. `pkg/vein/http/{routes,adapter,problem}.blood` and `pkg/vein/test/{harness,client,test_tests}.blood` (Modify)
*   **Type / Scope:** Route compilation, pre-buffering request-head validation, RFC 9110 `413`/`204` guards, and `HarnessConfig` + `http.TestServer` parity.
*   **Proposed Changes:**
    *   `pkg/vein/http/routes.blood`:
        *   Add `pub default_max_body: u64 = 1_048_576` to `CompiledRoutes` and `priv fn resolve_route_max_body(r, default_max)`.
        *   In `resolve_route_max_body`: if `ws.is_some()` or `body_plan == .Discard`, reject non-zero `r.max_body` with `RouteConflict.InvalidPattern` and normalize `.None`/`.Some(0)` to `0`; for `.Buffer`/`.Worker`, reject `(.Some(a), .Some(b))` when `a != b`, resolve `eff_max = r.max_body ?? max_bytes ?? default_max_body`, and reject `eff_max > default_max_body`.
        *   Set `max_body: .Some(0)` on zero-body routes in `routes_from_registry`, synchronize both `mr.max_body = .Some(eff_max)` and `mr.body_plan` (`max_bytes`), and share one `priv` `.Spool | .Pipe` check between `compile` and `register_compiled_routes` (removing stale `"in v0.2.0"` text).
    *   `pkg/vein/http/adapter.blood`:
        *   Extract `priv fn finish_early_response(...) -> http.Response` called by both `finish_early_outcome` (`http.Outcome.Reply`) and `reply_early_head` (`http.ExchangeHeadVerdict.Reply`), keeping `AccessRecord.bytes_in = 0` on all pre-buffering rejections.
        *   After `405` and before `should_validate`/`.Discard` early returns, reject non-chunked `Content-Length > limit` (`0` on synthetic `OPTIONS`, `mr.max_body` on matched routes, `compiled.default_max_body` on unmatched routes) via `status_problem_response(413, "payload_too_large", "request body exceeds maximum allowed size", ...)`. Set low-cardinality `route_path`/`span_name` (matched -> `r.path` / `"$method_name ${r.path}"`, `OPTIONS` -> `pd.path` / `"OPTIONS ${pd.path}"`, unmatched -> `""` / `method_name`) and attach `vein.http.max_body_bytes`, `http.request.body.size`, and `vein.error.code` only on `413`.
        *   Add tagged `// STOP-GAP(blood)` guards only if Slice 0 reveals reactor gaps: (a) centralized `Connection: close` in `reply_early_head` on any early reply (`400`/`405`/`406`/`413`/`415`) where `head.content_length > 0 || head.chunked`, (b) `head.chunked && limit == 0` rejection, or (c) stripping forbidden `204` framing/content headers (`RFC 9110 §15.3.5`).
    *   `pkg/vein/http/problem.blood`: Add a single-status `// STOP-GAP(blood)` `"Content Too Large"` override for `413` only if Slice 0 shows empty/generic `http.ProblemDetails.from_status(413).title`; keep `401 WWW-Authenticate` opt-in (`ADR-015`).
    *   `pkg/vein/test/harness.blood`, `pkg/vein/test/client.blood`, and `pkg/vein/test/test_tests.blood`: Add `pub max_body_bytes: u64 = 1_048_576` to `HarnessConfig`; add `max_body_bytes: u64 = 1_048_576u64` to `Client.new` forwarding to `http.TestServer.new(http.Config { max_body: max_body_bytes })`; pass `h.config.max_body_bytes` from `with_app` into both `CompiledRoutes.compile` and `Client.new`; add tests verifying a `> 1 MiB` request succeeds under `HarnessConfig.max_body_bytes = 2_097_152` and low-limit `413` behavior works.

##### 14. `pkg/vein/core/{op,openapi,core_tests}.blood`, `cmd/vein-cli/{scaffold,cli_tests}.blood`, `pkg/vein/{http/http_tests,http/security_tests,auth/auth_tests,test/test_tests}.blood`, and `examples/{auth-api,notes-api,realtime-chat,tasks-api}/{schema.blood,registry.json,openapi.json}` plus `examples/auth-api/auth_tests.blood` (Modify)
*   **Type / Scope:** Symmetric `OpDef.output_type: Option<str> = .None`, schema/test updates, and regenerated artifacts.
*   **Proposed Changes:**
    *   `pkg/vein/core/op.blood` and `openapi.blood`: Change `OpDef.output_type` to `Option<str> = .None` and update `Registry.add_probes()`. In `Registry.validate`, enforce the full matrix: `op.http == .None` and `BidiStream` require `.Some` (`missing_output_type`); `204` requires empty `produced_media_types` and `.None` (`unexpected_output_type` if `.Some`); `is_redirect_status` (`301 | 302 | 303 | 307 | 308`) with empty `produced_media_types` requires `.None` (`unexpected_output_type` if `.Some`), and with non-empty `produced_media_types` requires `.Some`; all other routes require `.Some`. Match `op.output_type` in `openapi.blood` (`.Some(out_t)` emits `$ref`, `.None` omits `content`).
    *   Schema and `OpDef` literal updates: Delete `EmptyOutput` from `examples/auth-api/schema.blood` and set `output_type: .None` on `login_form` (`303`); wrap remaining `output_type` literals in `.Some("...")` across all 4 `examples/*/schema.blood`, `cmd/vein-cli/{scaffold,cli_tests}.blood`, and `pkg/vein/{core/core_tests,http/http_tests,auth/auth_tests,test/test_tests}.blood` (updating `core_tests.blood:605` to Blood `0.0.26`'s `Option<str>` wire representation if Slice 0 check 6 fails legacy bare-string decoding).
    *   Regenerate all 8 `examples/*/{registry,openapi}.json` files via `./scripts/regen.sh`.
    *   New tests: Add coverage in `core_tests.blood`, `http_tests.blood`, `security_tests.blood`, and `examples/auth-api/auth_tests.blood` for `output_type: .None`/`missing_output_type`/`unexpected_output_type`, `EmptyOutput` removal in `examples/auth-api/openapi.json`, `0`-byte route normalization and conflicting manual `max_body` rejection, and pre-buffering `413`.

##### 15. `templates/production-proxy/{Caddyfile,envoy.yaml,nginx.conf,README.md}` and `cmd/vein-cli/scaffold.blood` (Modify)
*   **Type / Scope:** Layer 0 reverse-proxy blueprints and byte-identical scaffold `Caddyfile`.
*   **Proposed Changes:**
    *   `Caddyfile` and `scaffold.blood`: Add `request_body { max_size 1MiB }` to `Caddyfile` and keep the embedded `scaffold.blood` `Caddyfile` byte-identical.
    *   `nginx.conf`: Add `client_max_body_size 1m;` and repeat all 4 `proxy_set_header ... "";` clearing directives inside `/events`, `/ws`, and `/` with an inheritance warning comment.
    *   `envoy.yaml`: Add an `envoy.filters.http.header_mutation` filter **first** in `http_filters` stripping `x-auth-subject`, `x-auth-scopes`, `x-auth-tenant`, and `x-vein-proxy-secret` before commented `jwt_authn`/`ext_authz` and `router`; omit `envoy.filters.http.buffer` and add a comment explaining full-body RAM buffering and Vein's Layer 2 `1 MiB` cap.
    *   `README.md`: Document Caddy/nginx `1 MiB` caps, chunked `413` logging, and Envoy `header_mutation` filter ordering.

#### Slice 4 — Pre-Alpha Pruning, Version-Independent `PHILOSOPHY.md` + `ADR-025`, Docs/Site Updates & `v0.3.0` Release Prep

##### 16. `pkg/vein/core/context.blood`, `pkg/vein/http/client_trace.blood`, and `pkg/vein/core/core_tests.blood` (Modify)
*   **Type / Scope:** Removal of unwired `Context.deadline_ns`.
*   **Proposed Changes:** Delete `deadline_ns` from `vein.core.Context`, `Context.with_principal`, `child_context_for_span`, and `core_tests.blood`.

##### 17. `cmd/vein-cli/{package,main,scaffold,guide,cli_tests}.blood` (Modify)
*   **Type / Scope:** `.Process`-free `vein-cli`, `--preset` `choices`, CLI guide, and `v0.3.0` release update.
*   **Proposed Changes:**
    *   `cmd/vein-cli/package.blood`: Drop `.Process` from `caps` and `test_caps`.
    *   `cmd/vein-cli/scaffold.blood`: Delete `is_git_url` and the `git clone` branch, remove stale `<git-url>` / `or git URL` error strings (`scaffold.blood:52, 88`), drop `.Process` from `cmd_new_parsed`, and set `toolchain: "0.0.26"` and `VEIN_VERSION = "0.3.0"`.
    *   `cmd/vein-cli/main.blood`: Drop `.Process` from `run_cli` and `main`, remove `<git-url>` / `or git URL` help text (`main.blood:60`), restrict `--preset` via `choices: ["minimal", "production-proxy"]` (retaining an explicit `match preset` check if Slice 0 shows `cli.Attrs.choices` does not enforce `.Option`), and set `VEIN_VERSION = "0.3.0"`.
    *   `cmd/vein-cli/guide.blood`: Update for `decode_json_bytes<T>`, `vein.http.ClientPropagator`, `0.0.26` `#7118` pattern trap, and `output_type: Option<str>`.
    *   `cmd/vein-cli/cli_tests.blood`: Remove `std.sys.Process.Test` providers, remove `git clone` assertions, add an exit-`2` regression test for `--preset https://example.com/vein-template.git`, and update `v0.3.0` / `0.0.26` assertions.

##### 18. `docs/designs/vein-v030-blood-024-decoding.md` (Delete), `docs/designs/vein-v030-web-files.md` (Delete), `docs/designs/README.md` (Modify), and `docs/designs/vein-v030-roadmap.md` (Modify)
*   **Type / Scope:** Design doc consolidation.
*   **Proposed Changes:** Delete the 2 superseded `v0.3.0` drafts, remove their rows from `docs/designs/README.md`, and mark `docs/designs/vein-v030-roadmap.md` as `Status: Implemented` with linked issue numbers in the final Slice 4 PR.

##### 19. `docs/PHILOSOPHY.md`, `docs/DECISIONS.md`, `docs/benchmarks.md`, `AGENTS.md`, `PLAN.md`, `README.md`, `ROADMAP.md`, `SECURITY.md`, `CHANGELOG.md`, `skills/vein/SKILL.md`, and `.agents/agents/vein-reviewer.md` (Modify)
*   **Type / Scope:** Version-independent philosophy refactor, `ADR-025`, agent cheat sheet, and release notes.
*   **Proposed Changes:**
    *   `docs/PHILOSOPHY.md`: Refactor per Technical Plan §5 (remove `v0.1.0`/`v0.2+`/`0.0.23` version coupling; update Principle 3, segmented Principle 4 Wait-for-Upstream + `STOP-GAP(blood)`, Checklist #1/#2/#5/#7 DAG, §3 expanded crypto/TLS/QUIC + native `pkg/http` TLS + `Secret.ed25519_*` + `std.hash.Blake3` bans plus conditional `std.Redacted<T>` note if Slice 0 shows raw JSON output, and §4 `{ CONST: CONST }` / `Vec<u8>` rules without embedding version labels).
    *   `docs/DECISIONS.md`: Remove the fixed `blood 0.0.23` header pin at line 3, append `ADR-025` (including the `.Identity` OTLP default refinement of `ADR-016`), and add `refined by ADR-025` status cross-links on `ADR-001`, `ADR-002`, `ADR-009`, `ADR-010`, `ADR-011`, `ADR-015`, `ADR-016`, `ADR-019`, `ADR-023`, and `ADR-024`.
    *   `ROADMAP.md`: Update Blood `0.0.26` (`#26b18274`, store vintage `#33f2e756`) and add a `STOP-GAP(blood)` grep step to the Continuous Latest-Blood Upgrade Playbook.
    *   `docs/benchmarks.md`: Preserve recorded `v0.2.0` / `blood 0.0.23` measurement provenance labels unless `./benchmarks/run.sh` is re-run in Slice 4; update surrounding prose only.
    *   `AGENTS.md`, `PLAN.md`, `README.md`, `SECURITY.md`, `CHANGELOG.md`, `skills/vein/SKILL.md` (`<= 250` lines), and `.agents/agents/vein-reviewer.md`: Update for Blood `0.0.26`, 3-cap `vein.trace`, `vein.http.{ClientPropagator, inject_trace_headers, sanitize_url_credentials}`, `vein.core.sanitize_str`, `vein.http.ascii_lower_byte` removal, `.Identity` OTLP default, expanded crypto/TLS/QUIC and native `pkg/http` TLS bans, `#7118` `{ CONST: CONST }`, `decode_json_bytes<T>`, unified `400`/`422`/`406` decoding, `413` head checks, `OpDef.output_type: Option<str>`, removal of `Context.deadline_ns` and `--preset <git-url>`, and `## [0.3.0]` changelog.

##### 20. `site/{benchmarks_view,home_view,layout,pages,site_tests}.blood` and `site/content/{agent-setup,architecture,auth,benchmarks,cli-testing,core,guides,http-lanes,http-query,index,observability,openapi,packages,quickstart,realtime,security,upgrading,web}.md` (Modify)
*   **Type / Scope:** Blood documentation site (`vein-docs`) and site tests.
*   **Proposed Changes:**
    *   Update displayed Blood `0.0.26` and Vein `0.3.0` references across views, content, and `site_tests.blood`, while preserving `v0.2.0 baseline · blood 0.0.23` measurement provenance labels in `site/benchmarks_view.blood` and `site/content/benchmarks.md` unless benchmarks are re-run in Slice 4.
    *   Update `site/home_view.blood:32` (`vein.trace` card -> `3 caps · W3C + Batch`), `site/content/observability.md` (`vein.http.{ClientPropagator, inject_trace_headers}`, `otel.SpanStatus`, `.Identity` default), and `site/content/auth.md` (opt-in `401 WWW-Authenticate`).
    *   Update `site/content/web.md` (unified `400`/`422`/`406` table, plain `Violations` paths, uncached JSON duplicate-key upstream limit), `site/content/openapi.md` (`output_type: Option<str>`), and `site/content/security.md` (expanded crypto/TLS/QUIC and native `pkg/http` TLS bans plus conditional `std.Redacted<T>` note).
    *   Add a `v0.2.0 -> v0.3.0` before/after migration table in `site/content/upgrading.md` covering `vein.log.sanitize_str -> vein.core.sanitize_str`, `vein.http.ascii_lower_byte -> std.text.ascii_lower`, moved/deleted tracing symbols, private OTLP export helpers, `.Identity` OTLP default, and conditional `as_str -> to_str`.

### Verification Plan

*   **Fast Inner Loop:** Run `./scripts/check.sh fast <pkg>` for each touched package (`pkg/vein/{core,config,log,trace,http,auth,test}`, `cmd/vein-cli`).
*   **Artifact Regeneration:** Run `./scripts/regen.sh` after Slice 3 and inspect `git diff` to confirm `examples/auth-api/openapi.json` removes `EmptyOutput` from `components.schemas` and omits `responses.303.content`.
*   **Finish Gate (`linux-x86_64`, `linux-arm64`, `macos-arm64` on default Blood `0.0.26`):** `./scripts/check.sh` must exit `0`, passing:
    *   `fmt-check.sh`, `blood --json check`, `blood lint` (`0` findings), `blood lint --dead` (`0` dead definitions), and `blood test`.
    *   Builds of `vein-cli`, all 4 examples, and `site/` (`--export-static` and static-site grep checks).
    *   `vein doctor --strict --json`, OpenAPI/registry `diff -u`, and `vein-cli openapi --check --json` on all 4 examples.
    *   Byte-identical `Caddyfile` diff, `minimal` vs. `production-proxy` scaffold parity diff, `demo/package.blood` grant check, and the offline `vein new demo` smoke test.
*   **Manual Dead-Export & `STOP-GAP` Audit:** Inspect `blood lint --dead`'s `"only tests use it"` output before each PR merge and confirm every temporary Layer 2 guard carries a `// STOP-GAP(blood): ...` retirement tag.
*   **Security, Sanitizers & Fuzz Gate:** Run `./scripts/security-check.sh pr` (`--asan`, `--ubsan`, `--fuzz 200 --tag fuzz` on `linux-x86_64`) on each slice PR. Run `./scripts/security-check.sh deep` (`--asan`, `--ubsan`, `--tsan`, `--release` with `--skip-tag fuzz`) on `push` to `main`, `workflow_dispatch`, and release tags, plus `--fuzz 15s --tag fuzz` when `VEIN_SKIP_FUZZ="0"` (the default on `linux-x86_64`).
*   **Fresh-Context Review:** Run read-only `vein-reviewer` on `git diff main...HEAD` for each slice PR (`Closes #<n>`) before requesting `@lednhatkhanh` review and merge.

--------------------------------------------------------------------------------

*Drafted with Elephant-Goldfish Model (EGM)*
