When something slows down in production, you want one `request_id` and `trace_id` connecting your HTTP logs, database calls, and outbound requests — **without** accidentally logging passwords, cookies, or request bodies. Vein wires redacted structured logging and W3C tracing into `ServiceRuntime`, with **OTLP export strictly opt-in**.

## 1. Structured Logging (Zero Payload Leaks)

In development (`VEIN_ENV=development`), Vein emits human-readable pretty logs. In production (`VEIN_ENV=production`), it switches to flat, redacted JSONL (`<= 14 KiB` per line) via an async background writer so logging never stalls request handlers.

- **Control & bidi characters stripped** (`vein.core.sanitize_str`) so untrusted headers can't forge log lines, inject terminal escapes, or spoof text direction.
- **Secret keys redacted** automatically (`authorization`, `cookie`, tokens, secrets).
- **Bodies omitted by default** — `QUERY`, SSE, and WebSocket payloads are never logged.
- **Health probe noise reduced** — `2xx` `/healthz` and `/readyz` checks are demoted out of `INFO` logs.
- **Error attribution** — `4xx` and `5xx` responses record `vein.error.code` on the root span, and OTLP export failures emit structured `error_kind` / `retryable` / `http_status` fields.

Add structured fields from any handler with `std.Log`:

```blood
std.Log.debug("notes.guard.enter", [
    std.log.Field.Str("request_id", ctx.request_id),
    std.log.Field.Str("method", http.method_name(req.method())),
    std.log.Field.Str("path", path),
])
```

Example production access log:

```json
{"lvl":"INFO","method":"QUERY","route":"/search","status":200,"duration_ms":18.4,"lane":"worker","request_id":"req_01j8f9c2","trace_id":"4bf92f3577b34da6","authorization":"[REDACTED]","query_cache":"hit"}
```

## 2. Create Child Spans (`in_span` & `in_span_result`)

Wrap database calls or business logic in named spans using `ctx` — Vein links them to the incoming W3C `traceparent` automatically:

```blood
// For fallible operations returning Result / fails:
let items = vein.trace.in_span_result(mut ctx, "tasks.store.list", .Internal) { mut _child =>
    try TaskStore.list(p.subject, done_filter)
}?

// For infallible operations:
let created = vein.trace.in_span(mut ctx, "notes.store.create", .Internal) { mut _child =>
    NotesStore.create(input.title, input.body)
}
```

## 3. Propagate Traces to Outbound HTTP Calls (`vein.http.ClientPropagator`)

`vein.trace` stays narrow at **3 capabilities (`Clock, Random, Env`)** — all HTTP client propagation and OTLP HTTP transport live in `vein.http`. Wrap outgoing `http.Client.execute` calls with `vein.http.ClientPropagator` (or call `vein.http.inject_trace_headers` directly, and scrub credentials with `vein.http.sanitize_url_credentials`) so downstream services inherit `X-Request-Id`, `traceparent`, `tracestate`, and your allowlisted W3C `baggage` keys. Always percent-encode query parameters with `std.url.push_with_query`:

```blood
pub layer Enricher.Http(endpoint: str): Enricher needs { http.Client, vein.trace.Tracer } {
    fn enrich(ctx: vein.core.Context, query: str) -> str {
        let url: str = ""
        std.url.push_with_query(mut url, endpoint, "q", query, .Percent)
        let req = http.ClientRequest.get(url)
        let res = provide { vein.http.ClientPropagator(ctx.clone(), ["tenant"]) } {
            try http.Client.execute(req)
        }
        match res {
            .Ok(r) => match try r.text() {
                .Ok(txt) => txt,
                .Err(_) => "invalid_utf8",
            },
            .Err(_) => "",
        }
    }
}
```

Use `otel.SpanStatus` directly when setting custom span statuses, and `otel.Locality` (`span.parent_locality`) when inspecting whether a parent span is `.Unknown`, `.Local`, or `.Remote`. When constructing an OTel resource from environment variables, `vein.trace.build_resource_from_env(service_name)` merges `OTEL_RESOURCE_ATTRIBUTES` and replaces Blood `0.0.30`'s default `"unknown_service"` attribute with your explicit `service_name`.

## 4. Enable Opt-In OTLP Export

OTLP export is **explicitly opt-in** and runs over Blood's `otel.http` inside `vein.http`:

- **Default (`enable_otlp: false`):** `svc.serve()` compiles without `http.Client.Host`, spawns no background exporter task, and logs a warning if `OTEL_EXPORTER_OTLP_ENDPOINT` happens to be set in the environment.
- **Opt-in (`enable_otlp: true`):** set `enable_otlp: true` in `ServiceOptions`, provide `tls.Disabled` and `http.Client.Host`, and call `svc.serve_with_otlp()`. Compression defaults to `.Identity` (uncompressed protobuf over HTTP); set `OTEL_EXPORTER_OTLP_COMPRESSION=gzip` if your collector expects gzip. Steady-state exports retain upstream retry/backoff bounded to `otlp_shutdown_timeout_ms / 2`, while Stage 5a shutdown uses the full `otlp_shutdown_timeout_ms` budget with zero retries. Plaintext `http://` collector endpoints (localhost or local sidecar) are required — `ServiceRuntime.init` fails fast (exit `2` via `exit_on_startup`) if an `https://` OTLP endpoint is configured under `tls.Disabled`:

```blood
let svc = match vein.http.ServiceRuntime.init(vein.http.ServiceOptions {
    name: "my-api",
    registry: .Some(api_registry()),
    enable_otlp: true,
})? {
    .Run(s) => s,
    .Exported => return 0u8,
}
defer svc.release()
provide {
    tls.Disabled,
    http.Client.Host,
    vein.http.ServiceRuntime.Runtime(svc),
    http.SseHub.None,
    ApiDispatcher,
} {
    svc.serve_with_otlp()
}
```

Configure the collector URL and shutdown flush budget via environment variables:

```sh
export OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318
export VEIN_OTLP_SHUTDOWN_TIMEOUT_MS=3000
```

> **Production tracer tip:** Always use CSPRNG trace IDs in production (`ServiceRuntime` does this by default). If you construct a tracer manually, call `vein.trace.new_prod_tracer_state(export_cfg)?` — deterministic seeded tracers are for tests only and are flagged by `vein doctor --strict`.
