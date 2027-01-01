`vein.core` is the pure foundation of every Vein app — **`caps: []`** and zero dependencies. It holds your API contract (`Registry`), request envelope (`Context`), terminal/bidi sanitizer (`sanitize_str`), typed error model (`Error`), and accumulating input validator (`Violations`).

## 1. Define Your API Contract (`Registry`)

Describe types, endpoints, parameters, and probes once. Vein uses the exact same `Registry` to validate your route bindings at startup, build `AuthPolicy`, and export OpenAPI `3.2.0`.

```blood
namespace tasks_api

pub fn tasks_registry() -> vein.core.Registry {
    let reg = vein.core.Registry.new("tasks-api", "0.5.0")
    reg.add_probes() // /healthz and /readyz

    reg.add_type(vein.core.TypeDef.output("Task", [
        vein.core.FieldDef.int64("id"),
        vein.core.FieldDef.str("owner"),
        vein.core.FieldDef.str("title"),
        vein.core.FieldDef.bool("done"),
    ], "Task owned by an authenticated principal"))
    reg.add_type(vein.core.TypeDef.input("CreateTaskInput", [
        vein.core.FieldDef.str("title"),
    ]))
    reg.add_type(vein.core.TypeDef.output("TaskListOutput", [
        vein.core.FieldDef.list_of("tasks", "Task"),
    ]))

    reg.add_op(vein.core.OpDef {
        name: "create_task",
        kind: .Mutation,
        doc: "Create a new task",
        input_type: .Some("CreateTaskInput"),
        output_type: .Some("Task"),
        http: .Some(vein.core.HttpBinding {
            method: "POST",
            path: "/tasks",
            lane: .Worker,
            success_status: 201u16,
        }),
    })
    reg
}
```

Use `output_type: .None` (the default) for `204 No Content` and bodyless `3xx` redirects, and use `vein.core.ParamDef` on `HttpBinding` (`path_params` and `query_params`) to declare typed route and query parameters — see [OpenAPI `3.2.0`](/docs/openapi).

## 2. Validate All Fields at Once (`Violations`)

Good API errors report **every** invalid field in one response instead of forcing clients to fix them one by one. Use plain field names (`"title"`, `"user.email"`) to stay consistent with `decode_json<T>`, `decode_query<Q>`, and `decode_form<Q>`:

```blood
priv fn validate_title(title: str) fails { vein.core.Error } {
    let v = vein.core.Violations.new()
    v.require_non_empty("title", title)
    v.require_max_len("title", title, 200u64)
    v.finish("invalid_title", "task title must be 1..=200 bytes")?
}
```

When validation fails, Vein automatically serializes an RFC 9457 `application/problem+json` response with status `422`:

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

## 3. Return Typed Errors (`vein.core.Error`)

Fail with a domain error anywhere in your handler — Vein maps it straight to the right HTTP status and attaches `request_id` and `trace_id`:

| Constructor | HTTP Status | When to Use |
|---|---|---|
| `vein.core.invalid_input(code, msg)` | `400` | Malformed syntax, bad param, empty body |
| `vein.core.unauthenticated(msg)` | `401` | Missing or invalid credentials |
| `vein.core.forbidden(msg)` | `403` | Authenticated, but missing scope/permission |
| `vein.core.not_found(resource, id)` | `404` | Resource does not exist (or belongs to another tenant) |
| `vein.core.not_acceptable(msg)` | `406` | `Accept` header cannot be satisfied |
| `vein.core.conflict(code, msg)` | `409` | Unique constraint or state conflict |
| `vein.core.precondition_failed(msg)` | `412` | Conditional header mismatch |
| `vein.core.unsupported_media_type(msg, accepted)` | `415` | Wrong `Content-Type` |
| `vein.core.unprocessable(code, msg)` | `422` | Semantic or schema validation failure |
| `vein.core.rate_limited(retry_after_secs)` | `429` | Rate limit exceeded (`Retry-After` attached) |
| `vein.core.unavailable(msg)` | `503` | Downstream busy or draining |
| `vein.core.timeout(msg)` | `504` | Upstream timeout |
| `vein.core.internal(detail = "")` | `500` | Unexpected failure (`detail` is redacted on the wire under `ProblemPolicy.Redact`; `ProblemBody.trace_id` always comes from W3C `ctx.trace_id_hex()`) |

## 4. Read Request Metadata from `Context`

`vein.core.Context` is passed explicitly to every handler — zero thread-locals to lose across async work. Use `ctx.correlation_id()` for server-side structured log correlation (returns the W3C trace ID when traced, or `ctx.request_id` otherwise):

```blood
std.Log.error("tasks.store_error", [
    .Str("op", "get"),
    .Str("detail", detail),
    .Str("correlation_id", ctx.correlation_id()),
])
```

Use `vein.http.require_principal(ctx)?` or `vein.http.require_scope(ctx, "tasks:write")?` to inspect the authenticated caller attached by `AuthLayer`.
