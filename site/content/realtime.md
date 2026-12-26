Vein ships first-class **Server-Sent Events** and **RFC 6455 WebSockets** inside `vein.http` (`ADR-017`), wired directly into `ServerLifecycle` shutdown draining, `ProxyAuth`, and zero-payload summary telemetry.

## Server-Sent Events (`OpKind.Stream`)

- Accepts both **`GET`** and RFC 10008 **`QUERY`** returning `text/event-stream`.
- Forwards **`Last-Event-ID`** for stream resumption.
- Uses `SseStart`, `sse_json_frame`, and Blood's `http.SseHub.MemoryWithKey(sip_key, http.SseHubConfig {})`.
- Automatically calls `unsubscribe_all` via `on_close` when clients disconnect.
- Bounded per-subscriber queues prevent slow-client starvation.
- Exports OpenAPI `3.2.0` `itemSchema` and emits zero-payload `sse.close` summary telemetry.

```blood
fn stream_events(req: Request) -> SseStart needs { http.SseHub } {
    let since = req.header("Last-Event-ID")
    SseStart.subscribe("room:main", since, on_close: unsubscribe_all)
}
```

## RFC 6455 WebSockets (`OpKind.BidiStream`)

- **Inline-only `101` upgrade:** `BodyPlan.Discard`; worker-lane WebSocket routes return `501`.
- **Mandatory non-wildcard `Origin` allowlist:** `WsOptions.allowed_origins` rejects `["*"]` to defend against CSWSH (`403` on disallowed origin).
- **Strict wire checks:** client frame masking (`1002`), fragment/message size caps (`1009`), UTF-8 validation (`1007`), Ping/Pong/idle timeouts, and bounded `max_ws_connections` (`503` + `Retry-After`).
- **Fan-out & teardown:** refcounted `WsSender` (`sender.share()` into `WsHub.join` + `hub.leave_all(info.conn_id)` in `on_ws_close`) backed by HashDoS-safe `std.SecureMap.with_key(sip_key)`.
- **Graceful drain:** `ServerLifecycle` sends **`1001 Going Away`** to connected clients during shutdown.
- **OpenAPI `3.2.0`:** exports `101` response and emits zero-payload `ws.close` telemetry.

## Reference App

See [`examples/realtime-chat`](https://github.com/lednhatkhanh/vein/tree/main/examples/realtime-chat) for live SSE (`GET` + `QUERY`), WebSocket `WsHub` broadcast, and `SIGTERM` `1001` drain tests.
