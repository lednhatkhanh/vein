Every API eventually hits the same awkward wall: your search filter is too big (or too sensitive) for a `GET` query string, so you reach for `POST` — and immediately lose HTTP caching, `ETag` revalidation, and safe retries.

**RFC 10008 HTTP `QUERY`** solves this cleanly: it is a **safe, idempotent, cacheable** method that carries a request body. Vein gives you strict RFC compliance, binary payload support, pod-local `QueryCache`, and deterministic cross-pod `Xxh64` weak `ETag`s out of the box.

> **Safe defaults for shared proxies:** Vein sends `Cache-Control: private` by default so user-specific responses are never leaked by a CDN. Shared caching (`public`) requires both `trust_body_keyed_shared_cache: true` **and** `scope_key == "public"`.

## 1. Declare a `QUERY` Operation in `schema.blood`

```blood
reg.add_op(vein.core.OpDef {
    name: "search_tasks",
    kind: .Query,
    doc: "Search tasks belonging to the authenticated principal via RFC 10008 QUERY",
    input_type: .Some("SearchTasksInput"),
    output_type: .Some("TaskListOutput"),
    idempotent: true,
    http: .Some(vein.core.HttpBinding {
        method: "QUERY",
        path: "/tasks/search",
        lane: .Worker,
        compat_post_fallback: true, // optional legacy POST alias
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

## 3. Cache Safely Across Single or Multiple Pods

Construct `QueryCache.new(svc.sip_key(), svc.query_cache_config())?` **after** `ServiceRuntime.init` (sized via `VEIN_QUERY_CACHE_MAX_BYTES`).

How Vein handles **multi-pod deployments** cleanly:
- **Pod-local cache:** `QueryCache` keeps hot results inside each pod keyed by `(route_id, epoch, SipHash(framed inputs))`.
- **Cross-pod `ETag` parity:** Weak `ETag`s are computed deterministically with `std.hash.Xxh64`, so a client hitting Pod A and revalidating with `If-None-Match` on Pod B still gets `304 Not Modified`.
- **Binary-safe payloads:** Response bytes flow through `http.Body.Bytes`, so non-UTF-8 binary responses work identically to JSON.
- **Explicit bypasses:** `sensitive` routes, non-`200` responses, and oversized `200` bodies bypass the cache automatically.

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

When a local mutation changes results for a route, bump that route's pod-local epoch:

```blood
query_cache.invalidate_route(ROUTE_SEARCH_NOTES)?
```

> **Tip:** Always pass a real tenant/user identifier as `scope_key` (for example `p.cache_scope_key()`) so one user can never hit another user's cached query result.

## Request & Response Flow

```mermaid
sequenceDiagram
    participant Client
    participant Vein as vein.http
    participant Cache as QueryCache (pod-local)
    Client->>Vein: OPTIONS /notes/search
    Vein-->>Client: 204 Allow + Accept-Query: application/json
    Client->>Vein: QUERY /notes/search {"q":"architecture"}
    Vein->>Cache: lookup(route_id, epoch, SipHash)
    Cache-->>Vein: miss -> run handler
    Vein-->>Client: 200 Cache-Control: private + weak Xxh64 ETag
    Client->>Vein: QUERY /notes/search (If-None-Match)
    Vein-->>Client: 304 Not Modified (even on another pod)
    Client->>Vein: POST /notes/search (opt-in fallback)
    Vein-->>Client: 200 Deprecation: @1767225600 + Sunset
```

| Status | Trigger | Key Response Headers |
|---|---|---|
| `400` | Missing/malformed `Content-Type` (no sniffing), duplicate JSON keys, depth overflow, or trailing bytes | `Content-Type: application/problem+json` |
| `413` | `Content-Length` exceeds route cap (rejected before buffering) | `Content-Type: application/problem+json` |
| `415` | Unsupported request media type (`application/json` and `*+json` supported) | `Accept-Query: application/json` (RFC 9651) |
| `406` | Unsatisfiable multi-`Accept` negotiation | `Content-Type: application/problem+json` |
| `422` | Missing/unknown/wrong-type JSON field (`decode_json_bytes<T>`) or `Violations` | `Content-Type: application/problem+json` |
| `304` | Weak or list `If-None-Match` match (cross-pod `Xxh64`) | `ETag`, merged `Vary: Accept`, `Cache-Control`, `Deprecation`/`Sunset` |
| `200` | Successful query (binary-safe, `scope_key`-isolated) | `Cache-Control: private`, merged `Vary: Accept`, `ETag`, `X-Request-Id` |
| `200` (`POST`) | Opt-in `compat_post_fallback` via `classify_route_id` | `Deprecation: @<epoch>` (RFC 9745), `Sunset` (RFC 8594) |

## Try It Locally (`examples/notes-api`)

Run `blood run examples/notes-api` (listens on `http://127.0.0.1:8080`):

```sh
# 1. Seed a note
curl -i -X POST http://127.0.0.1:8080/notes \
  -H 'Content-Type: application/json' \
  -d '{"title":"Vein architecture","body":"RFC 10008 QUERY over HTTP/1.1"}'

# 2. Discover accepted QUERY media types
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

# 5. Opt-in legacy POST fallback -> Deprecation + Sunset headers
curl -i -X POST http://127.0.0.1:8080/notes/search \
  -H 'Content-Type: application/json' \
  -d '{"q":"architecture"}'
```

## Streaming Results with SSE over `QUERY`

Need to pass a structured JSON filter to open a Server-Sent Events stream? Combine `method: .Query` with `sse`:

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

> **Benchmark context (`v0.5.0` · Blood `0.0.30`):** `QUERY /search` hit: **`63,290 RPS`** · miss: **`62,939 RPS`** · `0.618–0.625 ms` p99 · `6.2 MiB` RSS · zero safety shortcuts disabled. See [Benchmarks](/benchmarks).
