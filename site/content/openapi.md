Hand-maintained OpenAPI YAML goes stale the afternoon you ship it. In Vein, **OpenAPI `3.2.0` (JSON Schema `2020-12`)** is computed straight from your `vein.core.Registry` by a single pure function: `vein.core.openapi_json(reg)`.

## What Vein Exports Automatically

- **Typed path & query parameters** from `vein.core.ParamDef` (e.g., `.Int64` → `"type": "integer"`)
- **Symmetric optional output (`OpDef.output_type: Option<str> = .None`)** — `204 No Content` and bodyless `3xx` redirects omit `content` cleanly without dummy `EmptyOutput` structs
- **HTTP `QUERY` methods** plus opt-in legacy `POST` aliases (`<op>_post_compat`) with `deprecated: true`
- **HTML forms & HTML responses** (`application/x-www-form-urlencoded` request bodies, `text/html` responses)
- **Server-Sent Events** (`text/event-stream` with `itemSchema`)
- **WebSockets** (`101 Switching Protocols` with `Sec-WebSocket-Accept`)
- **Security schemes & per-operation requirements** matching `AuthLayer` exactly

## Declare Typed `path_params`, `query_params` & `output_type`

```blood
reg.add_op(vein.core.OpDef {
    name: "list_tasks",
    kind: .Query,
    doc: "List tasks belonging to the authenticated principal",
    output_type: .Some("TaskListOutput"),
    idempotent: true,
    http: .Some(vein.core.HttpBinding {
        method: "GET",
        path: "/tasks",
        lane: .Worker,
        query_params: [
            vein.core.ParamDef { name: "done", kind: .Bool, required: false, doc: "Filter by completion status" },
        ],
    }),
})
reg.add_op(vein.core.OpDef {
    name: "get_task",
    kind: .Query,
    doc: "Fetch a single task by ID",
    output_type: .Some("Task"),
    idempotent: true,
    http: .Some(vein.core.HttpBinding {
        method: "GET",
        path: "/tasks/{id}",
        lane: .Worker,
        path_params: [
            vein.core.ParamDef { name: "id", kind: .Int64, required: true, doc: "Task ID" },
        ],
    }),
})
reg.add_op(vein.core.OpDef {
    name: "delete_task",
    kind: .Mutation,
    doc: "Delete a task (204 No Content omits response content in OpenAPI)",
    // output_type defaults to .None
    http: .Some(vein.core.HttpBinding {
        method: "DELETE",
        path: "/tasks/{id}",
        lane: .Worker,
        success_status: 204u16,
        produced_media_types: [],
        path_params: [
            vein.core.ParamDef { name: "id", kind: .Int64, required: true, doc: "Task ID" },
        ],
    }),
})
```

## Verify Schema Parity in Code & CI

Use `routes_from_registry` to prove every route matches its operation in `reg`, and run `vein openapi --check --json` in CI so your committed `openapi.json` can never drift:

```sh
# Regenerate openapi.json from your running binary
blood run -- --export-openapi > openapi.json

# Fail CI (exit code 2) if openapi.json is out of date
vein openapi --check --json
```

If you store your registry JSON separately, pass `--registry-json path/to/registry.json`.
