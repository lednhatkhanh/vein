`vein.http` separates pure/low-latency work from blocking or CPU-heavy work using two explicit execution lanes backed by `CompiledRoutes` (`http.MethodSet`).

## Dual-Lane Execution Model

- **`Inline` lane (`http.Exchange`):** Runs directly on the HTTP reactor for probes (`/healthz`, `/readyz`), static responses, SSE streams, and RFC 6455 WebSocket upgrades. Zero worker-pool hop.
- **`Worker` lane (`shareable http.WorkerHandler`):** Dispatched onto `http.WorkerPool` guarded by `http.OffloadGate`. When saturated, Vein fails fast with **`503 Service Unavailable`** and `Retry-After` rather than queuing unbounded memory.

## Zero-Closure `ServiceRuntime`

`vein.http.ServiceRuntime.{init, Runtime, serve, serve_with_port_notify, release}` wires:

1. Built-in `--export-registry` and `--export-openapi` CLI modes.
2. `ServeConfig.from_runtime` forwarding every `.env` / `VEIN_HOST` / CORS / propagation knob.
3. TCP or `BoundServer.bind_unix` binding.
4. Actively pumped `AsyncDrain` background log task.
5. Optional OTLP trace export loop when `OTEL_EXPORTER_OTLP_ENDPOINT` is configured.
6. Deterministic handle teardown and ordered shutdown flush.

## Built-In 5-Stage Graceful Shutdown (`ADR-006`, `ADR-017`)

Owned by `shareable service ServerLifecycle` (with signal masking before worker spawn):

1. **Flip readiness:** `/readyz` immediately transitions to `503`.
2. **Pre-stop delay:** Optional `pre_stop_ms` for load-balancer propagation.
3. **HTTP & SSE drain:** `BoundServer` stops accepting and drains in-flight requests up to `drain_ms`.
4. **WebSocket drain:** Sends RFC 6455 `1001 Going Away` close frames and releases `WsSender`/`WsHub` handles.
5. **Cleanup & flush:** Removes Unix `.sock` cleanly, then runs ordered `on_shutdown` flush (OTLP spans first, then `AsyncDrain` logs).

## Typed Request Helpers & Probes

- `probe_routes()` and `dispatch_probe(route_id)` provide opt-in `/healthz` and `/readyz`.
- `decode_json<T>(req)` enforces `Content-Type` on `POST`/`PUT`/`PATCH`.
- `path_str` / `path_u64` and `query_str` / `query_u64` / `query_bool` decode typed params with `400`/`422` errors.
- `classify_route_id` distinguishes `Primary` from `PostFallback` routes.
