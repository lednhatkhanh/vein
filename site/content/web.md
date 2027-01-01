Every web API ends up doing the same core jobs: decoding JSON bodies, reading path parameters, parsing query strings, handling HTML form posts, serving conditional `GET`/`HEAD` responses (`ETag`/`304`), redirecting safely, and serving static files. Vein gives you **one explicit helper for each** — with strict types, predictable RFC 9457 error responses, and hardened security headers out of the box.

## Which Helper Should I Use?

| Task | Helper | Wrong / Missing Input |
|---|---|---|
| JSON request body (`POST`, `PUT`, `PATCH`) | `decode_json<T>(req)` | `400` empty / malformed `Content-Type` / malformed JSON / duplicate key / trailing bytes, `413` oversized body, `415` wrong media type, `422` missing/unknown/wrong-type field |
| Raw JSON bytes (`QueryCache` / SSE `QUERY`) | `decode_json_bytes<T>(bytes)` | `400` empty / malformed JSON / duplicate key / trailing bytes, `422` missing/unknown/wrong-type field |
| Route segment (`/tasks/{id}`) | `path_param<T>(req, idx, "id")` | `400` missing, bad escape, overflow, or invalid scalar |
| URL query string (`?done=true&limit=20`) | `decode_query<Q>(req)` | `400` malformed percent-encoding / invalid UTF-8, `422` missing required / duplicate key / invalid scalar field |
| HTML form (`application/x-www-form-urlencoded`) | `decode_form<Q>(req)` | `415` wrong `Content-Type`, `400` malformed percent-encoding / invalid UTF-8, `422` missing required / duplicate key / invalid scalar field |
| Same-origin redirect (`301`/`302`/`303`/`307`/`308`) | `redirect(status, location)` | `400` if status invalid, `//`, `/\`, scheme, whitespace, or control bytes |
| Conditional `GET`/`HEAD` (`ETag` / `304`) | `with_conditional_etag(req, move res, etag = .None)` | Passes through untouched on non-`200`, non-`GET`/`HEAD`, `Cache-Control: no-store`, `Set-Cookie`, `Vary: *`, invalid/duplicate `ETag`, or `Body.SizedEmpty` |
| Static assets (`public/`, `static/`) | `http.serve_file(root, rel, req, opts)` | `404` for dotfiles and encoded dotfile segments via Blood `0.0.30` `DotfilePolicy.Forbid` (default) + `SymlinkPolicy.Forbid` |

All extractors follow **unified `400`/`422`/`406`/`413`/`415` semantics**:
- **Pre-buffering `413 Content Too Large`:** Non-chunked requests whose `Content-Length` exceeds the route cap (or `VEIN_MAX_BODY_BYTES`, default `1 MiB`) are rejected before buffering with RFC 9457 `413 payload_too_large`, `X-Request-Id`, `AccessRecord (bytes_in: 0)`, and root span size attributes.
- **Plain `Violations` paths & zero raw header echo:** `decode_json<T>`, `decode_json_bytes<T>`, `decode_query<Q>`, `decode_form<Q>`, and `Violations` report plain field names (like `"title"` rather than `"$.title"`), never echo raw header values or raw input values, and cap/sanitize untrusted field names (rejecting `> 256` bytes in O(1) and capping echoed field names to `<= 64` valid UTF-8 bytes).
- **Multi-`Accept` & `*+json` support:** Multiple `Accept` header lines are folded per RFC 9110 §5.3 before `406` negotiation. `decode_json<T>` strictly requires `application/json`, while `QueryCache` and routes pairing `validate_content_type` + `decode_json_bytes<T>` also support `+json` structured suffixes (such as `application/merge-patch+json`).
- **Duplicate JSON keys note:** Blood `0.0.30`'s `std.json.decode_bytes<T>` rejects duplicate *known* struct fields with `400 duplicate_json_key` (and unknown fields when `@std.Json(deny_unknown_fields: true)` is set). On uncached routes without `deny_unknown_fields`, duplicate *unknown* keys follow upstream `std.json` last-write-wins behavior until upstream rejects them; cached `QUERY` routes reject all duplicate keys unconditionally via `canonicalize_json`.

## 1. Path Parameters (`path_param<T>`)

Use Blood's `http.ParamValue` types (`str`, `u64`, `i64`, etc.) to pull route segments by zero-based index:

```blood
ROUTE_GET_TASK => {
    let p = vein.http.require_scope(ctx, "tasks:read")?
    let id = vein.http.path_param<u64>(req, 0u64, "id")?
    let task = TaskStore.get(p.subject, id.to_i64())?
    let res = http.Response.json<Task>(200u16, task)
        .with_header("Cache-Control", "private, no-cache")
    vein.http.with_conditional_etag(req, move res)
}
```

Bad input like `/tasks/not-a-number` automatically returns `400 Bad Request` with `application/problem+json` naming the parameter (`'id'`).

## 2. Query Strings (`decode_query<Q>`)

Define a struct with `@derive(http.Query)` and decode the entire query string in one call:

```blood
@derive(Eq, Show, http.Query)
pub struct ListTasksQuery {
    pub done: Option<bool> = .None
    pub limit: u64 = 25u64
}

