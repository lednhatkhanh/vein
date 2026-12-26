`vein.http` separates low-latency reactor work (`Inline`) from blocking/CPU work (`Worker`) with bounded `OffloadGate` backpressure (`503 + Retry-After`) and built-in 5-stage graceful shutdown (`ADR-006`, `ADR-017`).

## Request Lane Dispatch

```mermaid
flowchart LR
    req["HTTP Request"] --> head["check_head"]
    head --> inline[".Inline (Exchange / probes / SSE / WS)"]
    head --> gate["OffloadGate"]
    gate -->|permit| worker[".Worker (WorkerPool)"]
    gate -->|saturated| shed["503 + Retry-After"]
```

## Declaring `Inline` vs `Worker` Routes

```blood
pub const ROUTE_HEALTH: u32 = vein.http.PROBE_HEALTH_ID
pub const ROUTE_READY: u32 = vein.http.PROBE_READY_ID
pub const ROUTE_LIST_TASKS: u32 = 10u32
pub const ROUTE_CREATE_TASK: u32 = 11u32
pub const ROUTE_GET_TASK: u32 = 12u32

pub fn routes() -> Vec<vein.http.RouteSpec> {
    let r = vein.http.probe_routes()
    r.push(vein.http.RouteSpec { id: ROUTE_LIST_TASKS, method: .Get, path: "/tasks", lane: .Worker, body_plan: .Discard })
    r.push(vein.http.RouteSpec { id: ROUTE_CREATE_TASK, method: .Post, path: "/tasks", lane: .Worker, body_plan: .Worker {} })
    r.push(vein.http.RouteSpec { id: ROUTE_GET_TASK, method: .Get, path: "/tasks/{id}", lane: .Worker, body_plan: .Discard })
    r
}
```

## Dispatching with Typed Extractors & Probes

```blood
pub layer TasksDispatcher(
    query_cache: vein.http.QueryCache,
): vein.http.Dispatcher needs { TaskStore, vein.http.ServerLifecycle, vein.trace.Tracer, std.sys.Clock } {
    fn routes() -> Vec<vein.http.RouteSpec> { tasks_routes() }

    fn dispatch_inline(route_id: u32, mut _ctx: vein.core.Context, mut _req: http.Request) -> http.Response fails { vein.core.Error } {
        match vein.http.dispatch_probe(route_id) {
            .Some(res) => return res,
            .None => fail vein.core.not_found("route", std.text.show(route_id)),
        }
    }

    fn dispatch_worker(route_id: u32, mut ctx: vein.core.Context, mut req: http.Request) -> http.Response fails { vein.core.Error } {
        let (eff_id, is_post_fallback) = match vein.http.classify_route_id(route_id) {
            .Primary(id) => (id, false),
            .PostFallback(id) => (id, true),
        }
        match eff_id {
            ROUTE_LIST_TASKS => {
                let p = vein.http.require_scope(ctx, "tasks:read")?
                let done_filter = vein.http.query_bool(req, "done")?
                let items = TaskStore.list(p.subject, done_filter, ctx.request_id)?
                http.Response.json<TaskListOutput>(200u16, TaskListOutput { tasks: items })
            },
            ROUTE_GET_TASK => {
                let p = vein.http.require_scope(ctx, "tasks:read")?
                let id = vein.http.path_u64(req, 0u64, "id")?
                let task = TaskStore.get(p.subject, id.to_i64(), ctx.request_id)?
                http.Response.json<Task>(200u16, task)
            },
            ROUTE_CREATE_TASK => {
                let p = vein.http.require_scope(ctx, "tasks:write")?
                let input = vein.http.decode_json<CreateTaskInput>(req)?
                validate_title(input.title)?
                let created = TaskStore.create(p.subject, input.title, ctx.request_id)?
                http.Response.json<Task>(201u16, created)
            },
            _ => fail vein.core.not_found("route", std.text.show(route_id)),
        }
    }
}
```

## Readiness Probe & 5-Stage Shutdown

```mermaid
flowchart LR
    s1["1. /readyz -> 503"] --> s2["2. pre_stop_ms"]
    s2 --> s3["3. HTTP/SSE drain"]
    s3 --> s4["4. WS 1001 close"]
    s4 --> s5["5. OTLP then logs"]
```

`ServiceRuntime` installs `shareable service ServerLifecycle` with signal masking before spawning worker pools:

1. `/readyz` flips immediately to **`503 draining`**.
2. Optional `pre_stop_ms` waits for load-balancer propagation.
3. `BoundServer` drains in-flight HTTP and SSE requests up to `drain_ms`.
4. WebSockets receive RFC 6455 **`1001 Going Away`** close frames.
5. Unix `.sock` is removed cleanly, then `on_shutdown` flushes OTLP spans followed by `AsyncDrain` logs.

```blood
ROUTE_READY => {
    if vein.http.ServerLifecycle.is_ready() {
        http.Response.json<HealthOutput>(200u16, HealthOutput { status: "ready" })
    } else {
        http.Response.json<HealthOutput>(503u16, HealthOutput { status: "draining" })
    }
}
```
