# Vein v0.3.0 — Per-Route Body-Limit Isolation, Safe File Downloads, Non-JSON OpenAPI 3.2.0 & SSR/htmx Reference App

*   **Author:** Khanh Le
*   **Status:** Draft
*   **Date:** 2026-12-27
*   **Target Milestone:** `v0.3.0` (scheduled after `v0.2.0` ships; zero changes to `v0.2.0` release scope)

--------------------------------------------------------------------------------

## Overview

Vein `v0.2.0` (`ADR-024`) ships standard-web primitives for URL-encoded forms (`decode_form`), relative redirects (`redirect`), static file serving (`serve_static`), pre-`.Public` CSRF enforcement (`CsrfMode.RequireBrowserOrigin`), unconditional `X-Content-Type-Options: nosniff`, and non-JSON `produced_media_types`. Combined with Blood `v0.0.23` Layer 1 (`pkg/html`, `http.Response.html`, `pkg/sql`), an application can already render HTML pages without adding a template engine or frontend library into `pkg/vein/*`.

Vein `v0.3.0` closes the remaining standards-based HTTP and OpenAPI gaps needed to run server-rendered HTML + htmx applications with bounded binary file uploads and safe user-file downloads while keeping `ADR-024` intact:

1.  **Per-route vs. global `max_body` isolation** so a single bounded binary-upload route (e.g., `PUT /files/{id}` at `5 MiB`) does not silently hit a `1 MiB` transport `413` or force every JSON/form route to inherit a `5 MiB` memory ceiling.
2.  **Safe `download_response` helper** in `vein.http` enforcing `Content-Disposition: attachment` with sanitized RFC 6266/8187 filenames, `application/octet-stream` default, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, and `Cache-Control: private, no-store`.
3.  **OpenAPI `3.2.0` non-JSON schema accuracy** in `vein.core.openapi_json` so `text/html` and `application/octet-stream` requests and responses emit valid OpenAPI `3.2.0` / JSON Schema `2020-12` schemas instead of `$ref` pointers to dummy JSON objects.
4.  **Layer 0 proxy security headers & a standalone Layer 3 SSR + htmx + file upload/download reference app (`examples/files-web/`)** demonstrating Blood `pkg/html`, `pkg/sql`, `vein.auth`, a Layer 3 wrapping `Dispatcher` login-redirect layer (`ADR-014`), htmx wire handling (including `HX-History-Restore-Request`, `HX-Boosted`, symmetric `Vary: HX-Request`, and htmx 2.x `422` configuration), bounded binary `PUT` uploads, and `download_response`.

RFC 7578 `multipart/form-data` parsing is intentionally deferred until upstream Blood ships `CompletedBody.Spooled` / Layer 1 multipart support, keeping all HTTP wire parsers in Layer 1 (`pkg/http`).

## The Problem

Developers and coding agents building a server-rendered web application with bounded file upload and download on Vein `v0.2.0` hit four concrete gaps:

1.  **Global vs. per-route `max_body` coupling (`server.blood`, `routes.blood`, `harness.blood`):** `serve_tcp_core` and `serve_unix_core` pass `ServeConfig.max_body_bytes` (default `1 MiB`) both as Blood's global reactor ceiling (`http.Config { max_body }`) and as `CompiledRoutes.compile`'s `default_max_body` for every route whose `max_body` is `.None`. Declaring a `5 MiB` upload route while keeping `VEIN_MAX_BODY_BYTES=1MiB` risks transport-level `413` rejection at `1 MiB`, whereas raising `VEIN_MAX_BODY_BYTES=5MiB` silently multiplies the buffered-body ceiling across every unannotated JSON and form endpoint. In tests, `vein.test.with_app` hardcodes `1_048_576u64` with no `HarnessConfig.max_body_bytes` knob.
2.  **No safe download helper for user-uploaded files:** Serving user-uploaded bytes back via `serve_static` or a raw `http.Response` risks stored XSS (browsers executing uploaded `.html`/`.svg` files on the app origin), `Content-Disposition` header injection (quotes, semicolons, CR/LF, path separators, Unicode bidi overrides), and shared-cache leakage of private user downloads.
3.  **Invalid OpenAPI `3.2.0` schemas for non-JSON routes (`pkg/vein/core/openapi.blood`):** `write_operation` emits `{"$ref": "#/components/schemas/<output_type>"}` under `text/html` and `application/octet-stream` responses (requiring dummy empty `OutputObject` structs) and emits JSON object `$ref`s under `application/octet-stream` request bodies rather than binary schemas (`{"type": "string", "contentMediaType": "application/octet-stream"}`).
4.  **No compiled reference pattern for SSR + htmx + uploads under `ADR-024`:** Teams have no end-to-end example showing how Layer 0 static security headers (CSP, `X-Frame-Options`, `Referrer-Policy`), Layer 1 `pkg/html` + `http.Response.html` + `pkg/sql`, Layer 2 `vein.http` + `vein.auth`, and a thin Layer 3 htmx/login-redirect `Dispatcher` wrapper compose cleanly—leaving apps exposed to htmx traps (`HX-Boosted` / `HX-History-Restore-Request` returning fragments, missing symmetric `Vary: HX-Request`, htmx 2.x dropping `422` bodies, and `Accept: */*` mis-redirecting API clients).

## Goals

