When slow database queries share the same event loop as `/healthz`, a traffic spike can make Kubernetes think your healthy server is dead. Vein fixes this by making every route choose its **execution lane** upfront — and draining connections cleanly when you deploy.

## Choose Your Lane: `.Inline` vs `.Worker`

| Lane | Runs On | Best For | When Saturated |
|---|---|---|---|
| **`.Inline`** | HTTP reactor directly | `/healthz`, `/readyz`, fast pings, SSE, WebSockets | Never blocks behind slow DB calls |
| **`.Worker`** | Bounded `WorkerPool` (`VEIN_WORKERS`) | Database queries, JSON/form decoding, CPU work, outbound HTTP | Sheds excess traffic with `503 + Retry-After` |

```mermaid
flowchart LR
    req["HTTP Request"] --> head["Validate Head"]
    head --> inline[".Inline (probes, SSE, WS)"]
    head --> gate["OffloadGate"]
    gate -->|permit| worker[".Worker (WorkerPool)"]
    gate -->|full| shed["503 + Retry-After"]
```

## Bind Routes 1-to-1 with `routes_from_registry`

Register probes once in `schema.blood` via `reg.add_probes()`, then pair every operation name to a numeric route ID in `app.blood`:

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

`routes_from_registry` catches typos, missing routes, duplicate IDs, and path parameter mismatches **at startup** before binding a port.

## Dispatch Requests Cleanly

Keep probes in `dispatch_inline` and application routes in `dispatch_worker`:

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
                let filter = vein.http.decode_query<ListTasksQuery>(req)?
                let items = TaskStore.list(p.subject, filter.done, ctx.request_id)?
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

For path params, query strings, HTML forms, redirects, and static files, see [Forms, Params & Static Files](/docs/web).

## Zero-Downtime 5-Stage Graceful Shutdown

When Kubernetes or your process manager sends `SIGTERM` or `SIGINT`, `ServiceRuntime` runs five ordered stages automatically:

```mermaid
flowchart LR
    s1["1. /readyz -> 503"] --> s2["2. pre_stop_ms"]
    s2 --> s3["3. HTTP/SSE drain"]
    s3 --> s4["4. WS 1001 close"]
    s4 --> s5["5. Flush traces & logs"]
```

1. `/readyz` flips immediately to **`503 draining`** so load balancers stop sending new traffic.
2. Optional `pre_stop_ms` waits briefly for load-balancer propagation.
3. In-flight HTTP requests and SSE streams finish draining up to `drain_ms`.
4. Open WebSocket clients receive RFC 6455 **`1001 Going Away`** close frames so they can reconnect cleanly.
5. Any Unix domain socket file is removed, OTLP traces flush within `VEIN_OTLP_SHUTDOWN_TIMEOUT_MS` (if enabled), and async logs finish flushing before exit.

> **Opt-in OTLP:** Default `svc.serve()` needs **no** `http.Client.Host` and spawns no background OTLP task. Only when you set `enable_otlp: true` in `ServiceOptions` do you call `svc.serve_with_otlp()`. See [Logging & OTLP Tracing](/docs/observability).