ROUTE_LIST_TASKS => {
    let p = vein.http.require_scope(ctx, "tasks:read")?
    let query = vein.http.decode_query<ListTasksQuery>(req)?
    let items = TaskStore.list(p.subject, query.done)?
    let res = http.Response.json<TaskListOutput>(200u16, TaskListOutput { tasks: items })
        .with_header("Cache-Control", "private, no-cache")
    vein.http.with_conditional_etag(req, move res)
}
```

Missing required fields, duplicate keys, and invalid field values return `422`; malformed percent-encoding and invalid UTF-8 return `400`.

## 3. HTML Forms & Post/Redirect/Get (`decode_form<Q>` + `redirect`)

Pair `@derive(http.Query)` with `decode_form<Q>` to parse `application/x-www-form-urlencoded` bodies, then respond with `redirect(303u16, "/")?` so refreshing the browser never resubmits the form.

```blood
@derive(Eq, Show, http.Query)
pub struct CredentialsForm {
    pub email: str
    pub password: str
}

ROUTE_LOGIN_FORM => {
    // Protected against CSRF by AuthLayer via RouteEntry { csrf_mode: .RequireBrowserOrigin }
    let form = vein.http.decode_form<CredentialsForm>(req)?
    let (_user, _sref, set_cookie) = verify_and_mint_session(hasher, session_cfg, ctx, form.email, form.password)?
    vein.http.redirect(303u16, "/")?.with_added_header("Set-Cookie", set_cookie)
}
```

Wire response:

```http
HTTP/1.1 303 See Other
Location: /
Set-Cookie: __Host-sid=...; HttpOnly; Secure; SameSite=Lax; Path=/
X-Content-Type-Options: nosniff
```

> **Why `redirect` instead of setting `Location` by hand?** Open-redirect bugs love `//evil.com`, `/\evil.com`, `javascript:`, and CRLF bytes. `vein.http.redirect` allows only single-leading-slash relative paths without whitespace or ASCII control bytes.

## 4. Serving Static Files (`http.serve_file`)

Blood `0.0.30`'s `http.serve_file` ships with `DotfilePolicy.Forbid` and `SymlinkPolicy.Forbid` by default, so call `http.serve_file` directly (and pass `http.FileOptions { dotfiles: .WellKnown }` if you need `.well-known/`):

```blood
let file = vein.http.path_param<str>(req, 0u64, "file")?
let res = http.serve_file(
    std.path.OsPath.from_str("public"),
    file,
    req,
    http.FileOptions { cache_control: .Some("public, max-age=300") },
)
```

> **Security note:** `http.serve_file` returns uniform `404` for dotfiles, percent-encoded and double-encoded dotfile segments (`.env`, `%2eenv`, `%252eenv`), backslash traversals, and symlinks (`SymlinkPolicy.Forbid`). Opt into `.well-known/` metadata paths explicitly with `dotfiles: .WellKnown` while keeping `.env` and all other dotfiles blocked.

## 5. Conditional `GET`/`HEAD` (`with_conditional_etag`) & Choosing a Caching Helper

| Scenario | Recommended Helper | Why |
|---|---|---|
| Dynamic `GET`/`HEAD` JSON or HTML responses | `vein.http.with_conditional_etag(req, move res)` | Computes deterministic weak `ETag` (or validates explicit/pre-existing `ETag`) and returns `304 Not Modified` preserving multi-line RFC 9110 §15.4.5 headers |
| Body-bearing `QUERY` endpoints (search, GraphQL, filters) | `vein.http.QueryCache.get_or_compute(...)` | Canonicalizes JSON, isolates entries by `scope_key` via `svc.sip_key()`, and avoids recomputing queries on cache hits |
| Static files on disk | `http.serve_file(...)` | Streams files directly with built-in dotfile/symlink guards and static `Cache-Control` |

> **Authenticated `GET` safety:** `with_conditional_etag` intentionally does **not** synthesize `Cache-Control`. Always set `.with_header("Cache-Control", "private, no-cache")` on authenticated `GET` routes (as shown in `examples/tasks-api/app.blood`) so shared proxies never cache user-specific payloads, and use `Cache-Control: no-store` for sensitive responses that must never be cached or receive an `ETag`.

## 6. Automatic Security & Caching Headers

- **`X-Content-Type-Options: nosniff`** is added automatically to **every** HTTP response emitted by Vein — including `200 text/event-stream` (SSE) and `101 Switching Protocols` (WebSockets).
- **`merge_vary_header(res, token)`** merges tokens across all existing `Vary` lines without duplicating or clobbering secondary `Vary` headers:

```blood
let res = vein.http.merge_vary_header(move res, "Accept")
```

- **Structured log records (`std.log.Record`):** On Blood `0.0.30`, `vein.test.Harness.logs()` and `vein.log` formatters operate on `std.log.Record` / `std.log.OwnedField` / `std.log.Value` directly.

## Related Guides

- [Routing, Lanes & Shutdown](/docs/http-lanes) — `.Inline` vs `.Worker` lanes and `routes_from_registry`
- [Auth, Sessions & JWTs](/docs/auth) — guarding `POST /login/form` with `CsrfMode.RequireBrowserOrigin`
- [RFC 10008 HTTP `QUERY`](/docs/http-query) — safe body-bearing queries and multi-pod caching
