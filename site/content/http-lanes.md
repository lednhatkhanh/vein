`vein.http` separates low-latency reactor work (`Inline`) from blocking/CPU work (`Worker`) with bounded `OffloadGate` backpressure (`503 + Retry-After`) and built-in 5-stage graceful shutdown (`ADR-006`, `ADR-017`, `ADR-024`).

## Request Lane Dispatch

```mermaid
flowchart LR
    req["HTTP Request"] --> head["check_head"]
    head --> inline[".Inline (Exchange / probes / SSE / WS)"]
    head --> gate["OffloadGate"]
    gate -->|permit| worker[".Worker (WorkerPool)"]
    gate -->|saturated| shed["503 + Retry-After"]
```

## Declaring Routes & Probes

Declare probes once in `schema.blood` via `reg.add_probes()`, and bind routes 1-to-1 in `app.blood` with `routes_from_registry`:

```blood
pub const ROUTE_LIST_TASKS: u32 = 10u32
pub const ROUTE_CREATE_TASK: u32 = 11u32
pub const ROUTE_GET_TASK: u32 = 12u32

pub fn tasks_routes() -> Vec<vein.http.RouteSpec> fails { vein.core.Error } {
    vein.http.routes_from_registry(tasks_registry(), [
        vein.http.RouteEntry { op_name: "list_tasks", id: ROUTE_LIST_TASKS },
        vein.http.RouteEntry { op_name: "create_task", id: ROUTE_CREATE_TASK },
        vein.http.RouteEntry { op_name: "get_task", id: ROUTE_GET_TASK },
    ])?
}
```

## Dispatching with Standard-Web Extractors & Probes

Use `path_param<T>`, `decode_query<Q>`, `decode_form<Q>`, `decode_json<T>`, `redirect(status, location)`, and `serve_static` (with dotfile `404` guard):

```blood
pub layer TasksDispatcher(
    query_cache: vein.http.QueryCache,
): vein.http.Dispatcher needs { TaskStore, vein.http.ServerLifecycle, vein.trace.Tracer, std.sys.Clock } {
    fn routes() -> Vec<vein.http.RouteSpec> fails { vein.core.Error } { tasks_routes()? }

    fn dispatch_inline(route_id: u32, mut _ctx: vein.core.Context, mut _req: http.Request) -> http.Response fails { vein.core.Error } {
        match vein.http.dispatch_probe(route_id) {
            .Some(res) => return res,
            .None => fail vein.core.not_found("route", std.text.show(route_id)),
        }
    }

    fn dispatch_worker(route_id: u32, mut ctx: vein.core.Context, mut req: http.Request) -> http.Response fails { vein.core.Error } {
        let eff_id = match vein.http.classify_route_id(route_id) {
            .Primary(id) => id,
            .PostFallback(id) => id,
        }
        match eff_id {
            ROUTE_LIST_TASKS => {
                let p = vein.http.require_scope(ctx, "tasks:read")?
                let done_filter = vein.http.decode_query<ListTasksQuery>(req)?.done
                let items = TaskStore.list(p.subject, done_filter, ctx.request_id)?
                http.Response.json<TaskListOutput>(200u16, TaskListOutput { tasks: items })
            },
            ROUTE_GET_TASK => {
                let p = vein.http.require_scope(ctx, "tasks:read")?
                let id = vein.http.path_param<u64>(req, 0u64, "id")?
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
    s4 --> s5["5a. OTLP -> 5b. logs"]
```

`ServiceRuntime` installs `shareable service ServerLifecycle` with signal masking before spawning worker pools:

1. `/readyz` flips immediately to **`503 draining`**.
2. Optional `pre_stop_ms` waits for load-balancer propagation.
3. `BoundServer` drains in-flight HTTP and SSE requests up to `drain_ms`.
4. WebSockets receive RFC 6455 **`1001 Going Away`** close frames.
5. Unix `.sock` is removed cleanly; Stage 5a runs bounded `flush_traces_bounded` (when `enable_otlp: true`, logging warnings while `AsyncDrain` is live), then Stage 5b stops and joins `AsyncDrain`.

`svc.serve()` does **not** require `http.Client.Host`. Use `enable_otlp: true` + `svc.serve_with_otlp()` only when exporting OTLP spans.
