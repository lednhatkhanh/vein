> **Explicit middlebox defaults:** Vein emits `Cache-Control: private` by default unless you opt into `trust_body_keyed_shared_cache: true`. Legacy `POST` fallback is strictly opt-in via `compat_post_fallback: true` and emits RFC 9745 `Deprecation: @<epoch>` + `Sunset`. Stateful `QueryHandleStore` handles (`303 Location` / `Content-Location`) are deferred to `v0.2+` until shared multi-replica Redis/`marrow.*` backing exists.

## 1. Declare a `QUERY` Operation in `schema.blood`

From `examples/tasks-api/schema.blood`:

```blood
reg.add_op(vein.core.OpDef {
    name: "search_tasks",
    kind: .Query,
    doc: "Search tasks belonging to the authenticated principal via RFC 10008 QUERY",
    input_type: .Some("SearchTasksInput"),
    output_type: "TaskListOutput",
    idempotent: true,
    http: .Some(vein.core.HttpBinding {
        method: "QUERY",
        path: "/tasks/search",
        lane: .Worker,
        compat_post_fallback: true,
        sunset: "Wed, 01 Dec 2027 00:00:00 GMT",
        deprecation_at: .Some(1_767_225_600i64),
    }),
})
```

## 2. Bind Routes with `RouteSpec.from_op` & Verify Zero Drift

```blood
pub const SEARCH_ROUTE: vein.http.RouteSpec = vein.http.RouteSpec {
    id: ROUTE_SEARCH_NOTES,
    method: .Query,
    path: "/notes/search",
    lane: .Worker,
    body_plan: .Worker {},
    accepted_media_types: ["application/json"],
    produced_media_types: ["application/json"],
    op_name: "search_notes",
    compat_post_fallback: true,
    deprecation_at: .Some(1_767_225_600i64),
    sunset: "Wed, 01 Dec 2027 00:00:00 GMT",
}

pub fn notes_routes() -> Vec<vein.http.RouteSpec> {
    let reg = notes_registry()
    let ids: [u32] = [ROUTE_HEALTH, ROUTE_READY, ROUTE_LIST_NOTES, ROUTE_CREATE_NOTE, ROUTE_SEARCH_NOTES]
    let out: Vec<vein.http.RouteSpec> = []
    for i in 0..reg.ops.len() {
        match try vein.http.RouteSpec.from_op(ids[i], reg.ops[i]) {
            .Ok(r) => out.push(r),
            .Err(_) => (),
        }
    }
    out
}

// In tests or startup:
vein.http.verify_registry_routes(reg, routes.view_of())?
```

## 3. Handle `QUERY` with SipHash `QueryCache.get_or_compute`

Real handler from `examples/notes-api/app.blood` — canonicalizes JSON (rejecting duplicate keys, depth overflow, and trailing bytes), isolates tenants by `scope_key` (`principal_sub`), and handles `If-None-Match` `304`, `Vary: Accept`, and RFC 9745 `Deprecation`/`Sunset` automatically:

```blood
let (eff_id, is_post_fallback) = match vein.http.classify_route_id(route_id) {
    .Primary(id) => (id, false),
    .PostFallback(id) => (id, true),
}

match eff_id {
    ROUTE_SEARCH_NOTES => {
        query_cache.get_or_compute(SEARCH_ROUTE, principal_sub, req, is_post_fallback) { _acc, raw_body =>
            match try parse_search_query(raw_body) {
                .Err(e) => .Err(e),
                .Ok(q) => {
                    let items = vein.trace.in_span(mut ctx, "notes.store.query", .Internal) { mut child_ctx =>
                        let _ = Enricher.enrich(child_ctx, q)
                        NotesStore.search(q)
                    }
                    let json = std.json.encode<NoteListOutput>(NoteListOutput { notes: items })
                    .Ok((200u16, std.bytes.of_str(json)))
                },
            }
        }?
    },
    _ => fail vein.core.not_found("route", std.text.show(route_id)),
}
```

## Header & Status Matrix

