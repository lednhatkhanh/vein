Vein emits **OpenAPI `3.2.0` / JSON Schema `2020-12` exclusively** (`3.1` was removed per `ADR-001`). One pure library function — `vein.core.openapi_json(reg)` — drives `--export-openapi` and `vein openapi --check --json`.

## Typed `path_params` & `query_params`

Declare parameters with `vein.core.ParamDef` on `vein.core.HttpBinding`. OpenAPI `3.2.0` exports typed scalar schemas (e.g., `.Int64` → `"type": "integer"`), lowercased media types, `application/x-www-form-urlencoded` request bodies, and `text/html` responses:

```blood
reg.add_op(vein.core.OpDef {
    name: "list_tasks",
    kind: .Query,
    doc: "List tasks belonging to the authenticated principal",
    output_type: "TaskListOutput",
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
    output_type: "Task",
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
```

## Bind & Verify Parity with `routes_from_registry`

```blood
let reg = chat_registry()
reg.validate()?
let routes = vein.http.routes_from_registry(reg, [
    vein.http.RouteEntry { op_name: "feed_get", id: ROUTE_SSE_GET },
])?

let oa = vein.core.openapi_json(reg)
assert oa.contains("\"openapi\": \"3.2.0\"")
assert oa.contains("\"text/event-stream\":")
assert oa.contains("\"itemSchema\":")
assert oa.contains("\"query\":")
assert oa.contains("\"101\":")
assert oa.contains("\"Sec-WebSocket-Accept\"")
```

## Regenerate & Drift Check in CI

```sh
./scripts/regen.sh
(cd examples/tasks-api && vein openapi --check --json)
/tmp/tasks-api --export-openapi | diff -u examples/tasks-api/openapi.json -
```
