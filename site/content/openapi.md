Vein emits **OpenAPI `3.2.0` / JSON Schema `2020-12` exclusively** (`3.1` was removed in `M1.6` per `ADR-001`). One pure library function — `vein.core.openapi_json(reg)` — drives `--export-openapi` and `vein openapi --check --json`.

## Auto-Extracted `{id}` Path & `query_params`

From `examples/tasks-api/schema.blood`:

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
            vein.core.QueryParamDef { name: "done", kind: .Bool, required: false, doc: "Filter by completion status" },
        ],
    }),
})
reg.add_op(vein.core.OpDef {
    name: "get_task",
    kind: .Query,
    doc: "Fetch a single task by ID",
    output_type: "Task",
    idempotent: true,
    http: .Some(vein.core.HttpBinding { method: "GET", path: "/tasks/{id}", lane: .Worker }),
})
```

## Assert Generated OpenAPI in Tests

From `examples/realtime-chat/realtime_tests.blood` and `examples/tasks-api/tasks_tests.blood`:

```blood
let reg = chat_registry()
reg.validate()?
vein.http.verify_registry_routes(reg, chat_routes().view_of())?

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
