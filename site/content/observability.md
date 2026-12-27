Vein builds CRI-safe structured logging (`vein.log`) and W3C/OTLP tracing (`vein.trace`) directly into `ServiceRuntime`, with **zero payload logging by default**.

## 1. Child Spans with `in_span` & `in_span_result`

From `examples/tasks-api/app.blood` and `examples/notes-api/app.blood`:

```blood
let items = vein.trace.in_span_result(mut ctx, "tasks.store.list", .Internal) { mut _child =>
    try TaskStore.list(p.subject, done_filter, trace_id)
}?
```

```blood
let created = vein.trace.in_span(mut ctx, "notes.store.create", .Internal) { mut _child =>
    NotesStore.create(input.title, input.body)
}
```

## 2. Outbound Trace & Baggage Propagation (`ClientPropagator`)

From `examples/notes-api/app.blood` — always percent-encode query components with `std.url.push_with_query`:

```blood
pub layer Enricher.Http(endpoint: str): Enricher needs { http.Client, vein.trace.Tracer } {
    fn enrich(ctx: vein.core.Context, query: str) -> str {
        let url: str = ""
        std.url.push_with_query(mut url, endpoint, "q", query, .Percent)
        let req = http.ClientRequest.get(url)
        let res = provide { vein.trace.ClientPropagator(ctx.clone(), ["tenant"]) } {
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

## 3. Structured Logging (`std.Log` + CRI-Safe `Redactor`)

```blood
std.Log.debug("notes.guard.enter", [
    std.log.Field.Str("request_id", ctx.request_id),
    std.log.Field.Str("method", http.method_name(req.method())),
    std.log.Field.Str("path", path),
])
```

Sample redacted flat JSONL `AccessRecord` (`<= 14 KiB`, ECMA-48 CSI/OSC/C1/`U+2028` stripped, RFC 7493 reserved-key guarded):

```json
{"lvl":"INFO","method":"QUERY","route":"/search","status":200,"duration_ms":18.4,"lane":"worker","request_id":"req_01j8f9c2","trace_id":"4bf92f3577b34da6","authorization":"[REDACTED]","query_cache":"hit"}
```

## 4. Production CSPRNG Tracer & Opt-In OTLP (`Tracer.Batch`)

```blood
// Always use CSPRNG IDs in production (Tracer.seeded is test-only; flagged by vein doctor --strict).
let tracer_state = vein.trace.new_prod_tracer_state(export_cfg)?
```

OTLP export is **explicitly opt-in** (`ADR-024`):
- Default `svc.serve()` compiles without `http.Client.Host`, allocates no `SharedBatchProcessor`, spawns no OTLP background task, and warns if ambient `OTEL_EXPORTER_OTLP_ENDPOINT` is set.
- Set `enable_otlp: true` in `ServiceOptions` and call `svc.serve_with_otlp()` to export spans. On shutdown, Stage 5a runs bounded `flush_traces_bounded` (`VEIN_OTLP_SHUTDOWN_TIMEOUT_MS`) while `AsyncDrain` is still live, then Stage 5b flushes and joins `AsyncDrain`.
