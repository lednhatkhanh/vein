`vein.core` (`pkg/vein/core/`) is completely pure: **`caps: []`** and **`deps: []`**. Every contract, validation error, and OpenAPI `3.2.0` schema originates here.

## SchemaIR & `Registry` (`add_probes`, `ParamDef`, `HttpBinding`)

```blood
namespace tasks_api

pub fn tasks_registry() -> vein.core.Registry {
    let reg = vein.core.Registry.new("tasks-api", "0.2.0")
    reg.add_probes()
    reg.add_type(vein.core.TypeDef.output("Task", [
        vein.core.FieldDef.int64("id"),
        vein.core.FieldDef.str("owner"),
        vein.core.FieldDef.str("title"),
        vein.core.FieldDef.bool("done"),
    ], "Task owned by an authenticated principal"))
    reg.add_type(vein.core.TypeDef.input("CreateTaskInput", [
        vein.core.FieldDef.str("title"),
    ]))
    reg.add_type(vein.core.TypeDef.input("UpdateTaskInput", [
        vein.core.FieldDef.opt_str("title"),
        vein.core.FieldDef { name: "done", kind: vein.core.scalar_ref(.Bool, false) },
    ]))
    reg.add_type(vein.core.TypeDef.output("TaskListOutput", [
        vein.core.FieldDef.list_of("tasks", "Task"),
    ]))
    reg.add_op(vein.core.OpDef {
        name: "create_task",
        kind: .Mutation,
        doc: "Create a new task",
        input_type: .Some("CreateTaskInput"),
        output_type: "Task",
        http: .Some(vein.core.HttpBinding { method: "POST", path: "/tasks", lane: .Worker, success_status: 201u16 }),
    })
    reg
}
```

## Accumulating Validation (`Violations` -> HTTP `422`)

Collect every invalid field in one pass instead of stopping on the first error:

```blood
priv fn validate_title(title: str) fails { vein.core.Error } {
    let v = vein.core.Violations.new()
    v.require_non_empty("$.title", title)
    v.require_max_len("$.title", title, 200u64)
    v.finish("invalid_title", "task title must be 1..=200 bytes")?
}
```

## Returning Typed `vein.core.Error` Variants

Map domain failures directly to RFC 9457 `application/problem+json`:

```blood
fail vein.core.not_found("task", std.text.show(id))             // 404
fail vein.core.unprocessable("invalid_query", "missing 'q'")    // 422
fail vein.core.conflict("duplicate_email", "already exists")    // 409
fail vein.core.forbidden("missing_scope", "tasks:write")        // 403
fail vein.core.unavailable("database busy")                     // 503
```

```json
{
  "type": "about:blank",
  "title": "Unprocessable Entity",
  "status": 422,
  "detail": "task title must be 1..=200 bytes",
  "request_id": "req_01j8f9c2",
  "trace_id": "4bf92f3577b34da6"
}
```

## Explicit `Context` Envelope

```blood
// Passed explicitly (zero thread-locals); cancelled is plain bool (CancelToken is not Portable).
let trace_id = match ctx.trace {
    .Some(sc) => sc.trace_id.to_hex(),
    .None => ctx.request_id.clone(),
}
```

## Capability Ceilings

| Package | `caps` Ceiling |
|---|---|
| `vein.core` | `[]` |
| `vein.config` | `Env, Fs` |
| `vein.log` | `Stdio, Fs, Env, Clock, Scheduler` |
| `vein.trace` | `Clock, Random, Env, Net, Fs, Process, Stdio, Scheduler` |
| `vein.http` | `Clock, Random, Env, Net, Fs, Process, Stdio, Scheduler` |
| `vein.auth` | `Clock, Random, Env, Fs, Process, Stdio, Scheduler` (opt-in quarantined) |
