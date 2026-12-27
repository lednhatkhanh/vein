Every web API ends up doing the same six jobs: decoding JSON bodies, reading path parameters, parsing query strings, handling HTML form posts, redirecting safely, and serving static files. Vein gives you **one explicit helper for each** — with strict types, predictable RFC 9457 error responses, and hardened security headers out of the box.

## Which Helper Should I Use?

| Task | Helper | Wrong / Missing Input |
|---|---|---|
| JSON request body (`POST`, `PUT`, `PATCH`) | `decode_json<T>(req)` | `400` empty / malformed `Content-Type`, `415` wrong media type, `422` invalid JSON |
| Route segment (`/tasks/{id}`) | `path_param<T>(req, idx, "id")` | `400` missing, bad escape, overflow, or invalid scalar |
| URL query string (`?done=true&limit=20`) | `decode_query<Q>(req)` | `400` invalid / duplicate / bad UTF-8, `422` missing required field |
| HTML form (`application/x-www-form-urlencoded`) | `decode_form<Q>(req)` | `415` wrong `Content-Type`, `400` invalid UTF-8 / field, `422` missing required |
| Same-origin redirect (`301`/`302`/`303`/`307`/`308`) | `redirect(status, location)` | `400` if status invalid, `//`, `/\`, scheme, whitespace, or control bytes |
| Static assets (`public/`, `static/`) | `serve_static(req, root, rel, opts)` | `404` for dotfiles and encoded dotfile segments (`.env`, `%2eenv`, `%252eenv`) |

## 1. Path Parameters (`path_param<T>`)

Use Blood's `http.ParamValue` types (`str`, `u64`, `i64`, etc.) to pull route segments by zero-based index:

```blood
ROUTE_GET_TASK => {
    let p = vein.http.require_scope(ctx, "tasks:read")?
    let id = vein.http.path_param<u64>(req, 0u64, "id")?
    let task = TaskStore.get(p.subject, id.to_i64(), ctx.request_id)?
    http.Response.json<Task>(200u16, task)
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
    let items = TaskStore.list(p.subject, query.done, ctx.request_id)?
    http.Response.json<TaskListOutput>(200u16, TaskListOutput { tasks: items })
}
```

Missing required fields return `422`; duplicate keys, invalid booleans/numbers, and invalid UTF-8 return `400`.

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

> **Why `redirect` instead of setting `Location` by hand?** Open-redirect bugs love `//evil.com`, `/\evil.com`, `javascript:`, and CRLF bytes. `vein.http.redirect` allows only single-leading-slash relative paths with printable non-whitespace ASCII bytes.

## 4. Serving Static Files (`serve_static`)

Always use `vein.http.serve_static` rather than calling Blood's bare `http.serve_file`:

```blood
let file = vein.http.path_param<str>(req, 0u64, "file")?
vein.http.serve_static(
    req,
    "public",
    file,
    http.FileOptions { cache_control: .Some("public, max-age=300") },
)?
```

> **Security note:** Bare `http.serve_file` can serve dotfiles from a root directory. `vein.http.serve_static` decodes percent-encoding in two passes (catching `.env`, `%2eenv`, and double-encoded `%252eenv`), normalizes `\` to `/`, and returns `404` for dot-prefixed segments. Route `.well-known/` explicitly if you need ACME or metadata files.

## 5. Automatic Security & Caching Headers

- **`X-Content-Type-Options: nosniff`** is added automatically to **every** HTTP response emitted by Vein — including `200 text/event-stream` (SSE) and `101 Switching Protocols` (WebSockets).
- **`merge_vary_header(res, token)`** appends a token like `"Accept"` or `"Origin"` to an existing `Vary` header without duplicating it or clobbering `Vary: *`:

```blood
let res = vein.http.merge_vary_header(res, "Accept")
```

## Related Guides

- [Routing, Lanes & Shutdown](/docs/http-lanes) — `.Inline` vs `.Worker` lanes and `routes_from_registry`
- [Auth, Sessions & JWTs](/docs/auth) — guarding `POST /login/form` with `CsrfMode.RequireBrowserOrigin`
- [RFC 10008 HTTP `QUERY`](/docs/http-query) — safe body-bearing queries and multi-pod caching