```mermaid
sequenceDiagram
    participant Client
    participant Vein as vein.http (CompiledRoutes)
    participant Cache as QueryCache (scope_key)
    Client->>Vein: OPTIONS /notes/search
    Vein-->>Client: 204 Allow + Accept-Query: application/json
    Client->>Vein: QUERY /notes/search {"q":"architecture"}
    Vein->>Cache: lookup(scope_key, canonical_json)
    Cache-->>Vein: miss -> execute handler
    Vein-->>Client: 200 Cache-Control: private + ETag
    Client->>Vein: QUERY /notes/search (If-None-Match)
    Vein-->>Client: 304 Not Modified
    Client->>Vein: POST /notes/search (compat_post_fallback)
    Vein-->>Client: 200 Deprecation: @1767225600 + Sunset
```

| Status | Condition | Key Response Headers |
|---|---|---|
| `400` | Missing or malformed `Content-Type` (no sniffing) | `Content-Type: application/problem+json` |
| `415` | Unsupported request media type | `Accept-Query: application/json` (RFC 9651) |
| `406` | Unsatisfiable `Accept` negotiation | `Content-Type: application/problem+json` |
| `422` | Duplicate JSON keys, depth overflow, trailing bytes, or `Violations` | `Content-Type: application/problem+json` |
| `304` | Weak or list `If-None-Match` ETag match | `ETag`, `Vary: Accept`, `Cache-Control: private` |
| `200` | Successful query (`scope_key`-isolated `QueryCache`) | `Cache-Control: private`, `Vary: Accept`, `ETag`, `X-Request-Id` |
| `200` (`POST`) | Opt-in `compat_post_fallback` via `classify_route_id` | `Deprecation: @<epoch>` (RFC 9745), `Sunset` (RFC 8594) |

## Try It Locally (`examples/notes-api`)

Run `blood run examples/notes-api` (default `http://127.0.0.1:8080`), then run:

```sh
# 1. Seed a note
curl -i -X POST http://127.0.0.1:8080/notes \
  -H 'Content-Type: application/json' \
  -d '{"title":"Vein architecture","body":"RFC 10008 QUERY over HTTP/1.1"}'

# 2. Discover QUERY media types
curl -i -X OPTIONS http://127.0.0.1:8080/notes/search

# 3. Execute native RFC 10008 QUERY (copy the returned ETag for step 4)
curl -i -X QUERY http://127.0.0.1:8080/notes/search \
  -H 'Content-Type: application/json' \
  -d '{"q":"architecture"}'

# 4. Revalidate with If-None-Match -> 304 Not Modified
curl -i -X QUERY http://127.0.0.1:8080/notes/search \
  -H 'Content-Type: application/json' \
  -H 'If-None-Match: "<etag-from-step-3>"' \
  -d '{"q":"architecture"}'

# 5. Opt-in legacy POST fallback -> Deprecation: @1767225600 + Sunset
curl -i -X POST http://127.0.0.1:8080/notes/search \
  -H 'Content-Type: application/json' \
  -d '{"q":"architecture"}'
```

## Wire Example

```http
QUERY /notes/search HTTP/1.1
Content-Type: application/json
X-Tenant: acme_prod
Accept: application/json
traceparent: 00-4bf92f3577b34da6-00f067aa0ba902b7-01

{"q":"architecture"}
```

```http
HTTP/1.1 200 OK
Content-Type: application/json
Cache-Control: private
Vary: Accept
ETag: "w/8c4e12"
X-Request-Id: req_01j8f9c2
traceparent: 00-4bf92f3577b34da6-b7ad6b7169203331-01
```

## SSE over `QUERY`

```blood
vein.http.RouteSpec {
    id: ROUTE_SSE_QUERY,
    method: .Query,
    path: "/events/feed",
    lane: .Inline,
    body_plan: .Buffer {},
    accepted_media_types: ["application/json"],
    sse: .Some(vein.http.SseOptions { heartbeat_ms: 0u64 }),
}
```

> **Benchmark context:** `QUERY /search` hit: **`60,237 RPS`** · miss: **`59,764 RPS`** · `0.642–0.645 ms` p99 · zero safety shortcuts disabled. See [Benchmarks](/benchmarks).
