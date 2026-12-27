> **Explicit middlebox defaults:** Vein emits `Cache-Control: private` by default unless you opt into `trust_body_keyed_shared_cache: true` (and `scope_key == "public"`). Legacy `POST` fallback is strictly opt-in via `compat_post_fallback: true` and emits RFC 9745 `Deprecation: @<epoch>` + `Sunset` on both `200` and `304`. Stateful `QueryHandleStore` handles (`303 Location` / `Content-Location`) are deferred until shared multi-replica backing exists.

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

## 2. Bind Routes 1-to-1 with `routes_from_registry`

```blood
pub fn notes_routes() -> Vec<vein.http.RouteSpec> fails { vein.core.Error } {
    vein.http.routes_from_registry(notes_registry(), [
        vein.http.RouteEntry { op_name: "list_notes", id: ROUTE_LIST_NOTES },
        vein.http.RouteEntry { op_name: "create_note", id: ROUTE_CREATE_NOTE },
        vein.http.RouteEntry { op_name: "search_notes", id: ROUTE_SEARCH_NOTES },
    ])?
}
```

`routes_from_registry` enforces 1-to-1 parity by `op_name`, rejects duplicate `RouteEntry.id`, and validates declared `path_params` against the route template.

## 3. Handle `QUERY` with Pod-Local `QueryCache.get_or_compute`

Construct `QueryCache.new(sip_key, svc.query_cache_config())` **after** `ServiceRuntime.init`. It validates `Content-Type`/`Accept` before `compute`, keys by `(route_id, epoch, SipHash(framed inputs))`, preserves binary `http.Body.Bytes`, bypasses `sensitive`, non-`200`, and oversized `200` responses, computes cross-pod deterministic weak `ETag` (`std.hash.Xxh64`), serves `304` with matching `Cache-Control`, merged `Vary: Accept`, and `Deprecation`/`Sunset`, and exposes pod-local `invalidate_route(route_id)`:

```blood
let search_route = vein.http.require_route(routes.view_of(), ROUTE_SEARCH_NOTES)?
let eff_id = match vein.http.classify_route_id(route_id) {
    .Primary(id) => id,
    .PostFallback(id) => id,
}

match eff_id {
    ROUTE_SEARCH_NOTES => {
        query_cache.get_or_compute(search_route, scope_key, req) { _acc, raw_body =>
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

On local mutations, bump the pod-local epoch so subsequent queries recompute:

```blood
query_cache.invalidate_route(ROUTE_SEARCH_NOTES)?
```

## Header & Status Matrix

```mermaid
sequenceDiagram
    participant Client
    participant Vein as vein.http (CompiledRoutes)
    participant Cache as QueryCache (scope_key, epoch)
    Client->>Vein: OPTIONS /notes/search
    Vein-->>Client: 204 Allow + Accept-Query: application/json
    Client->>Vein: QUERY /notes/search {"q":"architecture"}
    Vein->>Cache: lookup(route_id, epoch, SipHash)
    Cache-->>Vein: miss -> execute handler
    Vein-->>Client: 200 Cache-Control: private + weak Xxh64 ETag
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
| `304` | Weak or list `If-None-Match` ETag match (cross-pod `Xxh64`) | `ETag`, merged `Vary: Accept`, `Cache-Control`, `Deprecation`/`Sunset` |
| `200` | Successful query (`scope_key`-isolated `QueryCache`, binary-safe) | `Cache-Control: private`, merged `Vary: Accept`, `ETag`, `X-Request-Id` |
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
  -H 'If-None-Match: W/"<etag-from-step-3>"' \
  -d '{"q":"architecture"}'

# 5. Opt-in legacy POST fallback -> Deprecation: @1767225600 + Sunset
curl -i -X POST http://127.0.0.1:8080/notes/search \
  -H 'Content-Type: application/json' \
  -d '{"q":"architecture"}'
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

> **Benchmark context:** `QUERY /search` hit: **`57,394 RPS`** · miss: **`58,414 RPS`** · `0.693–0.726 ms` p99 · zero safety shortcuts disabled. See [Benchmarks](/benchmarks).
