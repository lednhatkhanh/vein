# Vein v0.3.0 — Blood 0.0.24 Upgrade & Unified Request-Decoding Error Contract

*   **Author:** Khanh Le
*   **Status:** Draft
*   **Date:** 2026-12-27
*   **Linked Milestone / Issues:** `v0.3.0` (issues to be sliced after `Accepted`)

--------------------------------------------------------------------------------

## Overview

Vein `v0.2.0` ships a four-layer web backend framework (`vein.core`, `vein.config`, `vein.log`, `vein.trace`, `vein.http`, `vein.auth`, `vein.test`, `vein-cli`) pinned to Blood `0.0.23`. Two concrete gaps block operators, app authors, and coding agents moving forward from `v0.2.0`:

1.  **Toolchain floor and tracing duplication:** Blood `0.0.24` is now the minimum checkout toolchain pin (`blood` refuses older pins unless `BLOOD_TOOLCHAIN=0.0.23` is forced). Blood `0.0.24` unifies distributed trace identifiers (`TraceId`, `SpanId`, `SpanContext`) under `std.log` across `std.log`, `pkg/otel`, and `pkg/http`, replaces invalid-context sentinels with `Option<otel.TraceContext>`, adds `SpanContext.is_remote: bool`, rejects duplicate W3C `traceparent` headers in `http.RequestMeta.trace`, and tightens borrow/ownership checks.
2.  **Inconsistent, opaque request-decoding errors:** Across HTTP JSON endpoints, RFC 10008 HTTP `QUERY` endpoints, query strings, and HTML forms, Vein returns inconsistent HTTP status codes (`400` vs. `422`), drops field-level error metadata (`FieldViolation`), forces every `QUERY` handler to catch `std.json.Bad` by hand, and mixes `"$.field"` paths in `Violations` examples with flat field names from Blood's decoders.

