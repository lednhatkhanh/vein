> **Explicit middlebox defaults:** Vein emits `Cache-Control: private` by default unless you opt into `trust_body_keyed_shared_cache: true`. Legacy `POST` fallback is strictly opt-in via `compat_post_fallback: true` and emits RFC 9745 `Deprecation: @<epoch>` + `Sunset`. Stateful `QueryHandleStore` handles (`303 Location` / `Content-Location`) are intentionally deferred to `v0.2+` until shared multi-replica Redis/`marrow.*` backing exists.

Vein implements safe, idempotent, body-bearing queries over Blood's `http.Method.Query`, eliminating URL length limits and sensitive predicate leakage in proxy access logs.

## Declaring with `RouteSpec.from_op`

Bind routes directly from your OpenAPI `3.2.0` `Registry` using `RouteSpec.from_op(id, op)` and assert zero drift at startup with `vein.http.verify_registry_routes(reg, routes)`:

```blood
let search_op = reg.query("/search", "searchNotes")
    .request_json::<SearchFilter>()
    .response_json::<SearchPage>()

let routes = [
    RouteSpec.from_op(1u32, search_op)
        .with_lane(.Worker)
        .with_body_plan(.Worker { max_bytes: 1_048_576 }),
]
vein.http.verify_registry_routes(reg, routes)?
```

## Header & Status Matrix

Every `QUERY` endpoint enforces deterministic content negotiation, strict JSON canonicalization, and conditional caching headers without media-type sniffing:

| Status | Condition | Key Response Headers |
|---|---|---|
| `400` | Missing or malformed `Content-Type` (no sniffing) | `Content-Type: application/problem+json` |
| `415` | Unsupported request media type | `Accept-Query: application/json` (RFC 9651) |
| `406` | Unsatisfiable `Accept` negotiation | `Content-Type: application/problem+json` |
| `422` | Duplicate JSON keys, depth overflow, trailing bytes, or `Violations` | `Content-Type: application/problem+json` |
| `304` | Weak or list `If-None-Match` ETag match | `ETag`, `Vary: Accept`, `Cache-Control: private` |
| `200` | Successful query (`scope_key`-isolated `QueryCache.get_or_compute`) | `Cache-Control: private`, `Vary: Accept`, `ETag`, `X-Request-Id` |
| `200` (`POST`) | Opt-in `compat_post_fallback` via `classify_route_id` | `Deprecation: @<epoch>` (RFC 9745), `Sunset` (RFC 8594) |

## SipHash `QueryCache` & Wire Example

`QueryCache.get_or_compute` canonicalizes the JSON body (rejecting duplicate object keys including Unicode escapes, nesting past `std.json.MAX_DEPTH`, and trailing non-whitespace bytes) and keys Blood's bounded `cache.Loading` using keyed `std.SipHash` + explicit `scope_key`:

```http
QUERY /search HTTP/1.1
Content-Type: application/json
X-Tenant: acme_prod
Accept: application/json
traceparent: 00-4bf92f3577b34da6-00f067aa0ba902b7-01

{"tag":"architecture","limit":20}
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

`OpKind.Stream` accepts both `GET` and `QUERY`, letting clients send structured filter bodies while streaming `text/event-stream` responses with `Last-Event-ID` resume and OpenAPI `3.2.0` `itemSchema`.

## Opt-In `POST` Fallback

When legacy proxies block `QUERY`, enable `compat_post_fallback` and branch on `classify_route_id`. Vein automatically emits RFC 9745 `Deprecation: @<epoch>` and RFC 8594 `Sunset` headers on fallback responses and appends `${op.name}_post_compat` in OpenAPI `3.2.0`.

## Deferred to `v0.2+`

Stateful `QueryHandleStore` (`303 Location` / `Content-Location` opaque URI handles) is deferred until shared multi-replica Redis or `marrow.*` backing is available.

> **Benchmark context:** `QUERY /search` hit: **`60,237 RPS`** · miss: **`59,764 RPS`** · `0.642–0.645 ms` p99 · zero safety shortcuts disabled. See [Benchmarks](/benchmarks).
