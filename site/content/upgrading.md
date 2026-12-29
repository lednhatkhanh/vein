> **Pre-alpha — do not use in production.** Both **Vein** and **Blood (`v0.0.26`)** are pre-alpha and moving fast. Breaking changes can happen at any time with zero backwards-compatibility shims.

Vein `v0.3.0` upgrades to **Blood `0.0.26`**, shrinks `vein.trace` to 3 capabilities, unifies HTTP header/JSON/query/form decoding with zero raw header echo, enforces pre-buffering `413 Content Too Large`, makes `OpDef.output_type` symmetric (`Option<str>`), hardens Layer 0 reverse-proxy templates, and prunes unused pre-alpha surfaces.

## What's New in `v0.3.0`

- **Blood `0.0.26` toolchain & idioms** — upgraded lockfile, stdlib primitives (`std.text.ascii_lower`, `Bytes.push_u64_be`/`push_u16_be`, `std.json.encode_pretty`), and Blood `0.0.26` syntax across the entire repository.
- **3-cap `vein.trace`** — splitting OTLP HTTP transport into `pkg/vein/http` (`otel.http`) shrinks `vein.trace` to `[.Clock, .Random, .Env]` and moves `ClientPropagator`, `inject_trace_headers`, and `sanitize_url_credentials` to `vein.http`.
- **Fail-closed header checks & unified decoding** — multi-header parsing (`traceparent`, `tracestate`, `baggage`, `Origin`, WS upgrade, `Authorization`, `ProxyAuth`, `Content-Type`, multi-`Accept`), `vein.http.decode_json_bytes<T>`, plain `Violations` paths (replacing `"$.*"`), `400`/`422`/`406` parity, and zero raw header/key/value echo.
- **Pre-buffering `413 Content Too Large`** — rejects oversized `Content-Length` before buffering via `Exchange.check_head` with RFC 9457 `413 payload_too_large`, `X-Request-Id`, `AccessRecord (bytes_in: 0)`, root span size attributes, and `HarnessConfig.max_body_bytes` for tests.
- **Symmetric `OpDef.output_type: Option<str> = .None`** — `204 No Content` and bodyless `3xx` redirects omit OpenAPI `content` cleanly instead of requiring placeholder structs like `EmptyOutput`.
- **Hardened Layer 0 proxies & `vein doctor --strict`** — 1 MiB body caps in Caddy/nginx, header-stripping fixes in nginx/Envoy, and expanded `vein doctor --strict` bans for unaudited crypto, TLS, QUIC, and native `pkg/http` TLS APIs.
- **Pre-alpha pruning** — removed unused `Context.deadline_ns` and `vein new --preset <git-url>` (dropping `.Process` from `vein-cli`).

## Breaking Changes: Before & After (`v0.2.0` → `v0.3.0`)

| Area | Before (`v0.2.0`) | Now (`v0.3.0`) |
|---|---|---|
| Toolchain & grants | `toolchain: "0.0.23"`, `vein.trace` 8 caps | `toolchain: "0.0.26"`, `vein.trace` 3 caps `[.Clock, .Env, .Random]`, standalone `Grant { via: ["vein.http", "otel.http"], ... }` |
| String sanitizer | `vein.log.sanitize_str` | `vein.core.sanitize_str` (pure `caps: []`; strips Unicode bidi controls and bare `ESC`) |
| ASCII lowercase helper | `vein.http.ascii_lower_byte` | `std.text.ascii_lower` |
| Outbound trace propagation | `vein.trace.{ClientPropagator, inject_http, sanitize_url_credentials}` | `vein.http.{ClientPropagator, inject_trace_headers, sanitize_url_credentials}` |
| Span status, shims & dropped metric | `otel.SpanStatus { code, description }` struct; `dropped_spans_total`; `to_log_span_context`/`to_log_span_id`/`from_log_span_context` | `otel.SpanStatus` enum (`.Unset \| .Ok \| .Error(str)`); use `proc.stats().dropped`; shims removed |
| OTLP export helpers & compression | Public `vein.trace` OTLP export helpers; gzip default | Internal to `vein.http` (`ServiceRuntime.serve_with_otlp`); `.Identity` default (`OTEL_EXPORTER_OTLP_COMPRESSION=gzip` to opt in) |
| `OpDef.output_type` | `output_type: str` (required placeholder structs on `204`/`303`) | `output_type: Option<str> = .None` (`.Some("Type")` for body-bearing ops; `.None` for `204`/bodyless redirects) |
| Validation & JSON decoding | `"$.field"` `Violations` paths; raw `std.json.decode_bytes` | Plain `"field"` paths; `vein.http.decode_json_bytes<T>` with unified `400`/`422` mapping |
| `Context` | `ctx.deadline_ns: u64` | Removed (unused) |
| `vein new --preset` | `minimal \| production-proxy \| <git-url>` | `minimal \| production-proxy` only (`vein-cli` drops `.Process`) |
| `Copy`-enum `as_str` | `as_str() -> str` | **Unchanged** (passes Blood `0.0.26` lexicon lint with 0 warnings) |