Vein `v0.3.0` upgrades the workspace to Blood `0.0.24` (removing Vein's trace-context conversion shims and fixing duplicate `traceparent` handling) and establishes one uniform request-decoding error contract across `decode_json<T>`, a new `decode_json_bytes<T>` helper, `decode_query<Q>`, and `decode_form<Q>`. Blood `0.0.24`'s `@derive(std.JsonSchema)` is deferred to `v0.4.0`.

### Domain & Runtime Terms

| Term | Status | Definition |
|---|---|---|
| `FieldViolation` | existing | `vein.core` struct `{ path: str, code: str, message: str }` serialized inside RFC 9457 `application/problem+json` responses under `"errors": [...]`. |
| `Violations` | existing | `vein.core` accumulator (`new`, `push`, `require_non_empty`, `require_max_len`, `is_empty`, `finish`) that converts domain validation checks into a single `422 Unprocessable` error. |
| `ProblemPolicy` | existing | Blood `pkg/http` policy (`Redact` in `Production`, `IncludeDetails` in `Development`/`Test`) controlling whether internal `5xx` details are hidden; `FieldViolation` entries are always serialized, so extractor messages must be safe by construction. |
| `std.json.Bad` | existing (Blood) | Blood JSON decode error `{ at: u64, field: Option<str>, expected: str, found: std.json.Token }`. `Bad.path()` returns only the innermost object field name, not a dotted JSONPath. |
| `decode_json_bytes<T>` | proposed | `vein.http` bytes-level JSON decoder (`[u8] -> T fails { vein.core.Error }`) shared by `decode_json<T>` and RFC 10008 `QUERY` handlers inside `QueryCache.get_or_compute`. |
| `QueryCache` | existing | Pod-local, SipHash-keyed cache for RFC 10008 `QUERY` routes that canonicalizes JSON via `canonicalize_json` unless `Cache-Control: no-transform` or `sensitive: true` bypasses canonicalization. |
| `std.log.SpanContext` | changed (Blood `0.0.24`) | Unified W3C trace context (`trace_id`, `span_id`, `flags`, `is_remote: bool`) shared by `std.log`, `pkg/otel` (`otel.TraceContext { span, trace_state }`), and `pkg/http` (`http.RequestMeta.trace`). |
| `SchemaIR` / `Registry` | existing | `vein.core` pure (`caps: []`, `deps: []`) operation and type registry serialized to `registry.json` and consumed offline by `vein-cli openapi` and `vein map`. |

## The Problem

Developers, operators, and coding agents using Vein `v0.2.0` run into five concrete failures:

1.  **Broken default checkout on Blood `0.0.24`:** Running `blood` commands in the repository fails immediately unless `BLOOD_TOOLCHAIN=0.0.23` is set, and Blood `0.0.24` introduces breaking changes across `pkg/otel`, `std.log`, `pkg/http`, ownership/borrowing rules, and `blood lint --json` (schema v1).
2.  **Redundant trace-context shims and W3C `traceparent` gap:** Vein maintains conversion helpers (`to_log_span_context`, `to_log_span_id`, `from_log_span_context`) and `otel.SpanContext.invalid()` sentinels across five packages (`vein.log`, `vein.trace`, `vein.http`, `vein.auth`, `vein.test`) that Blood `0.0.24` makes obsolete. Meanwhile, `pkg/vein/http/adapter.blood` reads only a single `traceparent` header via `req.header("traceparent")`, accepting duplicate `traceparent` headers that Blood `0.0.24`'s `http.RequestMeta.trace` explicitly rejects.
3.  **Opaque JSON decode failures:** `vein.http.decode_json<T>` discards all `std.json.Bad` fields and returns `"malformed JSON request body"` (`422`, `errors: []`) for every failure—whether the client sent broken JSON syntax, a wrong root type, a missing required field, a wrong field type, or an unrecognized field under `@std.Json(deny_unknown_fields: true)`. Callers and coding agents cannot tell which field failed or whether the wire syntax itself was broken.
4.  **Duplicated `QUERY` decoding boilerplate and `no-transform` gap:** Every `QUERY` handler in `examples/*` calls `std.json.decode_bytes<T>(body_bytes)` directly inside `QueryCache.get_or_compute` and maps `std.json.Bad` by hand because `decode_json<T>` only accepts `http.Request`. When `Cache-Control: no-transform` or `sensitive: true` bypasses `canonicalize_json`, handlers receive raw bytes without shared empty-body or syntax-vs-field classification.
5.  **Inconsistent status codes and `FieldViolation.path` shapes across extractors:** `decode_query<Q>` and `decode_form<Q>` unpack `name` from `http.QueryError.{MissingField, DuplicateField, InvalidField}` and drop it (`fields: []`), returning `422` for `MissingField` but `400` for `InvalidField` and `DuplicateField`. At the same time, `examples/*` pass `"$.title"` to `vein.core.Violations`, whereas Blood's `std.json.Bad.path()`, `decode_query`, and `decode_form` only have flat field names (`"title"`). One endpoint therefore emits inconsistent status codes and incompatible `errors[].path` formats depending on which layer caught the error.

## Goals

*   **Blood `0.0.24` baseline:** Pin Blood `0.0.24` across `workspace.blood`, `package.lock`, `cmd/vein-cli/scaffold.blood`, CI workflows, scripts, and docs; pass `./scripts/check.sh` and `./scripts/security-check.sh` on Blood `0.0.24` with zero lint findings and zero dead definitions.
*   **Unified `std.log.SpanContext` & W3C `traceparent` compliance:** Migrate `vein.log`, `vein.trace`, `vein.http`, `vein.auth/password.blood`, and `vein.test/harness.blood` to `std.log.SpanContext` (`is_remote`) and `Option<otel.TraceContext>`, deleting `to_log_span_context`, `to_log_span_id`, and `otel.SpanContext.invalid()` sentinels, and rejecting duplicate `traceparent` headers in `pkg/vein/http/adapter.blood`.
*   **Shared JSON bytes extractor:** Add `vein.http.decode_json_bytes<T: std.Json>(body: [u8]) -> T fails { vein.core.Error }`, route `decode_json<T>` through it, and replace ad-hoc `std.json.decode_bytes` error catches in all example `QUERY` handlers.
*   **Uniform `400` vs. `422` extractor contract:** Standardize `decode_json`, `decode_json_bytes`, `decode_query`, and `decode_form` so wire/framing/syntax/empty-body/root-type failures return `400 InvalidInput` (`errors: []`), while named field decode failures return `422 Unprocessable` with one sanitized `FieldViolation`.
*   **Safe-by-construction `FieldViolation` output:** Enforce plain field names across extractors and `examples/*`, strip ASCII control bytes, ANSI escape sequences, and `U+2028`/`U+2029` with a `64`-byte UTF-8 char-boundary cap (falling back to `400 invalid_json` if sanitization leaves an empty string), and use closed-vocabulary error codes and static messages so internal Blood types (`bad.expected`), raw user input (`QueryError.InvalidField.detail`), and raw `QUERY` payloads never leak into HTTP responses.
*   **Preserve architectural invariants:** Keep `vein.core` at `caps: []` and `deps: []`, keep `vein-cli` depending solely on `vein.core`, keep `vein.core.Violations` unchanged, and keep `v0.3.0` net-negative or minimal in total code size.

## Non-Goals

*   **`@derive(std.JsonSchema)` adoption or hybrid `TypeKind.JsonSchema` bridge:** Deferred to `v0.4.0` because Blood `0.0.24`'s `std.JsonSchema` emits inline `std.json.Value` trees without `$ref` graphs, `std.Eq`, format/deprecation attributes, or generic/`Box<T>` support; `SchemaIR` remains the single schema representation in `v0.3.0` (`ADR-019`).
*   **Runtime JSON Schema 2020-12 request validation engine:** Rejected; Blood's static `@derive(std.Json)` decoding and `vein.core.Violations` remain the validation stack.
*   **New speculative helpers on `vein.core.Violations`:** No `require_range`, `require_min_len`, or similar helpers without real non-test callers (`ADR-019` / `blood lint --dead`).
*   **Full dotted ancestor JSONPaths for nested JSON structs:** Blocked upstream until Blood extends `std.meta.derive_json`; Vein reports the innermost field name honestly rather than fabricating `"$.<field>"`.
*   **Duplicate-key rejection inside `decode_json` for `POST`/`PUT`/`PATCH`:** Delegated to Blood's `std.json.decode_bytes`; `QueryCache` retains strict duplicate-key rejection via `canonicalize_json`.
*   **Deferred backlog tracks:** `vein.grpc` (`#2`–`#4`), `vein.gql` / `std.meta` (`#5`–`#9`), and optional multi-replica Redis (`#10`).

## Open Questions

*   **Question 1 (Phase 0 spike — `std.json.Bad` empirical matrix on Blood `0.0.24`):** What exact `(bad.field, bad.expected, bad.found)` tuples does Blood `0.0.24`'s `std.json.decode_bytes<T>` return for `@std.Json(deny_unknown_fields: true)` (specifically `bad.found` and `bad.expected`), syntax errors inside a field value (`{"title": "abc`), trailing bytes, and duplicate declared vs. unknown object keys?
*   **Question 2 (Phase 0 spike — Blood `0.0.24` workspace migration inventory):** Which exact call sites across `pkg/vein/*`, `cmd/vein-cli`, `examples/*`, and `site/` hit Blood `0.0.24`'s ownership tightening (`.clone()` from borrowed values, `.view_of_mut()`), `SpanContext.is_remote` equality checks, or `pkg/config` TOML array replacement behavior?

## Critical User Journeys (CUJs)

### CUJ 1: Developer Builds, Tests, and Traces a Service on Blood `0.0.24`

*   **Given**: A checkout of Vein `v0.3.0` (or a new project generated by `vein new demo`) running on Blood `0.0.24` with default `BLOOD_TOOLCHAIN` (no `0.0.23` override).
*   **When**: The developer runs `./scripts/check.sh` and `./scripts/security-check.sh`, and sends an HTTP request carrying (a) a valid W3C `traceparent` header and (b) duplicate `traceparent` headers.
*   **Then**: All workspace packages, examples, `vein-cli`, and `vein-docs` build and pass with zero lint warnings and zero dead definitions; the valid remote `traceparent` propagates `std.log.SpanContext { is_remote: true, .. }` into `ctx.trace`, `vein.log` JSONL, and `vein.trace` child spans (`Sampler.parent_based` remote branch); and the request with duplicate `traceparent` headers starts a fresh root trace instead of trusting either header.

### CUJ 2: Client or Agent Sends Malformed vs. Field-Invalid JSON to `POST` or `QUERY`

*   **Given**: A Vein `v0.3.0` service using `decode_json<T>` on `POST /notes` and `decode_json_bytes<T>` inside `QueryCache.get_or_compute` on `QUERY /notes/search` (both cached and with `Cache-Control: no-transform`), with `@std.Json(deny_unknown_fields: true)` on input DTOs.
*   **When**: A client sends (a) an empty body, truncated JSON inside a field (`{"title": "abc`), or wrong root type (`[]`), (b) a JSON object missing `title`, passing `{"title": 123}`, or including an attacker-crafted unknown key containing ANSI escape sequences and `200` bytes, and (c) an empty-string `title` caught by `vein.core.Violations`.
*   **Then**: Case (a) returns HTTP `400` (`application/problem+json`, `errors` omitted/empty); case (b) returns HTTP `422` with one `FieldViolation` carrying a sanitized plain field name (`<= 64` bytes, zero control/ANSI/`U+2028`/`U+2029` bytes) and a closed-vocabulary code/message containing no internal Blood type names or raw `QUERY` body bytes (or `400 invalid_json` if an unknown key sanitizes to empty); and case (c) returns HTTP `422` with `path: "title"`, matching the exact path convention emitted by case (b).

### CUJ 3: Client Submits Invalid Query-String or HTML Form Fields

*   **Given**: A Vein `v0.3.0` route using `decode_query<Q>` (e.g., `GET /tasks?done=...`) or `decode_form<Q>` (e.g., `POST /login/form`).
*   **When**: A client sends (a) invalid UTF-8 bytes or malformed percent-encoding/query syntax, or (b) a missing required field, duplicate field, or wrong-typed field value (e.g., `done=notabool` or a sensitive password value in an invalid form field).
*   **Then**: Case (a) returns HTTP `400` (`errors` omitted/empty); case (b) returns HTTP `422` with one `FieldViolation` naming the sanitized plain parameter (`<= 64` bytes) and a closed-vocabulary code (`required`, `duplicate_field`, `invalid_type`) and static message that never reflects the raw parameter value or `QueryError.InvalidField.detail`.

## Technical Plan (Architecture)

Vein `v0.3.0` keeps the four-layer boundary (`ADR-024`), `vein.core` purity (`caps: []`, `deps: []`), and single-source `SchemaIR` unchanged. The work splits cleanly into two architectural changes executed in phased order after a Phase 0 verification spike: (1) Blood `0.0.24` toolchain & unified `std.log.SpanContext` migration, and (2) the unified `400`/`422` request-decoding error contract across `vein.http` and `examples/*`.

### 1. Blood `0.0.24` Upgrade & Unified `std.log.SpanContext` Architecture

Blood `0.0.24` merges `TraceId`, `SpanId`, and `SpanContext` into `std.log`, making `otel.TraceContext` a thin wrapper (`{ span: std.log.SpanContext, trace_state: otel.TraceState }`) and moving `otel.Tracer.start_span` to `parent: Option<otel.TraceContext>` (`std.sig:2222-2242`, `pkg.sig:9627-9740`). Because `vein.core.Context` already stores `trace: Option<std.log.SpanContext>` and `parent_span_id: Option<std.log.SpanId>`, `vein.core` needs zero schema or field changes.

```text
Incoming HTTP Request
  |
  v
vein.http/adapter.blood :: req_to_client_headers(req)
  |-- collect_header_values(req, "traceparent")
  |     |-- Ok(vals) if vals.len() == 1  --> copy single traceparent
  |     +-- Err(_) or vals.len() != 1    --> omit traceparent (fresh root trace; tracestate ignored)
  |-- copy tracestate + baggage
  v
vein.trace/context.blood :: apply_incoming_headers(...) -> Option<otel.TraceContext>
  |-- otel.extract_trace_context(headers) -> Option<otel.TraceContext>
  |-- sets ctx.trace_state and ctx.parent_span_id = .Some(parent.span.span_id)
  v
vein.trace/spans.blood :: start_server_span(mut ctx, name, parent: Option<otel.TraceContext>)
  |-- Tracer.start_span(name, .Server, parent) -> otel.Span
  |-- ctx.trace = .Some(span.context.span)        [direct, no conversion]
  |-- ctx.parent_span_id = span.parent_span_id    [Option<std.log.SpanId>, direct]
  v
Downstream spans (in_span, in_span_result, ClientPropagator, vein.auth/password.blood)
  |-- ctx.trace.map(|sc| vein.trace.to_trace_context(sc, ctx.trace_state)) -> Option<otel.TraceContext>
  +-- preserves sc.is_remote for Sampler.parent_based remote vs. local branches
```

**Public & Internal API Changes (Tracing):**

*   **Delete shims in `pkg/vein/trace/context.blood`:** Delete `to_log_span_context` and `to_log_span_id`. Replace `from_log_span_context` with `pub fn to_trace_context(sc: std.log.SpanContext, trace_state: str = "") -> otel.TraceContext`, which wraps `sc` directly (preserving `sc.is_remote`) and parses optional `trace_state` via `otel.parse_tracestate`.
*   **Update `apply_incoming_headers` and `start_server_span`:** Change `apply_incoming_headers` return type and `start_server_span` `parent` parameter from `otel.SpanContext` to `Option<otel.TraceContext>`. Read `span.context.span` and `span.parent_span_id` directly.
*   **Update `vein.trace.Tracer` service and all four layer implementations:** Change `Tracer.start_span(name: str, kind: otel.SpanKind, parent: Option<otel.TraceContext>) -> otel.Span` across:
    1.  `pkg/vein/trace/memory.blood` (`Tracer.Memory`)
    2.  `pkg/vein/trace/otlp.blood` (`Tracer.Batch`)
    3.  `pkg/vein/http/runtime.blood` (`ServiceRuntime` tracing layer)
    4.  `pkg/vein/test/harness.blood` (`Harness.Runtime`)
*   **Update callers & test assertions:**
    *   `pkg/vein/auth/password.blood`: pass `.None` in `hash_password` and `ctx.trace -> to_trace_context` (`.None` when absent) in `verify_optional`.
    *   `pkg/vein/test/assertions.blood`: update `expect_request_id_chain` and `expect_span_tree` to read `span.context.span.trace_id`, `span.context.span.span_id`, and `Option<std.log.SpanId>` `span.parent_span_id`.
    *   `pkg/vein/log/sink.blood` and test suites (`log_tests`, `trace_tests`, `auth_tests`, `core_tests`): account for `std.log.SpanContext.is_remote: bool = false` (included in `Eq`/`Hash`/`Show`).
*   **Duplicate `traceparent` rejection in `pkg/vein/http/adapter.blood`:** Update `req_to_client_headers(req)` to extract `traceparent` via existing `collect_header_values(req, "traceparent")` (`pkg/vein/http/cookies.blood`). Only forward `traceparent` to `ClientHeaders` when `.Ok(vals)` has `vals.len() == 1u64`; on duplicate (`>= 2`) or non-UTF-8 (`.Err(())`), omit `traceparent` so `otel.extract_trace_context` returns `.None` and Vein starts a fresh root trace.
*   **Blood `0.0.24` toolchain, ownership & config notes:** Raise `toolchain` pin in `workspace.blood` and `cmd/vein-cli/scaffold.blood` to `"0.0.24"`, refresh `package.lock` via `blood pkg update`, apply mechanical `0.0.24` ownership fixes (`.clone()` from borrowed values, `.view_of_mut()` for mutable views), and document Blood `0.0.24`'s `pkg/config` TOML array replacement behavior in `vein.config` docs/tests.

### 2. Unified Request-Decoding & `FieldViolation` Error Contract

All four request extractors in `pkg/vein/http/extract.blood` share one rule: **`400 InvalidInput` (`fields: []`)** for broken wire framing/encoding/syntax/empty-body/root-type, and **`422 Unprocessable` (1 sanitized `FieldViolation`)** for named field decode failures.

```mermaid
flowchart TD
    A["HTTP Request or QUERY raw bytes"] --> B{"Extractor"}
    B -->|"decode_json(req)"| C["validate_content_type('application/json') -> 400/415"]
    C --> D["decode_json_bytes(body)"]
    B -->|"decode_json_bytes(bytes)"| D
    D --> E{"body.len() == 0?"}
    E -->|"Yes"| F["400 InvalidInput: empty_body (fields: [])"]
    E -->|"No"| G["std.json.decode_bytes<T>(body)"]
    G -->|"Ok(T)"| H["Return T"]
    G -->|"Bad { field, expected, found }"| I{"field == None OR syntax/framing token?"}
    I -->|"Yes"| J["400 InvalidInput: invalid_json (fields: [])"]
    I -->|"No (named field + semantic token)"| K["sanitize_field_path(field) <= 64B"]
    K -->|"None (empty after strip)"| J
    K -->|"Some(path)"| L["422 Unprocessable + 1 closed-vocab FieldViolation"]
    B -->|"decode_query(req) / decode_form(req)"| M["UTF-8 check (+ Content-Type for form)"]
    M -->|"Invalid UTF-8 / MalformedQuery"| N["400 InvalidInput (fields: [])"]
    M -->|"MissingField / DuplicateField / InvalidField"| O["sanitize_field_path(name) <= 64B"]
    O -->|"None (empty after strip)"| N
    O -->|"Some(path)"| L
```

**Public & Internal API Changes (`pkg/vein/http/extract.blood`):**

1.  **New `pub fn decode_json_bytes<T: std.Json>(body: [u8]) -> T fails { vein.core.Error }`:**
    *   Rejects `body.len() == 0u64` with `vein.core.invalid_input("empty_body", "JSON request body must not be empty")` (`400`).
    *   Calls `std.json.decode_bytes<T>(body)` and maps `std.json.Bad` through a single private `map_json_bad(bad: std.json.Bad) -> vein.core.Error`.
    *   `pub fn decode_json<T: std.Json>(req: http.Request) -> T fails { vein.core.Error }` validates `Content-Type: application/json` (`400`/`415`) and delegates directly to `decode_json_bytes<T>(req.body_bytes())`.
    *   All four example `QUERY` handlers (`notes-api`, `tasks-api`, `auth-api`, `realtime-chat`) replace hand-written `std.json.decode_bytes` catches with `vein.http.decode_json_bytes<T>(body_bytes)?`, covering both cached paths and `Cache-Control: no-transform` / `sensitive: true` paths where `QueryCache` bypasses `canonicalize_json`.
2.  **Token-gated `map_json_bad(bad: std.json.Bad) -> vein.core.Error`:**
    *   `bad.field == .None` -> `400 InvalidInput("invalid_json", "malformed JSON request body")` (covers root syntax errors, trailing bytes, and wrong root types such as `[]` or `null`).
    *   `bad.field == .Some(raw)`:
        *   Syntax/framing tokens (`.End`, `.Other`, `.Comma`, `.Colon`, `.Close`, `.CloseList`) -> `400 InvalidInput("invalid_json", "malformed JSON request body")` so truncated or malformed JSON inside a field value never produces `422`. *(Exact `(found, expected)` tuples for `@std.Json(deny_unknown_fields: true)` and duplicate declared fields are verified in Phase 0 before locking branch order so neither falls into the syntax arm.)*
        *   Sanitize `raw` with `sanitize_field_path(raw)`. If `.None`, return `400 InvalidInput("invalid_json", "malformed JSON request body")`.
        *   Map semantic failures using closed-vocabulary `(code, message)` pairs (never interpolating raw `bad.expected` or request bytes):
            *   `.Missing` -> `("required", "missing required field")`
            *   `deny_unknown_fields` (exact Phase 0 spike signature) -> `("unknown_field", "unknown field is not allowed")`
            *   Duplicate declared field (exact Phase 0 spike signature) -> `("duplicate_field", "duplicate field is not allowed")`
            *   Value token mismatch -> `("invalid_type", "invalid value type (found <label>)")` where `<label>` is one of six static literals: `"string"`, `"number"`, `"boolean"`, `"null"`, `"object"`, `"array"`.
        *   Return `vein.core.unprocessable("invalid_json_field", "request body failed field decoding", [FieldViolation { path, code, message }])`.
3.  **Shared field-path sanitizer `priv fn sanitize_field_path(raw: str) -> Option<str>`:**
    *   Reuses `vein.log.sanitize_str(raw)` (already in `vein.http`'s dependency graph and fuzz-tested for ECMA-48 CSI/OSC, C0/C1/DEL, and `U+2028`/`U+2029`), trims outer whitespace, truncates on a UTF-8 char boundary at `64u64` bytes via `floor_char_boundary`, and trims again.
    *   Returns `.None` if empty after sanitization (causing the caller to return `400` with `fields: []` rather than a blank `FieldViolation.path`).
4.  **Unified `decode_query<Q>` and `decode_form<Q>`:**
    *   Keep non-UTF-8 and `http.QueryError.MalformedQuery` at `400 InvalidInput` (`fields: []`), and wrong `Content-Type` on `decode_form` at `415 UnsupportedMediaType`.
    *   Move `MissingField { name }`, `DuplicateField { name }`, and `InvalidField { name, .. }` to `422 Unprocessable` with one `FieldViolation` produced via `sanitize_field_path(name)` (falling back to `400 InvalidInput` if `name` sanitizes to empty).
    *   Use static `Error.message` strings and closed-vocabulary `FieldViolation` entries:
        *   `MissingField` -> `code: "required"`, `message: "missing required field"`
        *   `DuplicateField` -> `code: "duplicate_field"`, `message: "duplicate field is not allowed"`
        *   `InvalidField` -> `code: "invalid_type"`, `message: "invalid field value"` (explicitly ignoring `http.QueryError.InvalidField.detail` so raw parameter values never reflect into responses).
5.  **Plain `FieldViolation.path` alignment in `examples/*`:**
    *   Update `vein.core.Violations` call sites across `examples/{notes-api,tasks-api,auth-api,realtime-chat}/app.blood` from `"$.title"`, `"$.q"`, `"$.email"`, `"$.password"`, `"$.room"`, `"$.text"` to `"title"`, `"q"`, `"email"`, `"password"`, `"room"`, `"text"`, while keeping `vein.core.Violations` API unchanged (`ADR-019`).
    *   Keep `path_param<T>` unchanged (`400 InvalidInput`, URI route segment semantics).

### 3. Architecture Decision Record & Phased Rollout

Record the next sequential ADR (`ADR-025`, or `ADR-026` if [vein-v030-web-files.md](./vein-v030-web-files.md) lands first) in `docs/DECISIONS.md` capturing: (a) Blood `0.0.24` unified `std.log.SpanContext` / `Option<otel.TraceContext>`, (b) unified `400`/`422` extractor `FieldViolation` contract with `64`-byte sanitized plain field names and closed-vocabulary messages, and (c) deferral of `@derive(std.JsonSchema)` to `v0.4.0`. Execute in three phases:

*   **Phase 0 (Spike):** Empirically verify Blood `0.0.24` `std.json.Bad` tuples and workspace `0.0.24` migration inventory; record findings in `docs/spike-notes.md`.
*   **Phase 1 (Blood `0.0.24` & Tracing):** Bump toolchain pin/lockfile/scaffold, fix `0.0.24` ownership/lint changes, migrate all five packages to `std.log.SpanContext` / `Option<otel.TraceContext>`, delete conversion shims, and reject duplicate `traceparent` in `adapter.blood`.
*   **Phase 2 (Unified Decoding & Docs):** Add `decode_json_bytes<T>`, implement `map_json_bad` + `sanitize_field_path` (`<= 64` bytes), unify `decode_query` / `decode_form` to `422` + `FieldViolation`, update `examples/*` to plain paths and `decode_json_bytes`, add adversarial + fuzz tests, and sync `docs/`, `skills/vein/SKILL.md`, and `site/`.

## Alternatives Considered

### Alternative A: Runtime JSON Schema 2020-12 Request Validator in Vein

*   **Pros**: Could validate arbitrary JSON payloads against OpenAPI `3.2.0` schemas dynamically at runtime, including string formats and numeric bounds without handler code.
*   **Cons**: Duplicates Blood's static `@derive(std.Json)` decoding, forces a second parse/walk on the hot path, introduces a large evaluator surface (regex ReDoS, `$ref` resolution, `oneOf`/`anyOf`/`unevaluatedProperties`), and contradicts `PHILOSOPHY.md` ("build only what Blood lacks").
*   **Reason for Rejection**: Rejected by author: Blood's static `@derive(std.Json)` decoding plus explicit `vein.core.Violations` checks already cover structural and domain validation without runtime schema interpreter overhead.

### Alternative B: Adding Speculative Helpers to `vein.core.Violations`

*   **Pros**: Gives future apps built-in helpers like `require_range`, `require_min_len`, or `require_one_of` out of the box.
*   **Cons**: None of the four repository examples (`notes-api`, `tasks-api`, `auth-api`, `realtime-chat`) call anything beyond `require_non_empty` and `require_max_len`. Shipping uncalled public helpers adds API surface to `blood map --sig 'vein.*'` and triggers `"only tests use it"` findings in `blood lint --dead`.
*   **Reason for Rejection**: Rejected by author: conflicts with `ADR-019` (zero speculative bloat); keep `Violations` unchanged until real non-test handlers repeat a check.

### Alternative C: Replacing `SchemaIR` Wholesale with Blood `0.0.24` `@derive(std.JsonSchema)`

*   **Pros**: Eliminates manual `TypeDef`/`FieldDef` declarations in `schema.blood` files.
*   **Cons**: `std.JsonSchema.json_schema()` emits inline `std.json.Value` trees with no named `#/components/schemas/<Name>` `$ref` graph, `std.json.Value` lacks `std.Eq` (breaking `Registry` round-trip equality tests), Blood `0.0.24` lacks `std.JsonSchemaAttrs` for OpenAPI formats (`uuid`, `date-time`, `byte`) and `doc`/`deprecated`, and generic or `std.Box<T>` recursive types are unsupported.
*   **Reason for Rejection**: Rejected during ideation: drops `$ref` sharing, OpenAPI format fidelity, `InputObject`/`OutputObject` validation, and `Registry` `Eq`.

### Alternative D: Shipping an Additive Hybrid `TypeKind.JsonSchema` Bridge in `v0.3.0`

*   **Pros**: Preserves `SchemaIR` for `$ref`/formatted types while letting plain DTOs register derived JSON Schema strings in `registry.json`, keeping `vein.core` at `caps: []` and `vein-cli` offline.
*   **Cons**: Introduces two parallel schema representations across `vein.core`, `registry.json`, and `vein map`, creating `ADR-019` friction ("one canonical API per task") while Blood `0.0.24`'s `std.JsonSchema` is still an initial cut without `$ref` or schema attributes.
*   **Reason for Rejection**: Rejected by author: defer `@derive(std.JsonSchema)` evaluation to `v0.4.0` so `v0.3.0` stays focused, net-negative in code size, and single-representation.

### Alternative E: Keeping `decode_query` and `decode_form` `InvalidField` / `DuplicateField` at `400`

*   **Pros**: Smaller diff for existing query/form status-code tests from `v0.2.0`.
*   **Cons**: Leaves an arbitrary split where a wrong-typed JSON field returns `422` (`FieldViolation`) while a wrong-typed form/query field returns `400` and a missing form/query field returns `422`.
*   **Reason for Rejection**: Rejected by author: unifying all named field decode failures across JSON, `QUERY`, query strings, and forms to `422` with a sanitized `FieldViolation` gives clients and coding agents one predictable rule.

### Alternative F: Keeping `"$.x"` Prefixes in `examples/*` `Violations` While Extractors Emit Plain Names

*   **Pros**: Avoids updating `Violations` call sites and test assertions in `examples/*`.
*   **Cons**: Causes a single endpoint to emit `"title"` when `decode_json` fails and `"$.title"` when `Violations` fails, creating two incompatible `errors[].path` formats for callers.
*   **Reason for Rejection**: Rejected by author: standardize on plain field names across extractors and `examples/*` so one endpoint always emits one path convention.

### Alternative G: Keeping `adapter.blood` Single-Header `traceparent` Lookup

*   **Pros**: Avoids changing `req_to_client_headers` in `pkg/vein/http/adapter.blood`.
*   **Cons**: Silently accepts duplicate `traceparent` headers that Blood `0.0.24`'s `http.RequestMeta.trace` explicitly rejects per W3C Trace Context.
*   **Reason for Rejection**: Rejected by author: reuse existing `collect_header_values(req, "traceparent")` to align with Blood `0.0.24` and W3C Trace Context.

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Security & Privacy**:
    *   `FieldViolation.path` sanitization strips ECMA-48 CSI/OSC escapes, C0/C1/DEL controls, and `U+2028`/`U+2029` via `vein.log.sanitize_str`, trims whitespace, and caps output at `64` bytes on a UTF-8 char boundary (falling back to `400 invalid_json` if empty), blocking response amplification and terminal/log injection on attacker-controlled `@std.Json(deny_unknown_fields: true)` keys.
    *   All extractor `FieldViolation.message` and `Error.message` strings come from a closed static vocabulary—never interpolating `std.json.Bad.expected`, `http.QueryError.InvalidField.detail`, or raw `QUERY`/form payload bytes—so `ProblemPolicy.Redact` deployments never leak internal Blood type names or echo sensitive user input (such as passwords or `QUERY` predicates).
    *   Duplicate or non-UTF-8 `traceparent` headers are dropped fail-closed in `adapter.blood` so untrusted header smuggling cannot hijack trace correlation.
*   **Performance & Latency**:
    *   Zero additional allocations or parsing passes on valid requests: `decode_json_bytes<T>` invokes `std.json.decode_bytes<T>` once, and `sanitize_field_path` runs only on the error path.
    *   Removing `to_log_span_context` / `to_log_span_id` and `TraceId`/`SpanId` reconstruction removes per-span conversion work on the tracing hot path.
*   **Rollout & Rollback**:
    *   Pre-alpha breaking release (`ADR-001`, zero back-compat shims): callers upgrading from `v0.2.0` must bump to Blood `0.0.24`, update custom `vein.trace.Tracer` layers to `Option<otel.TraceContext>`, and expect `400` on JSON syntax errors and `422` with plain-name `FieldViolation` on named JSON/query/form decode failures.
    *   Phased PR delivery (`Phase 0` spike -> `Phase 1` `0.0.24` + tracing -> `Phase 2` decoding + docs), each gated by `./scripts/check.sh` and `./scripts/security-check.sh`.

--------------------------------------------------------------------------------

### Additional Resources

*   [docs/PHILOSOPHY.md](../PHILOSOPHY.md) — 7 core principles and 10-point pre-change gate.
*   [docs/DECISIONS.md](../DECISIONS.md) — `ADR-001`–`ADR-024` (to be extended with `ADR-025` or `ADR-026`).
*   [docs/designs/vein-v020-boundary.md](./vein-v020-boundary.md) — Preceding `v0.2.0` boundary spec.
*   [ROADMAP.md](../../ROADMAP.md) — Milestone tracker and deferred backlog (`#2`–`#10`).
*   Blood `0.0.24` toolchain migration bundle (`UPGRADE.md`, `to-0.0.24.blood`, `std.sig`, `pkg.sig`).

### Future Improvements

*   **`@derive(std.JsonSchema)` integration (`v0.4.0`)**: Revisit once Blood adds named `$ref` composition, `std.Eq` on `std.json.Value`, or schema format/doc attributes so Vein can replace (rather than duplicate) `SchemaIR`.
*   **Full dotted JSONPaths on nested decode failures**: Adopt automatically once Blood extends `std.meta.derive_json` so `std.json.Bad.path()` returns ancestor paths instead of only the innermost field name.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

All changes execute in three sequential phases (`Phase 0` spike -> `Phase 1` Blood `0.0.24` & tracing -> `Phase 2` unified decoding contract, examples, security tests & docs). Each phase maps 1:1 to a vertical-slice GitHub Issue and PR after this spec reaches `Accepted`.

### Target Files to Create/Modify

#### Phase 0 — Empirical Blood `0.0.24` & `std.json.Bad` Verification Spike

##### 1. `docs/spike-notes.md` (Modify)

*   **Type / Scope**: Empirical Blood toolchain reference documentation.
*   **Proposed Changes**: Record empirical Blood `0.0.24` findings from temporary scratchpad checks (outside the source tree): (a) exact `(bad.field, bad.expected, bad.found)` tuples returned by `std.json.decode_bytes<T>` for root syntax error, root wrong type (`[]`/`null`), truncated syntax inside a field (`{"title": "abc`), missing required field, wrong value type, `@std.Json(deny_unknown_fields: true)`, trailing bytes, and duplicate declared vs. unknown keys; (b) `blood rewrite --to 0.0.24` dry-run and compiler inventory of ownership (`.clone()`, `.view_of_mut()`), `SpanContext.is_remote`, and `pkg/config` TOML array hits across the workspace.

#### Phase 1 — Blood `0.0.24` Toolchain Upgrade & Unified `std.log.SpanContext` Migration

##### 2. `workspace.blood` and `package.lock` (Modify)

*   **Type / Scope**: Workspace manifest and dependency lockfile.
*   **Proposed Changes**: Raise `toolchain` pin from `"0.0.23"` to `"0.0.24"` in `workspace.blood` and regenerate `package.lock` via `blood pkg update` (preserving deduplicated transitive `grants` and unchanged package `caps` ceilings).

##### 3. `.github/actions/setup-blood/action.yml`, `.github/ISSUE_TEMPLATE/bug.yml`, `scripts/check.sh`, and `scripts/fmt-check.sh` (Modify)

*   **Type / Scope**: CI action, issue template, and verification scripts.
*   **Proposed Changes**: Bump pinned Blood toolchain default from `0.0.23` to `0.0.24` in `.github/actions/setup-blood/action.yml` and `.github/ISSUE_TEMPLATE/bug.yml`; update `0.0.23` comments/checks in `scripts/check.sh` and `scripts/fmt-check.sh` (preserving `blood lint` / `blood lint --dead` gates and checking whether `blood fmt` remains unshipped in `0.0.24`).

##### 4. `cmd/vein-cli/scaffold.blood` and `cmd/vein-cli/cli_tests.blood` (Modify)

*   **Type / Scope**: CLI project scaffolder and unit tests.
*   **Proposed Changes**: Update generated `workspace.blood` toolchain pin in `scaffold.blood` from `"0.0.23"` to `"0.0.24"` and update matching scaffold assertions in `cli_tests.blood` so offline `vein new demo` smoke checks pass natively on `0.0.24`.

##### 5. `pkg/vein/trace/context.blood`, `pkg/vein/trace/spans.blood`, `pkg/vein/trace/memory.blood`, `pkg/vein/trace/otlp.blood`, and `pkg/vein/trace/trace_tests.blood` (Modify)

*   **Type / Scope**: Tracing library package and unit tests.
*   **Proposed Changes**:
    *   `context.blood`: Delete `to_log_span_context` and `to_log_span_id`; replace `from_log_span_context` with `pub fn to_trace_context(sc: std.log.SpanContext, trace_state: str = "") -> otel.TraceContext` (wrapping `sc` directly so `sc.is_remote` is preserved); change `apply_incoming_headers` return type to `Option<otel.TraceContext>` setting `ctx.parent_span_id = .Some(parent.span.span_id)`.
    *   `spans.blood`: Change `start_server_span` `parent` parameter to `Option<otel.TraceContext>`, assign `ctx.trace = .Some(span.context.span)` and `ctx.parent_span_id = span.parent_span_id`; update `in_span`, `in_span_result`, `child_context_for_span`, `inject_http`, and `ClientPropagator` to build `Option<otel.TraceContext>` via `to_trace_context` (removing all `otel.SpanContext.invalid()` sentinels).
    *   `memory.blood` and `otlp.blood`: Update `Tracer` service signature and `Tracer.Memory` / `Tracer.Batch` implementations to `fn start_span(name: str, kind: otel.SpanKind, parent: Option<otel.TraceContext>) -> otel.Span`.
    *   `trace_tests.blood`: Replace bridge/invalid-sentinel tests with `to_trace_context` (`is_remote` preservation), `Option<otel.TraceContext>` `.None`/`.Some` parenting, and `Sampler.parent_based` remote vs. local branch assertions.

##### 6. `pkg/vein/log/sink.blood` and `pkg/vein/log/log_tests.blood` (Modify)

*   **Type / Scope**: Structured logging package and tests.
*   **Proposed Changes**: Update `std.log.SpanContext` constructors and equality checks for Blood `0.0.24`'s `is_remote: bool = false` field (and apply any mechanical `0.0.24` ownership fixes).

##### 7. `pkg/vein/http/adapter.blood`, `pkg/vein/http/runtime.blood`, and `pkg/vein/http/http_tests.blood` (Modify)

*   **Type / Scope**: HTTP runtime adapter, `ServiceRuntime` layer, and HTTP tests.
*   **Proposed Changes**:
    *   `adapter.blood`: Update `req_to_client_headers(req)` to read `traceparent` via existing `collect_header_values(req, "traceparent")` (`pkg/vein/http/cookies.blood`), copying `traceparent` into `ClientHeaders` only when `.Ok(vals)` has `vals.len() == 1u64` (dropping duplicate `>= 2` or non-UTF-8 `traceparent` headers fail-closed so Vein starts a fresh root trace); pass `Option<otel.TraceContext>` from `apply_incoming_headers` directly into `start_server_span`.
    *   `runtime.blood`: Update `ServiceRuntime`'s `vein.trace.Tracer` layer `start_span` signature to `parent: Option<otel.TraceContext>`.
    *   `http_tests.blood`: Add regression tests verifying single valid `traceparent` sets `is_remote: true` while duplicate or non-UTF-8 `traceparent` headers start a fresh root trace and ignore `tracestate`.

##### 8. `pkg/vein/auth/password.blood`, `pkg/vein/auth/session.blood`, and `pkg/vein/auth/auth_tests.blood` (Modify)

*   **Type / Scope**: Quarantined opt-in authentication package and tests.
*   **Proposed Changes**: Update `password.blood` (`hash_password` passes `.None`; `verify_optional` maps `ctx.trace` via `vein.trace.to_trace_context` or `.None`), update `session.blood` `0.0.23` doc comments to `0.0.24`, and update `auth_tests.blood` (`parent_span_id` comparisons against `Option<std.log.SpanId>` and `SpanData.context.span`).

##### 9. `pkg/vein/test/harness.blood`, `pkg/vein/test/assertions.blood`, and `pkg/vein/test/test_tests.blood` (Modify)

*   **Type / Scope**: Testing harness library and self-tests.
*   **Proposed Changes**: Update `Harness.Runtime` `start_span` signature to `parent: Option<otel.TraceContext>`; update `expect_request_id_chain` and `expect_span_tree` in `assertions.blood` to read `span.context.span.trace_id`, `span.context.span.span_id`, and `Option<std.log.SpanId>` `span.parent_span_id`; apply any `0.0.24` ownership fixes in `test_tests.blood`.

##### 10. `pkg/vein/config/config_tests.blood` (Modify)

*   **Type / Scope**: Configuration package tests.
*   **Proposed Changes**: Add or verify coverage documenting Blood `0.0.24`'s `pkg/config` TOML array replacement semantics alongside any mechanical `0.0.24` ownership updates.

##### 11. Workspace `0.0.24` Ownership Fixes (`pkg/vein/*`, `cmd/vein-cli/*`, `examples/*`, `site/*.blood`) (Modify)

*   **Type / Scope**: Mechanical Blood `0.0.24` compiler compatibility updates (exact file list finalized from Phase 0 spike).
*   **Proposed Changes**: Apply `.clone()` on owning fields moved out of borrowed values and `.view_of_mut()` on mutable slice writes flagged by Blood `0.0.24` across remaining files (including `site/home_view.blood`, `site/layout.blood`, `site/pages.blood`, `site/benchmarks_view.blood`, where displayed toolchain strings also bump `0.0.23` -> `0.0.24`).

#### Phase 2 — Unified `400`/`422` Request-Decoding Contract, Examples, Security Tests & Docs Sync

##### 12. `pkg/vein/http/extract.blood` (Modify)

*   **Type / Scope**: HTTP request extractors (`vein.http`).
*   **Proposed Changes**:
    *   Add `pub fn decode_json_bytes<T: std.Json>(body: [u8]) -> T fails { vein.core.Error }`: reject empty body (`400 empty_body`, `fields: []`), call `std.json.decode_bytes<T>(body)`, and map `std.json.Bad` via private `map_json_bad`.
    *   Update `decode_json<T>(req)` to validate `Content-Type: application/json` and delegate directly to `decode_json_bytes<T>(req.body_bytes())`.
    *   Add private `sanitize_field_path(raw: str) -> Option<str>` reusing `vein.log.sanitize_str(raw)`, trimming whitespace, truncating at `64u64` bytes via `floor_char_boundary`, trimming again, and returning `.None` if empty.
    *   Add private `map_json_bad(bad: std.json.Bad) -> vein.core.Error` implementing the token-gated `400` vs. `422` classification and closed-vocabulary `(code, message)` mapping locked with Phase 0 spike tuples (never interpolating `bad.expected` or raw body bytes).
    *   Update `decode_query<Q>` and `decode_form<Q>` so `MissingField`, `DuplicateField`, and `InvalidField` return `422 Unprocessable` with one `FieldViolation` whose `path` comes from `sanitize_field_path(name)` (falling back to `400 InvalidInput` if empty) and whose `code`/`message` use closed-vocabulary static strings (ignoring `http.QueryError.InvalidField.detail`). Keep non-UTF-8 and `MalformedQuery` at `400` (`fields: []`) and wrong form `Content-Type` at `415`. Leave `path_param<T>` unchanged.

##### 13. `pkg/vein/http/http_tests.blood` and `pkg/vein/http/security_tests.blood` (Modify)

*   **Type / Scope**: HTTP unit tests, adversarial security suite, and VM fuzzers.
*   **Proposed Changes**:
    *   `http_tests.blood`: Update existing extractor assertions for the `400`/`422` split and plain `FieldViolation.path`; add matrix tests covering `decode_json` and `decode_json_bytes` (empty body `400`, malformed root syntax `400`, truncated syntax inside a field `400`, wrong root type `400`, trailing bytes `400`, missing field `422` `required`, wrong field type `422` `invalid_type`, `deny_unknown_fields` `422` `unknown_field`, duplicate declared field `422` `duplicate_field`, `QUERY` `no-transform` bypass), plus `decode_query` and `decode_form` (`422` with `FieldViolation` for missing/duplicate/invalid, `400` for non-UTF-8/malformed).
    *   `security_tests.blood`: Add adversarial tests verifying (a) `deny_unknown_fields` with `> 64`-byte multi-byte UTF-8, ANSI CSI/OSC, C0/C1/DEL, and `U+2028`/`U+2029` keys truncates safely to `<= 64` bytes with zero control/escape sequences (and falls back to `400` when empty after stripping); (b) `ProblemPolicy.Redact` responses never contain internal Blood type names (`bad.expected`), raw form/query input (`InvalidField.detail`), or raw `QUERY` payload substrings; and (c) `@tag("fuzz")` test verifying `decode_json_bytes` + `sanitize_field_path` is crash-free, valid UTF-8, `<= 64` bytes, and control-free on arbitrary bytes.

##### 14. `pkg/vein/core/core_tests.blood` (Modify)

*   **Type / Scope**: Core package unit tests (`vein.core` library API itself stays unchanged).
*   **Proposed Changes**: Update `FieldViolation` test fixtures (`"$.title"`, `"$.q"`, `"$.body"`) to plain field names (`"title"`, `"q"`, `"body"`) so all workspace tests reflect the canonical path convention.

##### 15. `examples/notes-api/`, `examples/tasks-api/`, `examples/auth-api/`, and `examples/realtime-chat/` (`app.blood` and `*_tests.blood`) (Modify)

*   **Type / Scope**: All four vertical-slice example apps and their integration tests.
*   **Proposed Changes**:
    *   Replace manual `std.json.decode_bytes` error catches in every `QUERY` handler (`notes-api`, `tasks-api`, `auth-api`, `realtime-chat`) with `vein.http.decode_json_bytes<T>(body_bytes)?`.
    *   Update all `vein.core.Violations` calls from `"$.title"`, `"$.q"`, `"$.email"`, `"$.password"`, `"$.room"`, `"$.text"` to plain field names (`"title"`, `"q"`, `"email"`, `"password"`, `"room"`, `"text"`).
    *   Update example tests to assert the unified `400`/`422` status codes and plain `FieldViolation.path` values.

##### 16. `cmd/vein-cli/guide.blood` (Modify)

*   **Type / Scope**: Built-in CLI agent reference guide.
*   **Proposed Changes**: Update the `"middleware"` / extractor guide entry to document `decode_json_bytes<T>` alongside `decode_json<T>`, `decode_query<Q>`, and `decode_form<Q>`, and update `0.0.23` references to `0.0.24`.

##### 17. Documentation & Site Sync (`docs/`, `skills/`, `site/`, Root Docs) (Modify)

*   **Type / Scope**: Governance docs, ADRs, agent skill, and static docs site.
*   **Proposed Changes**:
    *   `docs/DECISIONS.md`: Append the next sequential ADR (`ADR-025`, or `ADR-026` if [vein-v030-web-files.md](./vein-v030-web-files.md) lands first) recording Blood `0.0.24` unified `std.log.SpanContext`, the `400`/`422` extractor `FieldViolation` contract, and deferral of `@derive(std.JsonSchema)` to `v0.4.0`.
    *   `docs/designs/README.md`: Register this spec in the index table and update its lifecycle status (`Draft` -> `Accepted` -> `Implemented`).
    *   `AGENTS.md`, `README.md`, `PLAN.md`, `ROADMAP.md`, `docs/PHILOSOPHY.md`, `docs/benchmarks.md`, `skills/vein/SKILL.md` (`<= 250` lines): Update Blood toolchain version (`0.0.23` -> `0.0.24`), document `decode_json_bytes<T>` and unified `400`/`422` extractor behavior, and document `to_trace_context` / `Option<otel.TraceContext>`.
    *   `site/content/{index,quickstart,core,http-lanes,web,security,packages,guides,benchmarks,upgrading}.md`: Update Blood `0.0.24` references, update the `web.md` extractor status-code table (`400` vs. `422` + `FieldViolation`), replace `"$.title"` snippets in `core.md` and `quickstart.md` with `"title"`, and add a `v0.2.0 -> v0.3.0` migration section in `upgrading.md`.

##### 18. Generated Example Artifacts (Verify / Regenerate via `./scripts/regen.sh`, Never Hand-Edit)

*   **Type / Scope**: Generated `registry.json` and `openapi.json` across `examples/{notes-api,realtime-chat,tasks-api,auth-api}/`.
*   **Proposed Changes**: Run `./scripts/regen.sh` after Phase 1 and Phase 2 to confirm zero schema/OpenAPI drift under Blood `0.0.24`.

### Verification Plan

*   **Fast Inner Loop (per package during development)**:
    *   `./scripts/check.sh fast pkg/vein/core`
    *   `./scripts/check.sh fast pkg/vein/log`
    *   `./scripts/check.sh fast pkg/vein/trace`
    *   `./scripts/check.sh fast pkg/vein/http`
    *   `./scripts/check.sh fast pkg/vein/auth`
    *   `./scripts/check.sh fast pkg/vein/test`
    *   `./scripts/check.sh fast cmd/vein-cli`
*   **Artifact Regeneration & Drift Check**:
    *   `./scripts/regen.sh` followed by clean `git diff` on generated `registry.json` and `openapi.json` files (or committed regenerated outputs if Blood `0.0.24` changes deterministic formatting).
*   **Full Finish Gate (CI-enforced, default Blood `0.0.24` with no `BLOOD_TOOLCHAIN` override)**:
    *   `./scripts/check.sh` — must exit `0`: passes `fmt-check.sh`, `blood check`, `blood lint` (0 findings), `blood lint --dead` (0 dead definitions and 0 new test-only public APIs), full `blood test` across all packages/examples/`site`, builds `vein-cli`, `notes-api`, `realtime-chat`, `tasks-api`, `auth-api`, and `vein-docs` (`--export-static` smoke check), passes `vein doctor --strict`, passes zero OpenAPI/registry/Caddyfile drift checks, and passes offline `vein new demo` scaffold smoke test on `0.0.24`.
*   **Security, Sanitizer & Fuzz Gate (CI-enforced)**:
    *   `./scripts/security-check.sh` — must exit `0`: runs `--asan`, `--ubsan`, and VM `--fuzz` on `pkg/vein/http` (including the new `decode_json_bytes` / `sanitize_field_path` fuzzer), `pkg/vein/log`, and `pkg/vein/auth`.
*   **Fresh-Context Diff Review**:
    *   Run `vein-reviewer` on `git diff main...HEAD` for each phase PR before requesting `@lednhatkhanh` review and merge.

--------------------------------------------------------------------------------

*Drafted with EGM*