*   **Isolated per-route `max_body` ceilings:** Allow individual `.Worker` routes (such as binary `PUT` uploads) to declare an explicit `max_body` larger than `ServeConfig.max_body_bytes` (bounded by an operator ceiling) without widening the default `1 MiB` limit on unannotated routes, and expose matching `max_body_bytes` control in `vein.test.HarnessConfig`.
*   **Safe user-file downloads (`vein.http.download_response`):** Provide one canonical helper that sanitizes filenames (stripping `/`, `\`, NUL, control bytes, bidi overrides, leading dots, and Windows reserved names), emits RFC 6266 `attachment; filename="..."` + RFC 8187 `filename*=UTF-8''...`, defaults `Content-Type` to `application/octet-stream`, sets `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, and `Cache-Control: private, no-store`, and passes `@tag("fuzz")` security tests.
*   **Accurate OpenAPI `3.2.0` for HTML and binary routes:** Emit `{"type": "string"}` for `text/html`/`text/plain` and `{"type": "string", "contentMediaType": "application/octet-stream"}` (or declared binary MIME type) for binary request/response media types in `vein.core.openapi_json` without breaking JSON `@derive(std.Json)` schemas or existing `examples/*/registry.json` files.
*   **Layer 0 security-header blueprints:** Add browser security header defaults (`Content-Security-Policy`, `X-Frame-Options`, `Referrer-Policy`) and upload size/timeout settings to `templates/production-proxy/` (Caddy, Envoy, nginx).
*   **Compiled Layer 3 SSR + htmx + upload reference app (`examples/files-web/`):** Ship a standalone 5th example built on `pkg/html`, `pkg/sql`, `vein.auth`, vendored `htmx.min.js`, a Layer 3 wrapping `Dispatcher` login-redirect layer, bounded binary `PUT` upload, and `download_response`, wired into `./scripts/check.sh`, `./scripts/regen.sh`, and `vein doctor --strict` with zero dead definitions and zero test-only wrappers.

## Non-Goals

*   **RFC 7578 `multipart/form-data` parsing in `vein.http`:** Deferred until upstream Blood implements `CompletedBody.Spooled` and/or Layer 1 `pkg/http` multipart parsing; Vein keeps HTTP wire parsers in Layer 1 (`ADR-024`).
*   **Large streaming/spooled uploads (`> 10–25 MiB`, `BodyPlan.Spool` / `BodyPlan.Pipe`):** Blocked on upstream Blood's spool runtime lane; large files use direct-to-object-storage presigned URLs in Layer 3.
*   **Vendor-specific `htmx` helpers inside `pkg/vein/http/`:** No `HtmxRequest`, `HX-*` response setters, or `htmx.blood` in Layer 2; apps write ~30–45 lines in Layer 3 over `req.header(...)` and `vein.http.merge_vary_header`.
*   **`vein.http.html_response` or `pkg/html` dependency inside `pkg/vein/*`:** Blood Layer 1 already provides `http.Response.html(status, move doc)` and `finalize_response` already sets `nosniff` (`ADR-022`, `ADR-024`).
*   **`AuthPolicy.unauthenticated_redirect` inside `AuthLayer`:** Keeps `AuthLayer` uniform and error-signaling across all 4 `Dispatcher` hooks (`inline`, `worker`, `sse`, `ws_upgrade`); browser login redirects live in a Layer 3 wrapping `Dispatcher` layer (`ADR-014`).
*   **`BrowserSecurityHeaders` on `ServerOptions` / `.env` CSP configuration:** Static browser security headers stay in Layer 0 (`templates/production-proxy/`) or Layer 3 middleware; no CSP builder DSL.
*   **Streaming downloads (`Outcome.Pull`), cookie flash stores, asset bundlers, image processing, antivirus scanning, S3/GCS SDKs, per-user rate limiting, and background job queues:** Out of scope for `v0.3.0`.

## Open Questions

*   **Phase 0 Check 1 (open — verify before implementation) — Blood `v0.0.23` `http.Config.max_body` vs. `BodyPlan.Worker { max_bytes }`:** Verify empirically on a live `BoundServer` whether `http.Config.max_body` caps `BodyPlan.Worker { max_bytes }` and confirm exact reactor `413` wire behavior on TCP/Unix sockets for chunked transfers.
*   **Phase 0 Check 2 (partially resolved) — `http.TestReq` & `http.TestServer`:** Verified in Blood `v0.0.23` docs that `http.TestReq.body_bytes(move r: TestReq, bytes: [u8]) -> TestReq` and `http.TestServer.new(config: Config = Config {})` exist natively. Still verify empirically in Phase 0 whether `http.TestServer` enforces `BodyPlan.max_bytes` on chunked bodies or whether chunked transport `413` must be verified via `with_live_tcp`.
*   **Resolved — `http.Response.html`:** Verified in Blood `v0.0.23` docs: `pub fn Response.html(status: u16, move body: html.Html) -> Response` sets `text/html; charset=utf-8` directly. No Vein wrapper is needed.
*   **Resolved — `413 Payload Too Large` strategy (Option B, chosen by author):** Add a 14th `vein.core.Error.PayloadTooLarge` variant, map it to HTTP `413` in `problem.blood`, and enforce `!head.chunked && head.content_length > route_eff_max` early in `check_request_head` (leaving Blood's reactor `413` as the backstop for chunked requests).

## Critical User Journeys (CUJs)

### CUJ 1: Mixed JSON + Bounded Binary Upload Service With Isolated `max_body` Limits

*   **Given:** A Vein service configured with default `VEIN_MAX_BODY_BYTES=1MiB` declares `POST /api/items` (`application/json`, `max_body: .None`) and `PUT /files/{id}` (`application/octet-stream`, `.Worker` lane, `max_body: .Some(5 MiB)`).
*   **When:** One client sends a `3 MiB` binary payload to `PUT /files/{id}`, and another client sends a `2 MiB` JSON payload to `POST /api/items`.
*   **Then:** `PUT /files/{id}` succeeds (`201 Created`) and persists the upload; `POST /api/items` is rejected with `413` before entering the handler, proving that declaring a `5 MiB` upload route did not widen the `1 MiB` JSON body cap.

### CUJ 2: Safe Download of User-Uploaded Files (`download_response`)

*   **Given:** A user previously uploaded an SVG or HTML file named `../../evil"\r\n<script>.svg` stored under a CSPRNG file ID in SQLite/disk.
*   **When:** An authenticated user requests `GET /files/{id}/download`, and the handler returns `vein.http.download_response(bytes, original_name)`.
*   **Then:** The server responds `200 OK` with `Content-Type: application/octet-stream`, `Content-Disposition: attachment; filename="evil_script_.svg"; filename*=UTF-8''...` (no path segments, quotes, semicolons, control bytes, or bidi overrides), `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, and `Cache-Control: private, no-store`, preventing inline script execution on the application origin and shared-cache leakage.

### CUJ 3: Server-Rendered HTML + htmx App With Layer 3 Login Redirect & `422` Validation

*   **Given:** `examples/files-web` runs with `vein.auth` (`SessionAuth`), a Layer 3 wrapping `Dispatcher` layer around `AuthLayer` for HTML/htmx login redirects, vendored `htmx.min.js` configured for `422` swaps without `eval` or inline styles, and `pkg/html` views.
*   **When:**
    1. An unauthenticated browser navigates to `GET /` (`Accept: text/html`), an unauthenticated htmx request hits `GET /files` (`HX-Request: true`), and an unauthenticated `curl` client hits `GET /api/files` (`Accept: */*`).
    2. An authenticated user submits an invalid file title via `hx-post` (returning `422` HTML fragment) and then navigates back via browser history (`HX-History-Restore-Request: true`).
*   **Then:**
    1. The browser receives `303 See Other` (`Location: /login`, `Cache-Control: no-store`, `Vary: Accept, HX-Request`), the htmx request receives `200 OK` with `HX-Redirect: /login` (`Cache-Control: no-store`, `Vary: Accept, HX-Request`) while `AuthLayer` still logs `auth.rejected`, and the `curl` client receives RFC 9457 `401 application/problem+json`.
    2. The `422` HTML fragment swaps cleanly into the form target, and both full-page and partial HTML responses carry `Vary: HX-Request` so Back/Forward history restore renders a full document rather than a bare fragment.

### CUJ 4: OpenAPI `3.2.0` Export & Drift Check for HTML and Binary Routes

*   **Given:** `examples/files-web` registers `GET /` (`produced_media_types: ["text/html"]`), `PUT /files/{id}` (`accepted_media_types: ["application/octet-stream"]`), and `GET /files/{id}/download` (`produced_media_types: ["application/octet-stream"]`) in `vein.core.Registry`.
*   **When:** `./scripts/regen.sh` exports `openapi.json` and `./scripts/check.sh` runs `vein openapi --check --json` and `vein doctor --strict`.
*   **Then:** `openapi.json` emits valid OpenAPI `3.2.0` / JSON Schema `2020-12` schemas (`{"type": "string"}` for `text/html`, `{"type": "string", "contentMediaType": "application/octet-stream"}` for binary bodies/responses) without dummy JSON object `$ref`s, zero drift, and zero `vein doctor --strict` errors.

--------------------------------------------------------------------------------

## Technical Plan (Architecture)

### 1. Four-Layer Architecture & Capability Invariants (`ADR-002`, `ADR-022`, `ADR-024`)

Vein `v0.3.0` adds zero workspace packages, zero new package capabilities (`caps`), zero `pkg/html` dependency inside `pkg/vein/*`, and zero SQL/Redis dependencies inside `vein.*`:

```text
+------------------------------------------------------------------------------+
| Layer 0: External Edge Proxy (templates/production-proxy: Caddy/Envoy/nginx) |
|   TLS/H2/H3 · Static browser CSP / X-Frame-Options / Referrer-Policy         |
|   (set-if-absent so Layer 2 download sandbox CSP is never overwritten)       |
|   Upload client body-size & read-timeout alignment                           |
+--------------------------------------+---------------------------------------+
                                       | HTTP/1.1 (local TCP or Unix socket)
                                       v
+------------------------------------------------------------------------------+
| Layer 2: Vein Framework (pkg/vein/*)                                         |
|   vein.core (caps: [], deps: []):                                            |
|     - 14th Error.PayloadTooLarge (413)                                       |
|     - OpenAPI 3.2.0 non-JSON string/binary schemas (HTML + binary PUT/GET)   |
|   vein.http (no pkg/html, no htmx):                                          |
|     - CompiledRoutes.reactor_max_body (isolated per-route vs global ceiling) |
|     - check_request_head early 413 (Content-Length) + dup Content-Type check |
|     - problem.blood 413 RFC 9457 mapping                                     |
|     - sanitize_filename + download_response (attachment + sandbox CSP)       |
|   vein.test (test_deps only):                                                |
|     - HarnessConfig.max_body_bytes + TestServer Config + put_bytes helper    |
+--------------------------------------+---------------------------------------+
                                       | Blood service/layer composition
                                       v
+------------------------------------------------------------------------------+
| Layer 3: Reference App (examples/files-web) + Layer 1 Blood std/pkg/*        |
|   - Blood pkg/html + http.Response.html (text/html; charset=utf-8)           |
|   - Blood pkg/sql (sql.sqlite: users, sessions, file metadata + blobs)       |
|   - Layer 3 htmx.blood (~45 lines): HtmxRequest.is_partial(), symmetric      |
|     Vary: HX-Request via vein.http.merge_vary_header, BrowserAuthRedirect    |
|     wrapping Dispatcher layer around vein.http.AuthLayer                     |
|   - Vendored public/htmx.min.js served via vein.http.serve_static            |
+------------------------------------------------------------------------------+
```

### 2. `vein.core`: 14th `Error.PayloadTooLarge` Variant & Non-JSON OpenAPI `3.2.0`

#### 2.1 `Error.PayloadTooLarge` (`pkg/vein/core/error.blood`, `pkg/vein/http/problem.blood`)
- Add a 14th variant to `vein.core.Error`:
  - `PayloadTooLarge { message: str, max_bytes: Option<u64> = .None }`
  - Constructor: `pub fn payload_too_large(message: str = "request payload exceeds maximum allowed size", max_bytes: Option<u64> = .None) -> Error`
  - `Error.code`: returns `"payload_too_large"`.
  - `Error.message`: returns `message.clone()`.
- Update `vein.http.error_status`: map `.PayloadTooLarge { .. } => 413u16`.
- Update `vein.http.error_to_response`: produces standard RFC 9457 `413 Content Too Large` (`application/problem+json`) with `code: "payload_too_large"`, `request_id`, `trace_id`, and `X-Content-Type-Options: nosniff`.
- Both `check_request_head` (static `route.max_body` breach) and `.Worker` handlers (dynamic per-user or quota checks) share this single error variant.

#### 2.2 Non-JSON Request/Response Schemas in OpenAPI `3.2.0` (`pkg/vein/core/{op,openapi}.blood`)
- **Media-type classification helper (`priv enum MediaKind`):**
  - `.Json`: `"application/json"` or ending in `"+json"`.
  - `.Form`: `"application/x-www-form-urlencoded"`.
  - `.Text`: starting with `"text/"` or `"application/javascript"` / `"application/xml"`.
  - `.Binary`: all other media types (e.g., `"application/octet-stream"`, `"image/*"`, `"application/pdf"`).
- **`OpDef.output_type` validation (`op.blood`):**
  - Preserve full backward compatibility: existing `OpDef`s referencing registered `OutputObject`/`Enum` types remain valid regardless of media type.
  - Allow `op.output_type == ""` (empty string) when `op.kind != .Stream`, `op.http` is `.Some(hb)`, and either `hb.success_status == 204`, `is_redirect_status(hb.success_status)`, or **none** of `hb.produced_media_types` is `.Json`. When any produced media type is `.Json` (or `op.kind == .Stream`), `op.output_type` remains required and must reference a registered `OutputObject`/`Enum`.
- **`requestBody` export (`openapi.blood`):**
  - If `op.input_type` is `.Some(in_t)`: emit `{"$ref": "#/components/schemas/$in_t"}` for `.Json` and `.Form` media types (unchanged), `{"type": "string"}` for `.Text`, and `{"type": "string", "contentMediaType": "<mt>"}` for `.Binary`.
  - If `op.input_type` is `.None` AND `hb.method` is `"POST"`, `"PUT"`, `"PATCH"`, or `"QUERY"` AND `hb.accepted_media_types` contains non-empty `.Binary` or `.Text` media types: emit `requestBody` (`required: true`) with `{"type": "string", "contentMediaType": "<mt>"}` for `.Binary` and `{"type": "string"}` for `.Text`. This lets binary `PUT /files/{id}/content` declare `input_type: .None, accepted_media_types: ["application/octet-stream"]` without creating a fake JSON input struct.
- **`responses.<status>.content` export (`openapi.blood`):**
  - For `.Json` media types: keep `{"$ref": "#/components/schemas/${op.output_type}"}`.
  - For `.Text` media types (`text/html`, `text/plain`, `text/markdown`, etc.): emit `{"type": "string"}`.
  - For `.Binary` media types (`application/octet-stream`, `image/*`, etc.): emit `{"type": "string", "contentMediaType": "<mt>"}`.
- **`413` problem response (`openapi.blood`):**
  - Emit `write_problem_response(mut resw, "413", "Content Too Large")` on operations that accept a request body (non-`GET`/`HEAD`/`OPTIONS`/`DELETE` with `accepted_media_types.len() > 0` and `max_body != .Some(0)`).

### 3. `vein.http` & `vein.test`: Per-Route vs. Global `max_body` Isolation & Early `413`

#### 3.1 Decoupled Reactor Ceiling vs. Per-Route Default (`routes.blood`, `server.blood`)
- Add a compile-time safety cap `pub const MAX_ROUTE_BODY_CEILING: u64 = 67_108_864u64` (`64 MiB`) in `pkg/vein/http/routes.blood` to prevent accidental multi-hundred-MiB buffered routes on Blood `v0.0.23`'s in-memory reactor.
- Store two explicit fields on `CompiledRoutes`:
  - `pub default_max_body: u64` — the server default from `ServeConfig.max_body_bytes` (default `1 MiB`), applied to every route whose `RouteSpec.max_body` is `.None`.
  - `pub reactor_max_body: u64` — computed in `CompiledRoutes.compile` as `max(default_max_body, max_over_routes(eff_max))`.
- Enforce two fail-closed startup invariants in `routes_from_registry` and `CompiledRoutes.compile`:
  1. Reject any route declaring `max_body > MAX_ROUTE_BODY_CEILING` with `InvalidInput` / `RouteConflict.InvalidPattern`.
  2. Reject any `.Inline` route declaring `max_body > default_max_body` — buffered bodies larger than the server default belong strictly on `.Worker` routes so large payload handling never stalls the single-threaded reactor.
- In `serve_tcp_core` and `serve_unix_core` (`pkg/vein/http/server.blood`), pass `http.Config { max_body: compiled.reactor_max_body }` to `BoundServer.bind` / `BoundServer.bind_unix` while every unannotated JSON/form route keeps `BodyPlan.{Buffer,Worker} { max_bytes: .Some(default_max_body) }`.

```text
Client Request
  |
  +--> Blood Reactor (http.Config.max_body = compiled.reactor_max_body, e.g. 5 MiB)
  |      |
  |      +--> Matched Route BodyPlan (JSON route: 1 MiB; PUT /files: 5 MiB)
  |      |
  |      +--> vein.http.check_request_head (PRE-BUFFERING):
  |             1. 405 body check (existing)
  |             2. Duplicate Content-Type header -> 400 RFC 9457 + log + span
  |             3. !head.chunked && head.content_length > route_eff_max
  |                (or unmatched route > default_max_body)
  |                -> 413 PayloadTooLarge RFC 9457 + X-Request-Id + AccessRecord + OTel span
  |             4. Content-Type media-type match -> 400/415 (existing)
  |
  +--> Chunked transfer > route_eff_max: Blood Reactor transport 413 backstop
```

#### 3.2 Early `check_request_head` Checks (`pkg/vein/http/adapter.blood`)
- Before buffering on matched routes, inspect `req.head()`:
  - If `!head.chunked && head.content_length > eff_max` (where `eff_max = r.max_body ?? compiled.default_max_body`): emit `vein.core.payload_too_large("request body exceeds maximum allowed size", .Some(eff_max))` through `error_to_response` + `finalize_response`, record the OTel root span (`http.response.status_code = 413`) and `AccessRecord { status: 413, error_code: "payload_too_large", bytes_in: 0, ... }`, and return `.Reply(move res)`.
  - For unmatched routes (`find_route` is `.None`, excluding `405` already handled) with `!head.chunked && head.content_length > compiled.default_max_body`: reject early with `413 PayloadTooLarge` so unknown URLs do not buffer up to `compiled.reactor_max_body`.
  - On body-validated routes (`QUERY`, `compat_post_fallback`, `POST`/`PUT`/`PATCH` with non-empty `accepted_media_types`), check `collect_header_values(req, "content-type")`: if `len > 1`, fail early with `400 InvalidInput("duplicate_content_type", ...)` to eliminate proxy/server header differentials.

#### 3.3 `vein.test` Parity (`pkg/vein/test/{client,harness}.blood`)
- Add `pub max_body_bytes: u64 = 1_048_576u64` to `HarnessConfig`.
- Update `Client.new(config: http.Config = http.Config {})` to forward `config` into `http.TestServer.new(config)`.
- Update `with_app` to pass `h.config.max_body_bytes` into `CompiledRoutes.compile` and `http.Config { max_body: compiled.reactor_max_body }` into `Client.new(...)`.
- Add `put_bytes(target: str, content_type: str, bytes: [u8]) -> http.TestRes` on `Client` and `App` backed by Blood's `http.TestReq.put(target).header("Content-Type", content_type).body_bytes(bytes)`.

### 4. `vein.http`: Safe File Downloads (`sanitize_filename` & `download_response`)

Placed in `pkg/vein/http/extract.blood` alongside `redirect` and `serve_static`:

- **`pub fn sanitize_filename(raw: str, fallback: str = "download") -> str`:**
  1. Normalize `\` to `/` and take the last non-empty path segment (removing directory traversal and Windows drive letters such as `C:\dir\file`).
  2. Filter out NUL (`0x00`), ASCII controls (`< 0x20`, `0x7f`), quotes (`"`), backslashes (`\`), semicolons (`;`), angle brackets (`<`, `>`), and Unicode bidirectional control code points (`U+202A..=U+202E`, `U+2066..=U+2069`, `U+200E..=U+200F`).
  3. Strip leading dots (`.env`, `..`) and trailing dots/spaces.
  4. Check case-insensitive stem before the first `.` against Windows reserved names (`CON`, `PRN`, `AUX`, `NUL`, `COM1`..`COM9`, `LPT1`..`LPT9`); if matched, fall back to sanitized `fallback`.
  5. Truncate on a valid UTF-8 character boundary to at most `128` bytes; if empty, return sanitized `fallback` (hard default `"download"`).
- **`pub struct DownloadOptions`:**
  - `pub content_type: str = "application/octet-stream"`
  - `pub cache_control: str = "private, no-store"`
  - `pub sandbox_csp: bool = true`
- **`pub fn download_response(move bytes: Vec<u8>, filename: str, options: DownloadOptions = DownloadOptions {}) -> http.Response fails { vein.core.Error }`:**
  1. Validate `options.content_type` (non-empty, contains `/`, zero CR/LF/NUL/control bytes) and `options.cache_control` (zero CR/LF/NUL/control bytes); fail `vein.core.invalid_input` on violation instead of letting `http.Response.with_header` silently drop headers.
  2. Sanitize `filename` via `sanitize_filename(filename, "download")`.
  3. Build ASCII-safe fallback (`ascii_name`: printable ASCII `0x21..=0x7e` excluding `"`, `\`, `;`, `/`, replacing other code points/spaces with `_`, fallback `"download"`) and RFC 8187 `utf8_name` via `std.url.encode_component(safe_name)`.
  4. Return `200 OK` with `body: .Bytes(move bytes)` and headers:
     - `Content-Type: <options.content_type>`
     - `Content-Disposition: attachment; filename="<ascii_name>"; filename*=UTF-8''<utf8_name>`
     - `X-Content-Type-Options: nosniff`
     - `Cache-Control: <options.cache_control>` (if non-empty)
     - `Content-Security-Policy: default-src 'none'; sandbox` (when `options.sandbox_csp == true`)
- **Security invariant:** Documentation and `examples/files-web` explicitly state that `sanitize_filename` is for headers/display only; uploaded blobs are always stored under CSPRNG IDs (never user filenames and never inside `serve_static`'s `public/` directory).

### 5. Layer 0 Proxy Templates (`templates/production-proxy/`)

Update `Caddyfile`, `envoy.yaml`, `nginx.conf`, and `README.md` with:
- Static browser security headers (`X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and an opt-in commented `Content-Security-Policy` template) using **set-if-absent** semantics (e.g., Caddy `header ?Content-Security-Policy ...` / nginx `map` or conditional header / Envoy response-header `APPEND_IF_EXISTS_OR_ADD` vs absent check) so Layer 0 never overwrites `download_response`'s stricter `Content-Security-Policy: default-src 'none'; sandbox`.
- Upload body-size and read-timeout alignment guidance (`VEIN_MAX_BODY_BYTES` + per-route `max_body` vs proxy `request_body.max_size` / `client_max_body_size` / upstream read timeouts).

### 6. Layer 3 Standalone Reference App (`examples/files-web/`)

A compact standalone SSR + htmx + bounded binary upload/download service validating `v0.3.0` end-to-end:

- **Storage (`examples/files-web/store.blood`):** `shareable service FileStore` over `sql.sqlite` storing `users`, `sessions` (hashed tokens via `vein.auth.hash_session_token`), and `files (id TEXT PRIMARY KEY, owner_sub TEXT, display_name TEXT, size_bytes INTEGER, content BLOB, created_at INTEGER)` keyed by CSPRNG hex IDs.
- **Layer 3 htmx & auth redirect (`examples/files-web/htmx.blood`, ~45 lines):**
  - `HtmxRequest.from_request(req)`: reads `HX-Request`, `HX-Boosted`, `HX-History-Restore-Request`; exposes `is_partial() -> bool` (`is_request && !is_boosted && !is_history_restore`).
  - `render_html(status: u16, move doc: html.Html) -> http.Response`: wraps `http.Response.html(status, move doc)` and unconditionally calls `vein.http.merge_vary_header(..., "HX-Request")` on **both** full-page and partial branches so Back/Forward history cache never serves a raw fragment as a document.
  - `BrowserAuthRedirect` wrapping `Dispatcher` layer (`ADR-014`) installed *outside* `vein.http.AuthLayer`: forwards `dispatch_sse` and `on_ws_upgrade` unchanged; on `dispatch_inline` / `dispatch_worker`, catches `vein.core.Error.Unauthenticated` on declared HTML routes only (never `403`, never `/api/*`), emitting:
    - `HX-Request: true` -> `200 OK` + `HX-Redirect: /login` + `Cache-Control: no-store` + `Vary: Accept, HX-Request`
    - Explicit `Accept: text/html` (`q > 0`, never matching `*/*` or `text/*`) on `GET`/`HEAD` -> `303 See Other` + `Location: /login` + `Cache-Control: no-store` + `Vary: Accept, HX-Request`
    - All other clients -> re-fails `vein.core.Error.Unauthenticated` (`401 application/problem+json`).
- **Routes (`examples/files-web/schema.blood` + `app.blood`):**
  - Probes (`/healthz`, `/readyz` via `Registry.add_probes()`)
  - `GET /static/{*path}` (`serve_static` serving `examples/files-web/public/` with vendored `htmx.min.js` + `app.css` + BSD-2-Clause notice — works offline under strict `script-src 'self'`)
  - `GET /login` (`.Public`, `text/html`), `POST /login` (`.Public`, `application/x-www-form-urlencoded`, `CsrfMode.RequireBrowserOrigin`, `303` to `/`), `POST /logout` (`CsrfMode.RequireBrowserOrigin`, `303` to `/login`)
  - `GET /` (cookie-authed, `text/html`, renders full layout with `<meta name="htmx-config" content='{"allowEval":false,"includeIndicatorStyles":false,"responseHandling":[{"code":"204","swap":false},{"code":"[23]..","swap":true},{"code":"422","swap":true},{"code":"[45]..","swap":false,"error":true}]}'>` or partial fragment when `htmx.is_partial()`)
  - `POST /files` (cookie-authed, `application/x-www-form-urlencoded`, `CsrfMode.RequireBrowserOrigin`, creates file metadata entry; returns `422` HTML error fragment on invalid name)
  - `PUT /files/{id}/content` (cookie-authed, `.Worker`, `accepted_media_types: ["application/octet-stream"]`, `max_body: .Some(5_242_880u64)`, `CsrfMode.RequireBrowserOrigin`, persists bounded raw bytes via `FileStore`)
  - `GET /files/{id}/download` (cookie-authed, `.Worker`, `produced_media_types: ["application/octet-stream"]`, returns `vein.http.download_response(bytes, file.display_name)`)
  - `GET /api/files` (cookie-authed, `application/json`, proves JSON routes in a hybrid app keep RFC 9457 `401` and `1 MiB` default `max_body`)

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: Two-Track `v0.3.0` With Isolated `pkg/vein/http/htmx.blood`, Response-Boundary Login Redirects & `BrowserSecurityHeaders`

*   **Pros:** Centralizes `HtmxRequest.is_partial()`, CRLF/path-validated `HX-*` setters, symmetric `Vary: HX-Request`, HTML/htmx login redirects, and set-if-absent site-wide CSP/frame/referrer headers in Layer 2, making CSP directly testable in `vein.test` without a proxy.
*   **Cons:** Enlarges `blood map --sig 'vein.http.*'` for non-HTML services (`ADR-019`), couples a leaf module of `vein.http` to htmx's header contract (`HX-*`), duplicates Layer 0 proxy security headers (`ADR-024`), and adds a response-boundary redirect branch inside `execute_request_compiled`.
*   **Reason for Rejection:** Rejected by author: keep `pkg/vein/http/` strictly standards-based per `ADR-024` and `ADR-019`; htmx wire helpers and login redirects belong in ~45 lines of Layer 3 code (`ADR-014` wrapping `Dispatcher` layer), and static browser security headers belong in Layer 0 (`templates/production-proxy/`).

### Alternative B: Hand-Rolled Bounded `.Worker` RFC 7578 `multipart/form-data` Parser in `vein.http`

*   **Pros:** Enables standard browser `<form enctype="multipart/form-data">` and htmx `hx-encoding="multipart/form-data"` submissions on Blood `v0.0.23` immediately, with zero-copy `(offset, len)` span parsing avoiding 2x parse-copy RAM amplification.
*   **Cons:** Adds ~400–600 lines of security-critical wire-parsing code (boundary scanning, part header limits, RFC 5987 filename decoding, fuzz targets) in Layer 2 that diverges from Vein's pattern of keeping all HTTP wire parsers in Blood Layer 1 (`pkg/http`), risks being superseded once Blood ships `CompletedBody.Spooled` / Layer 1 multipart, and still buffers full bodies in reactor RAM under concurrency.
*   **Reason for Rejection:** Rejected by author: stay aligned with the Blood ecosystem and defer RFC 7578 multipart parsing until upstream Blood implements `CompletedBody.Spooled` / Layer 1 multipart support; use bounded binary `PUT` or Layer 3 presigned object-storage URLs in the meantime.

### Alternative C: Large Streaming/Spooled Uploads (`BodyPlan.Spool` / Raw Socket Hacks) in `v0.3.0`

*   **Pros:** Supports 100+ MiB uploads through the application server without multi-hundred-MiB heap allocations.
*   **Cons:** Blood `v0.0.23` `CompletedBody.Spooled` is an unimplemented placeholder and `BodyPlan.Spool` does not spool yet; bypassing Blood's `Exchange`/`WorkerHandler` via custom raw socket parsing breaks Vein's reactor, tracing, and shutdown invariants (`ADR-003`, `ADR-006`).
*   **Reason for Rejection:** Rejected by author: do not work around unimplemented Blood `v0.0.23` runtime lanes; stay with the Blood ecosystem and use direct-to-object-storage presigned URLs in Layer 3 for large files.

### Alternative D: Direct `HX-Redirect` / `303` Branching Inside `AuthLayer` (`pkg/vein/http/auth.blood`)

*   **Pros:** Handles login redirects directly where authentication fails with a single `AuthPolicy.unauthenticated_redirect` knob.
*   **Cons:** Breaks 4-hook uniformity (`dispatch_sse` returns `SseStart` and `on_ws_upgrade` returns `WsAccept`, neither of which can emit `http.Response`), couples core security in `auth.blood` to htmx conventions, risks mis-redirecting `curl` (`Accept: */*`) and `/api/*` routes, and turns `401` rejections into `status: 200, error_code: ""` in `AccessRecord` unless special-cased.
*   **Reason for Rejection:** Rejected after Goldfish review and author selection of standards-only `vein.http`: keeping `AuthLayer` strictly error-signaling across all 4 hooks and handling browser redirects in a Layer 3 wrapping `Dispatcher` layer (`ADR-014`) avoids vendor coupling and preserves uniform hook contracts.

### Alternative E: `vein.http.html_response` Wrapper Over `pkg/html` & Global `ErrorRenderer` Service

*   **Pros:** Provides a Vein-namespaced HTML response constructor and centralized HTML error rendering across routes.
*   **Cons:** Blood Layer 1 already ships `http.Response.html(status, move doc)` setting `text/html; charset=utf-8`, `finalize_response` already adds `X-Content-Type-Options: nosniff`, and `ADR-022` forbids pulling `(early)` `pkg/html` into `pkg/vein/*`. A global `ErrorRenderer` Blood service cannot re-render form-specific `422` validation fragments with submitted field values and forces HTML wiring onto JSON-only services.
*   **Reason for Rejection:** Rejected during ideation and Goldfish review: violates `ADR-022` and `ADR-024`'s Value-Adding Wrapper Rule.

### Alternative F: `413 Payload Too Large` Without Adding a 14th `vein.core.Error` Variant (Reactor-Only or `status_problem_response`-Only)

*   **Pros:** Reactor-only `413` requires ~15 lines with zero `vein.core.Error` churn; `check_request_head`-only `status_problem_response(413, ...)` gives correlated logs/spans for `Content-Length` requests without breaking exhaustive `match` sites on `vein.core.Error`.
*   **Cons:** Reactor-only `413` bypasses `X-Request-Id`, `AccessRecord`, OTel root spans, and RFC 9457 JSON completely; `status_problem_response`-only leaves `.Worker` handlers unable to fail with `413` for dynamic per-user/storage upload quotas.
*   **Reason for Rejection:** Rejected by author: adding the 14th `vein.core.Error.PayloadTooLarge` variant (permitted pre-`1.0` under `ADR-001`) provides one uniform RFC 9457 `413` contract across `check_request_head`, `.Worker` handlers, `vein.test`, and OpenAPI `3.2.0`.

### Alternative G: Extending `examples/auth-api/` or Package Tests Only Instead of a 5th Standalone Example

*   **Pros:** Avoids adding a 5th binary and `registry.json`/`openapi.json` drift check to `./scripts/check.sh`.
*   **Cons:** Package-tests-only leaves `download_response` with no non-test workspace caller (violating `ADR-019`'s `"only tests use it"` dead-code audit) and leaves Layer 3 `pkg/html` + htmx + `BrowserAuthRedirect` uncompiled. Extending `examples/auth-api/` blurs its focused JSON/form auth scope and forces SSR newcomers to extract patterns from a mixed app.
*   **Reason for Rejection:** Rejected by author: a dedicated standalone `examples/files-web/` app gives both humans and coding agents a clear, copyable SSR + htmx + upload/download reference while providing a real consumer for every `v0.3.0` API.

--------------------------------------------------------------------------------

## Non-Functional Requirements

### Security & Privacy
- **Stored XSS & filename injection defense (`download_response`):** Every download defaults to `application/octet-stream`, `Content-Disposition: attachment` with sanitized ASCII + RFC 8187 `UTF-8''` filenames, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, and `Cache-Control: private, no-store`. Fuzz targets (`@tag("fuzz")`) cover `sanitize_filename` and `download_response` under `./scripts/security-check.sh` (`--asan`, `--ubsan`, VM `--fuzz 100`).
- **Layer 0 header precedence:** `templates/production-proxy/` MUST use set-if-absent header directives for `Content-Security-Policy` so Layer 0 never replaces `download_response`'s stricter sandbox CSP.
- **Storage separation:** `examples/files-web` stores uploaded blobs in SQLite keyed by CSPRNG IDs—never by user filename and never inside `serve_static`'s `public/` directory.
- **Header differential prevention:** `check_request_head` rejects duplicate `Content-Type` headers (`400`) on body-validated routes before buffering.
- **Privacy in logs:** Raw upload bodies and raw unsanitized filenames are never logged; `AccessRecord` records only `bytes_in`, `status`, and low-cardinality `error_code: "payload_too_large"`.

### Performance & Memory Economics
- **Bounded reactor RAM:** `MAX_ROUTE_BODY_CEILING` (`64 MiB`) and the `.Worker`-only rule for `max_body > default_max_body` prevent accidental huge buffered routes or reactor-thread stalls. Unannotated JSON/form routes stay pinned at `ServeConfig.max_body_bytes` (`1 MiB`), and unmatched routes reject `Content-Length > default_max_body` at `check_request_head` with zero body buffering.
- **Concurrency sizing note:** Operators enabling a `5 MiB` buffered `.Worker` route on a `256 MiB` container should size `VEIN_MAX_IN_FLIGHT` and Layer 0 proxy upload limits accordingly (documented in `templates/production-proxy/README.md`).

### Rollout, Compatibility & CI Impact
- **Breaking pre-`1.0` change (`ADR-001`):** Adding `vein.core.Error.PayloadTooLarge` requires updating all exhaustive `match` sites on `vein.core.Error` (`vein.core`, `vein.http`, and any downstream consumer). Zero compatibility shims are added.
- **Schema backward compatibility:** `OpDef.output_type: ""` is opt-in for non-JSON operations; all existing `examples/*/registry.json` files continue decoding cleanly under `@derive(std.Json)`.
- **Zero `v0.2.0` disruption:** This design targets `v0.3.0` only; implementation starts after `v0.2.0` is tagged and released.

### Additional Resources

*   [DECISIONS.md](../DECISIONS.md) — `ADR-001`, `ADR-002`, `ADR-014`, `ADR-019`, `ADR-022`, `ADR-023`, `ADR-024`
*   [PHILOSOPHY.md](../PHILOSOPHY.md) — 7 principles & 10-point pre-change checklist
*   [vein-v020-boundary.md](./vein-v020-boundary.md) — `v0.2.0` four-layer boundary spec

### Future Improvements

*   **Streaming & RFC 7578 `multipart/form-data` uploads:** Revisit once upstream Blood implements `CompletedBody.Spooled` / `BodyPlan.Spool` and/or Layer 1 `pkg/http` multipart parsing.
*   **Streaming file downloads (`Outcome.Pull`):** Add a streaming download helper for multi-hundred-MiB local/proxied downloads when an app CUJ requires downloads larger than `http.FileOptions.max_buffered_bytes`.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

Implementation is organized into five vertical slices (mapping 1:1 to `v0.3.0` GitHub Issues after `v0.2.0` ships). Phase 0 runs first to verify the two remaining Blood `v0.0.23` empirical questions before writing `vein.http` or `vein.test` code.

### Vertical Slice Order

1.  **Phase 0 — Blood `v0.0.23` Empirical Verification (`docs/spike-notes.md`):** Run a temporary scratch test (outside the repo, deleted after verification) proving (a) whether `http.Config.max_body` caps `BodyPlan.Worker { max_bytes }` on live `BoundServer` TCP/Unix listeners and what wire `413` bytes/headers Blood emits for chunked transfers, and (b) whether `http.TestServer.new(http.Config { max_body })` enforces per-route `BodyPlan.max_bytes` on chunked bodies. Record results in `docs/spike-notes.md`.
2.  **Slice 1 — `vein.core` 14th `Error.PayloadTooLarge` Variant & Non-JSON OpenAPI `3.2.0`:** Add `Error.PayloadTooLarge` + `payload_too_large()`, update `problem.blood` (`413`), add non-JSON `MediaKind` classification and optional empty `output_type` for non-JSON operations in `op.blood` / `openapi.blood`, emit `413` responses on body-accepting operations, and regenerate existing `examples/*/openapi.json` via `./scripts/regen.sh`.
3.  **Slice 2 — Isolated Per-Route `max_body`, Early `check_request_head` `413`, `download_response` & `vein.test` Parity:** Add `MAX_ROUTE_BODY_CEILING` (`64 MiB`), `CompiledRoutes.{default_max_body, reactor_max_body}`, `.Worker`-only guard for `max_body > default_max_body`, pre-buffering `413` and duplicate `Content-Type` (`400`) checks in `check_request_head`, `sanitize_filename` + `DownloadOptions` + `download_response` in `extract.blood`, `@tag("fuzz")` security tests, and `vein.test` `HarnessConfig.max_body_bytes` + `Client.new(config)` + `put_bytes`.
4.  **Slice 3 — Layer 0 Proxy Blueprints & `vein-cli` Scaffold Sync:** Add set-if-absent browser security headers and upload size/timeout alignment to `templates/production-proxy/{Caddyfile,envoy.yaml,nginx.conf,README.md}` and keep `cmd/vein-cli/scaffold.blood` + `cli_tests.blood` byte-identical with `Caddyfile`.
5.  **Slice 4 — Standalone Reference App (`examples/files-web/`), CI Integration & Docs Sync:** Build `examples/files-web/`, wire it into `scripts/regen.sh`, `scripts/check.sh`, and `AGENTS.md`, record `ADR-025` in `docs/DECISIONS.md`, and sync docs (`README.md`, `ROADMAP.md`, `PLAN.md`, `skills/vein/SKILL.md`, `cmd/vein-cli/guide.blood`, `site/content/`).

### Target Files to Create/Modify

#### 1. `docs/spike-notes.md` (Modify)
*   **Type / Scope:** Empirical Blood `v0.0.23` verification log (Phase 0).
*   **Proposed Changes:** Append `v0.3.0` Phase 0 findings for `http.Config.max_body` vs `BodyPlan.Worker { max_bytes }` on live `BoundServer`, chunked transport `413` wire behavior, `http.TestServer.new(config)` enforcement, and confirmed `http.Response.html` / `http.TestReq.body_bytes` signatures.

#### 2. `pkg/vein/core/error.blood` & `pkg/vein/core/core_tests.blood` (Modify)
*   **Type / Scope:** Core pure error enum (`caps: []`, `deps: []`) and unit/property tests (Slice 1).
*   **Proposed Changes:**
    *   Add 14th `Error` variant: `PayloadTooLarge { message: str, max_bytes: Option<u64> = .None }` and constructor `pub fn payload_too_large(message: str = "request payload exceeds maximum allowed size", max_bytes: Option<u64> = .None) -> Error`.
    *   Update `Error.code` (`"payload_too_large"`) and `Error.message`.
    *   Add `PayloadTooLarge` round-trip JSON, code, and message assertions in `core_tests.blood` (keeping VM tests within Blood's 64 MiB `--engine vm` byte cap).

#### 3. `pkg/vein/core/op.blood` & `pkg/vein/core/openapi.blood` (Modify)
*   **Type / Scope:** `SchemaIR` validation and pure OpenAPI `3.2.0` emitter (Slice 1).
*   **Proposed Changes:**
    *   Add `priv enum MediaKind { Json, Form, Text, Binary }` classification helper.
    *   In `Registry.validate` (`op.blood`): allow `op.output_type == ""` when `op.kind != .Stream`, `op.http` is `.Some(hb)`, and either `hb.success_status == 204`, `is_redirect_status(hb.success_status)`, or none of `hb.produced_media_types` is `.Json`; keep strict registered `OutputObject`/`Enum` validation whenever any produced media type is `.Json` or `op.kind == .Stream`.
    *   In `write_operation` (`openapi.blood`):
        *   For `requestBody`: support `op.input_type == .None` on body-accepting methods (`POST`/`PUT`/`PATCH`/`QUERY`) when `accepted_media_types` contains `.Binary` (`{"type": "string", "contentMediaType": "<mt>"}`) or `.Text` (`{"type": "string"}`); preserve `$ref` for `.Json`/`.Form` when `input_type` is `.Some`.
        *   For `responses.<status>.content`: emit `{"$ref": "#/components/schemas/${op.output_type}"}` for `.Json`, `{"type": "string"}` for `.Text`, and `{"type": "string", "contentMediaType": "<mt>"}` for `.Binary`.
        *   Emit `write_problem_response(mut resw, "413", "Content Too Large")` on body-accepting operations (`accepted_media_types.len() > 0` and `max_body != .Some(0)`).
    *   Add focused OpenAPI `3.2.0` tests in `core_tests.blood` covering HTML (`output_type: ""`), binary `PUT` (`input_type: .None`), binary `GET`, hybrid JSON+HTML routes, `413` responses, and backward compatibility with existing `EmptyOutput` registries.

#### 4. `pkg/vein/http/problem.blood` (Modify)
*   **Type / Scope:** RFC 9457 error mapping (Slice 1).
*   **Proposed Changes:** Update `error_status` to map `.PayloadTooLarge { .. } => 413u16` and update the doc comment from 13 to 14 `vein.core.Error` variants.

#### 5. `pkg/vein/http/routes.blood` & `pkg/vein/http/server.blood` (Modify)
*   **Type / Scope:** Route compilation and `BoundServer` transport configuration (Slice 2).
*   **Proposed Changes:**
    *   Add `pub const MAX_ROUTE_BODY_CEILING: u64 = 67_108_864u64` (`64 MiB`) and add `pub default_max_body: u64` and `pub reactor_max_body: u64` fields to `CompiledRoutes`.
    *   In `routes_from_registry` and `CompiledRoutes.compile`: reject any route with `max_body > MAX_ROUTE_BODY_CEILING`; reject any `.Inline` route with `max_body > default_max_body`; compute `reactor_max_body = max(default_max_body, max_over_routes(eff_max))` while pinning unannotated routes to `default_max_body`.
    *   In `serve_tcp_core` and `serve_unix_core` (`server.blood`): pass `http.Config { max_body: compiled.reactor_max_body }` to `BoundServer.bind` / `bind_unix`.

#### 6. `pkg/vein/http/adapter.blood` (Modify)
*   **Type / Scope:** Pre-buffering request-head validation and telemetry (Slice 2).
*   **Proposed Changes:**
    *   In `check_request_head`: before body buffering, check `!head.chunked && head.content_length > eff_max` on matched routes (and `!head.chunked && head.content_length > compiled.default_max_body` on unmatched non-`405` routes). On exceedance, emit `vein.core.payload_too_large(..., .Some(limit))` via `error_to_response` + `finalize_response` with correlated `X-Request-Id`, OTel root span (`http.response.status_code = 413`), and `AccessRecord { status: 413, error_code: "payload_too_large", bytes_in: 0, ... }`.
    *   On body-validated routes, check `collect_header_values(req, "content-type")`: if `len > 1`, fail early with `400 InvalidInput("duplicate_content_type", ...)` with correlated telemetry.

#### 7. `pkg/vein/http/extract.blood` (Modify)
*   **Type / Scope:** Standard-web response helpers (Slice 2).
*   **Proposed Changes:**
    *   Add `pub fn sanitize_filename(raw: str, fallback: str = "download") -> str` (path separator splitting, NUL/ASCII control/quote/semicolon/backslash/angle-bracket/Unicode bidi stripping, leading/trailing dot stripping, Windows reserved stem check, 128-byte UTF-8-safe truncation, safe fallback).
    *   Add `pub struct DownloadOptions { pub content_type: str = "application/octet-stream", pub cache_control: str = "private, no-store", pub sandbox_csp: bool = true }`.
    *   Add `pub fn download_response(move bytes: Vec<u8>, filename: str, options: DownloadOptions = DownloadOptions {}) -> http.Response fails { vein.core.Error }` validating `content_type` and `cache_control` against CR/LF/control bytes and emitting `Content-Type`, RFC 6266 + RFC 8187 `Content-Disposition: attachment; filename="..."; filename*=UTF-8''...`, `X-Content-Type-Options: nosniff`, `Cache-Control`, and `Content-Security-Policy: default-src 'none'; sandbox`.

#### 8. `pkg/vein/http/http_tests.blood` & `pkg/vein/http/security_tests.blood` (Modify)
*   **Type / Scope:** Unit, live TCP/Unix, adversarial security, and VM fuzz tests (Slice 2).
*   **Proposed Changes:**
    *   Add tests for `CompiledRoutes.reactor_max_body`, `MAX_ROUTE_BODY_CEILING` rejection, `.Inline` `max_body > default_max_body` rejection, early `check_request_head` `413` + `AccessRecord` + OTel span on matched and unmatched routes, live TCP chunked `413` backstop, duplicate `Content-Type` `400` rejection, and `download_response` header invariants.
    *   Add adversarial security tests and `@tag("fuzz")` tests for `sanitize_filename` and `download_response` (path traversal, CRLF, NUL, quotes, semicolons, Unicode bidi overrides, Windows reserved names, multibyte UTF-8 truncation, invalid `DownloadOptions` headers) so `./scripts/security-check.sh` exercises them under `--asan`, `--ubsan`, and `--fuzz 100`.

#### 9. `pkg/vein/test/client.blood`, `pkg/vein/test/harness.blood` & `pkg/vein/test/test_tests.blood` (Modify)
*   **Type / Scope:** Consumer-only test harness (Slice 2).
*   **Proposed Changes:**
    *   Add `pub max_body_bytes: u64 = 1_048_576u64` to `HarnessConfig`.
    *   Update `Client.new(config: http.Config = http.Config {})` to forward `config` into `http.TestServer.new(config)`.
    *   Update `with_app` to pass `h.config.max_body_bytes` into `CompiledRoutes.compile` and `http.Config { max_body: compiled.reactor_max_body }` into `Client.new`.
    *   Add `put_bytes(target: str, content_type: str, bytes: [u8]) -> http.TestRes` on `Client` and `App` backed by `http.TestReq.body_bytes`.
    *   Add tests in `test_tests.blood` covering `HarnessConfig.max_body_bytes` isolation and non-UTF-8 binary `put_bytes` round-trips.

#### 10. `templates/production-proxy/{Caddyfile,envoy.yaml,nginx.conf,README.md}` & `cmd/vein-cli/{scaffold,cli_tests}.blood` (Modify)
*   **Type / Scope:** Layer 0 reverse-proxy blueprints and `vein new` template sync (Slice 3).
*   **Proposed Changes:**
    *   Add set-if-absent browser security headers (`X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, commented opt-in set-if-absent `Content-Security-Policy` preserving `download_response`'s stricter sandbox CSP) and upload size/read-timeout alignment notes across `Caddyfile`, `envoy.yaml`, `nginx.conf`, and `README.md`.
    *   Sync embedded `Caddyfile` in `cmd/vein-cli/scaffold.blood` so `./scripts/check.sh`'s `diff -u templates/production-proxy/Caddyfile` check passes, and update `cmd/vein-cli/cli_tests.blood` assertions if needed.

#### 11. `examples/files-web/` (Create — 5th Standalone Reference App)
*   **Type / Scope:** Layer 3 SSR + htmx + bounded binary upload/download reference app (Slice 4).
*   **Files to Create:**
    *   `examples/files-web/package.blood`: Declares `html`, `sql`, `sql.sqlite`, `vein.core`, `vein.config`, `vein.log`, `vein.trace`, `vein.http`, `vein.auth`, and `test_deps: [vein.test]` (no new `workspace.blood` grants required since `examples/*`, `html`, and `sql.sqlite` are already covered).
    *   `examples/files-web/schema.blood`: `Registry` (`add_probes()`, HTML routes with `output_type: ""`, `PUT /files/{id}/content` with `input_type: .None, accepted_media_types: ["application/octet-stream"], max_body: .Some(5_242_880u64)`, `GET /files/{id}/download` with `produced_media_types: ["application/octet-stream"]`, `GET /api/files` JSON route) and `routes_from_registry`.
    *   `examples/files-web/store.blood`: `shareable service FileStore` over `sql.sqlite` (`users`, `sessions`, `files` with CSPRNG IDs and bounded `BLOB` storage).
    *   `examples/files-web/htmx.blood`: ~45-line Layer 3 helper (`HtmxRequest.from_request`, `is_partial()`, `render_html` wrapping `http.Response.html` + `vein.http.merge_vary_header(..., "HX-Request")`, and `BrowserAuthRedirect` wrapping `Dispatcher` layer around `AuthLayer` with explicit `text/html` `Accept` check, `HX-Redirect`, `303`, `Cache-Control: no-store`, and `Vary: Accept, HX-Request`).
    *   `examples/files-web/views.blood`: `pkg/html` layouts and partials including `<meta name="htmx-config">` for `422` swaps with `allowEval: false` and `includeIndicatorStyles: false`, inline `422` validation form fragments, and JS binary `PUT` upload script (`public/upload.js`, zero inline scripts under `script-src 'self'`).
    *   `examples/files-web/app.blood` & `examples/files-web/main.blood`: `Dispatcher` routes wired with `ServiceRuntime`, `AuthLayer` (`SessionAuth`), `BrowserAuthRedirect`, `vein.http.decode_form`, `vein.http.redirect`, `vein.http.serve_static`, and `vein.http.download_response`.
    *   `examples/files-web/public/{htmx.min.js,upload.js,app.css,LICENSE-htmx}`: Offline vendored htmx 2.x + BSD-2-Clause notice, upload helper script, and minimal CSS.
    *   `examples/files-web/files_tests.blood`: `vein.test.with_app` and `with_live_tcp` tests verifying CUJ 1–4 (isolated `1 MiB` vs `5 MiB` `max_body`, `413` on oversized JSON & upload, `download_response` sandbox CSP & filename sanitization, browser `303` vs htmx `200 + HX-Redirect` vs `curl` `Accept: */*` `401`, `HX-Boosted` / `HX-History-Restore-Request` full-page rendering, symmetric `Vary: HX-Request`, and `422` HTML fragment validation).
    *   `examples/files-web/registry.json` & `examples/files-web/openapi.json`: Generated via `./scripts/regen.sh` (never hand-edited).

#### 12. Regenerated Artifacts & Scripts (Modify)
*   **Files:** `scripts/regen.sh`, `scripts/check.sh`, `examples/{notes-api,realtime-chat,tasks-api,auth-api}/openapi.json`.
*   **Proposed Changes:**
    *   Add `examples/files-web` build, `--export-registry`, `--export-openapi`, and `vein openapi --check --json` steps to `scripts/regen.sh` and `scripts/check.sh`.
    *   Run `./scripts/regen.sh` to refresh all 5 `examples/*/{registry.json,openapi.json}` artifacts cleanly with the new `413` and non-JSON OpenAPI `3.2.0` output.

#### 13. Governance, CLI Guide & Documentation Sync (Modify)
*   **Files:** `docs/DECISIONS.md` (`ADR-025`), `AGENTS.md`, `ROADMAP.md`, `README.md`, `PLAN.md`, `skills/vein/SKILL.md` (`<= 250` lines), `cmd/vein-cli/guide.blood`, `site/content/{core,http-lanes,openapi,web,security,packages}.md`.
*   **Proposed Changes:**
    *   Record `ADR-025` (`v0.3.0`: 14th `Error.PayloadTooLarge`, decoupled `reactor_max_body` + `MAX_ROUTE_BODY_CEILING`, `download_response`, non-JSON OpenAPI `3.2.0`, deferred RFC 7578 multipart pending Blood `CompletedBody.Spooled`, and Layer 3 SSR/htmx reference boundary).
    *   Register `examples/files-web/{registry.json,openapi.json}` under `AGENTS.md` Generated Files.
    *   Update `README.md`, `ROADMAP.md`, `PLAN.md`, `skills/vein/SKILL.md` (keeping `<= 250` lines), `cmd/vein-cli/guide.blood`, and `site/content/*.md` to document `Error.PayloadTooLarge`, per-route `max_body`, `download_response`, non-JSON OpenAPI `3.2.0`, and `examples/files-web`.

### Verification Plan

*   **Fast Inner Loop:** `./scripts/check.sh fast pkg/vein/core`, `./scripts/check.sh fast pkg/vein/http`, `./scripts/check.sh fast pkg/vein/test`, `./scripts/check.sh fast examples/files-web`.
*   **Artifact Regeneration & Zero Drift:** `./scripts/regen.sh` followed by `./scripts/check.sh` (verifies `fmt-check.sh`, `blood check`, `blood lint` = 0 findings, `blood lint --dead` = 0 dead definitions and 0 unjustified test-only wrappers, full `blood test`, builds of `vein-cli`, all 5 examples, and `site/`, `--export-static` smoke checks, `vein doctor --strict --json`, zero OpenAPI/registry/Caddyfile drift across all 5 examples, and the offline `vein new demo` smoke test).
*   **Security, Sanitizers & Fuzzing:** `./scripts/security-check.sh` (runs `blood test --asan --skip-tag fuzz`, `blood test --ubsan --skip-tag fuzz`, and `blood test --fuzz 100 --tag fuzz pkg/vein/http pkg/vein/log pkg/vein/auth`, exercising `sanitize_filename` and `download_response` fuzz targets).
*   **Live TCP Transport `413` Verification:** Dedicated `vein.test.with_live_tcp` test in `pkg/vein/http/http_tests.blood` and `examples/files-web/files_tests.blood` confirming `3 MiB` binary `PUT` succeeds (`201`) while `2 MiB` JSON `POST` and chunked oversized uploads return `413` on the same server.
*   **Code Review Gate:** Run read-only `vein-reviewer` subagent on `git diff main...HEAD` before opening/merging each PR (`Closes #<n>`).

--------------------------------------------------------------------------------

*Drafted with EGM*