## Step-by-Step Migration Checklist (`v0.2.0` → `v0.3.0`)

### 1. Upgrade to Blood `0.0.26` & Update `package.blood`

Pin `toolchain: "0.0.26"`, update Vein tags to `v0.3.0`, narrow `vein.trace` to `[.Clock, .Env, .Random]`, and add the `otel.http` grant on standalone packages:

```blood
Package {
    toolchain: "0.0.26"
    // ...
    deps: [
        Dep { name: "otel", source: .Blood, caps: [.Clock, .Env, .Random] }
        Dep { name: "vein.trace", source: .Git { url: "https://github.com/lednhatkhanh/vein.git", tag: "v0.3.0", path: "pkg/vein/trace" }, caps: [.Clock, .Env, .Random] }
        Dep { name: "vein.http", source: .Git { url: "https://github.com/lednhatkhanh/vein.git", tag: "v0.3.0", path: "pkg/vein/http" }, caps: [.Clock, .Random, .Env, .Net, .Fs, .Process, .Stdio, .Scheduler] }
    ]
    grants: [
        Grant { via: ["vein.http", "otel.http"], caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio] }
    ]
}
```

### 2. Update Moved Tracing, Sanitizer & Helper Symbols

```blood
// Before (v0.2.0)
let clean = vein.log.sanitize_str(raw)
let res = provide { vein.trace.ClientPropagator(ctx.clone(), ["tenant"]) } {
    try http.Client.execute(req)
}

// After (v0.3.0)
let clean = vein.core.sanitize_str(raw)
let res = provide { vein.http.ClientPropagator(ctx.clone(), ["tenant"]) } {
    try http.Client.execute(req)
}
```

If you construct `otel.SpanStatus` directly, update call sites to Blood `0.0.26`'s enum variants (`.Unset`, `.Ok`, `.Error(msg)`), and read dropped batch spans via `proc.stats().dropped`. If your OTLP collector requires gzip payloads, set `OTEL_EXPORTER_OTLP_COMPRESSION=gzip` explicitly.

### 3. Update `OpDef.output_type` & Regenerate `openapi.json`

Wrap body-bearing `output_type` strings in `.Some(...)` and use `.None` (default) for `204 No Content` and bodyless `3xx` redirects:

```blood
reg.add_op(vein.core.OpDef {
    name: "create_task",
    kind: .Mutation,
    doc: "Create a task",
    input_type: .Some("CreateTaskInput"),
    output_type: .Some("Task"),
    http: .Some(vein.core.HttpBinding { method: "POST", path: "/tasks", lane: .Worker, success_status: 201u16 }),
})
reg.add_op(vein.core.OpDef {
    name: "delete_task",
    kind: .Mutation,
    doc: "Delete a task",
    // output_type defaults to .None for 204 No Content
    http: .Some(vein.core.HttpBinding { method: "DELETE", path: "/tasks/{id}", lane: .Worker, success_status: 204u16, produced_media_types: [] }),
})
```

### 4. Switch `Violations` Paths & Byte JSON Decoding

Replace `"$.field"` paths with plain `"field"` paths so `Violations`, `decode_json<T>`, `decode_query<Q>`, and `decode_form<Q>` emit consistent field names, and use `vein.http.decode_json_bytes<T>(raw_body)` inside `QueryCache` callbacks and SSE `QUERY` handlers:

```blood
let input = vein.http.decode_json_bytes<SearchInput>(raw_body)?
let v = vein.core.Violations.new()
v.require_non_empty("title", input.title)
v.finish("empty_title", "title must not be empty")?
```

### 5. Verify Your Upgrade

```sh
blood check && blood lint && blood test
vein openapi --check --json
vein doctor --strict --json
```

---

## Previous Release Highlights (`v0.2.0`)

Upgrading from `v0.1.x`? First adopt `v0.2.0`'s standard-web extractors (`path_param<T>`, `decode_query<Q>`, `decode_form<Q>`, `redirect`, `serve_static`), `routes_from_registry` + `Registry.add_probes()`, pod-local `QueryCache.new(sip_key, svc.query_cache_config())`, explicit opt-in `svc.serve_with_otlp()`, `vein.config.env_secret`, and schema-less `vein.auth` (`SessionResolver`, `mint_session_token`, `verify_optional`, split `JwtSigningKey`/`JwtVerifyKey`), then apply the `v0.3.0` checklist above.
