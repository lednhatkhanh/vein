Live dashboards, chat rooms, and streaming AI responses shouldn't require bolting on a separate realtime server. Vein builds **Server-Sent Events (SSE)** and **RFC 6455 WebSockets** straight into `vein.http`, wired directly into `AuthLayer`, `nosniff`, and graceful `1001 Going Away` shutdown draining.

## SSE vs WebSockets: Which Should I Pick?

| Need | Use | Why |
|---|---|---|
| One-way server → client updates (feeds, progress, AI streams) | **SSE (`GET` or `QUERY`)** | Works through standard HTTP proxies, supports `Last-Event-ID`, and accepts JSON filters via `QUERY` |
| Two-way interactive messaging (chat, collab, games) | **WebSocket (RFC 6455)** | Full-duplex framing with explicit `Origin` allowlists, Ping/Pong, and `WsHub` room fan-out |

## 1. Declare SSE & WebSocket Routes

```blood
vein.http.RouteSpec {
    id: ROUTE_SSE_GET,
    method: .Get,
    path: "/events/feed",
    lane: .Inline,
    body_plan: .Discard,
    sse: .Some(vein.http.SseOptions { heartbeat_ms: 0u64 }),
},
vein.http.RouteSpec {
    id: ROUTE_SSE_QUERY,
    method: .Query,
    path: "/events/feed",
    lane: .Inline,
    body_plan: .Buffer {},
    accepted_media_types: ["application/json"],
    sse: .Some(vein.http.SseOptions { heartbeat_ms: 0u64 }),
},
vein.http.RouteSpec {
    id: ROUTE_WS_CHAT,
    method: .Get,
    path: "/ws/chat",
    lane: .Inline,
    body_plan: .Discard,
    ws: .Some(vein.http.WsOptions {
        allowed_origins: ["https://chat.example"], // explicit list — never "*"
        subprotocols: ["vein.chat.v1"],
        ping_interval_ms: 0u64,
        idle_timeout_ms: 0u64,
    }),
}
```

> **Inline lane required:** WebSocket upgrades must declare `lane: .Inline` and `body_plan: .Discard` (worker-lane upgrades return `501`). `allowed_origins` must list exact origins — wildcards are rejected to prevent cross-site WebSocket hijacking.

## 2. Stream SSE Events (`dispatch_sse` & `SseHub`)

```blood
fn dispatch_sse(route_id: u32, mut _ctx: vein.core.Context, mut req: http.Request, sse: vein.http.SseRequest) -> vein.http.SseStart fails { vein.core.Error } {
    match route_id {
        ROUTE_SSE_GET => {
            let lid = sse.last_event_id ?? "0"
            vein.http.SseStart {}
                .with_topic("general")
                .with_frame(vein.http.sse_json_frame<ChatMessage>("welcome", lid, ChatMessage { room: "general", text: "connected" }))
        },
        ROUTE_SSE_QUERY => {
            let filter = try { std.json.decode_bytes<FeedFilterInput>(req.body_bytes())? } catch {
                std.json.Bad { .. } => fail vein.core.unprocessable("invalid_filter", "expected JSON object with room"),
            }
            let room = if filter.room.trim().is_empty() { "general" } else { filter.room.trim() }
            vein.http.SseStart {}
                .with_topic(room)
                .with_frame(vein.http.sse_json_frame<ChatMessage>("welcome", "q0", ChatMessage { room, text: "subscribed" }))
        },
        _ => fail vein.core.not_found("sse_route", std.text.show(route_id)),
    }
}
```

Fan out a single event to both SSE subscribers and WebSocket rooms:

```blood
priv fn fanout_message(hub: vein.http.WsHub, msg: ChatMessage) needs { http.SseHub } {
    let encoded = std.json.encode<ChatMessage>(msg)
    let _ = vein.http.publish_sse(msg.room, vein.http.sse_frame("message", "", encoded))
    let _ = hub.broadcast_text(msg.room, encoded)
}
```

## 3. Manage WebSocket Rooms (`WsHub`)

```blood
fn on_ws_upgrade(_route_id: u32, mut _ctx: vein.core.Context, mut _req: http.Request, info: vein.http.WsUpgradeInfo) -> vein.http.WsAccept fails { vein.core.Error } {
    vein.http.WsAccept { subprotocol: info.selected_subprotocol.clone(), session_tag: "general" }
}
fn on_ws_open(route_id: u32, _ctx: vein.core.Context, _info: vein.http.WsSessionInfo, sender: vein.http.WsSender) {
    if route_id == ROUTE_WS_CHAT {
        if (try hub.join("general", sender.share())).is_err() {
            let _ = sender.close(1013u16, "try_again_later")
        }
    }
}
fn on_ws_close(_route_id: u32, _ctx: vein.core.Context, info: vein.http.WsSessionInfo) {
    hub.leave_all(info.conn_id)
}
```

Vein handles protocol invariants automatically: client masking (`1002`), fragment size caps (`1009`), invalid UTF-8 (`1007`), `X-Content-Type-Options: nosniff` on both `200` SSE and `101` WS responses, and zero-payload `sse.close` / `ws.close` summary logs.

## 4. Wire `WsHub` & `SseHub` (`main.blood`)

```blood
let sip_key = match try std.crypto.SipKey.random() {
    .Ok(k) => k,
    .Err(_) => return 1u8,
}
let ws_hub = vein.http.WsHub.new(sip_key)
defer ws_hub.close()
provide {
    vein.http.ServiceRuntime.Runtime(svc),
    http.SseHub.MemoryWithKey(sip_key, http.SseHubConfig {}),
    ChatDispatcher(ws_hub),
} {
    svc.serve()
}
```

Full working example: [`examples/realtime-chat`](https://github.com/lednhatkhanh/vein/tree/main/examples/realtime-chat).

## Realtime Lifecycle

```mermaid
sequenceDiagram
    participant Client
    participant Vein as vein.http (Inline)
    participant Hubs as SseHub / WsHub
    Client->>Vein: GET or QUERY /events/feed
    Vein->>Hubs: subscribe(room)
    Vein-->>Client: 200 text/event-stream (nosniff, welcome)
    Client->>Vein: GET /ws/chat (Upgrade: websocket)
    Vein->>Hubs: join(room, WsSender)
    Vein-->>Client: 101 Switching Protocols (nosniff)
    Note over Vein,Hubs: SIGTERM triggers graceful drain
    Hubs-->>Client: Close 1001 Going Away
```

## Try SSE Locally

Run `blood run examples/realtime-chat` (default `http://127.0.0.1:8080`), then open two terminals:

```sh
# Terminal 1A: GET SSE stream
curl -N http://127.0.0.1:8080/events/feed

# Terminal 1B: or RFC 10008 QUERY SSE stream with JSON room filter
curl -N -X QUERY http://127.0.0.1:8080/events/feed \
  -H 'Content-Type: application/json' \
  -d '{"room":"general"}'

# Terminal 2: publish a message fanned out to SSE and WebSocket subscribers
curl -i -X POST http://127.0.0.1:8080/messages \
  -H 'Content-Type: application/json' \
  -d '{"room":"general","text":"hello"}'
```
