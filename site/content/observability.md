Vein builds structured CRI-safe logging and W3C/OTLP distributed tracing directly into `ServiceRuntime` with zero payload logging by default.

## CRI-Safe Structured Logging (`vein.log`)

- **Flat JSONL (`<= 14 KiB`):** Guaranteed single-line Kubernetes CRI compliance via `std.json.Writer` and RFC 7493 reserved-key guarding.
- **`PrettyDev`:** Human-friendly local console formatter toggled via `VEIN_LOG` / `BLOOD_LOG`.
- **Priority-drop `AsyncSink` / `AsyncDrain`:** Bounded async buffer actively pumped by `ServiceRuntime`, shedding lower-priority records under backpressure rather than stalling request workers.
- **`Redactor`:** Strips ECMA-48 CSI/OSC escape sequences (without swallowing trailing UTF-8), C0/C1 controls, and `U+2028`/`U+2029`; redacts sensitive keys; omits `QUERY`, SSE, and WebSocket payload bodies by default.
- **`AccessRecord`:** Automatically demotes `2xx` probe traffic (`/healthz`, `/readyz`).

Example redacted access record:

```json
{"lvl":"INFO","method":"QUERY","route":"/search","status":200,"duration_ms":18.4,"lane":"worker","request_id":"req_01j8f9c2","trace_id":"4bf92f3577b34da6","authorization":"[REDACTED]","query_cache":"hit"}
```

## W3C Tracing & OTLP Export (`vein.trace`)

- **`RequestIdPolicy`:** Validates inbound `X-Request-Id` (printable ASCII, `<= 128` bytes), minting fresh CSPRNG IDs on reject.
- **W3C Context:** Parses and propagates `traceparent`, `tracestate`, and allowlisted `otel.Baggage`.
- **Production CSPRNG IDs:** Use `vein.trace.new_prod_tracer_state()` (`Tracer.seeded` is test-only and flagged by `vein doctor --strict`).
- **`Tracer.BatchWithProbes`:** Unsamples probe spans while keeping bounded batching for application spans.
- **Outbound propagation:** Always use `ClientPropagator` / `send_traced` so downstream HTTP calls preserve `X-Request-Id` and `traceparent`.
- **Ordered shutdown flush:** `flush_traces_and_logs` drains OTLP spans first, then `AsyncDrain` logs.
