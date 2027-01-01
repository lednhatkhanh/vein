Fast, deterministic tests shouldn't require binding random ports or sprinkling `sleep()` calls everywhere. `vein.test` gives you **socket-free dual-lane tests**, **1-line auth mocking**, **typed JSON assertions**, and **live loopback SSE/WebSocket helpers** — paired with `vein-cli` for scaffolding and drift checks.

## 1. Socket-Free Tests (`Harness` + `with_app`)

`with_app` compiles your routes once per test block and exercises both `.Inline` and `.Worker` lanes deterministically with `Clock.Test` and `Random.Fixed`:

```blood
let h = vein.test.Harness.new(vein.test.HarnessConfig { ready: true, readiness_max_stale_ms: .Some(5_000u64) })
defer h.close()

provide {
    std.sys.Clock.Test,
    std.sys.Random.Fixed,
    vein.test.Harness.Runtime(h),
    TaskStore.Actor(db),
    TaskReadiness(db),
    vein.http.Authenticator.None,
    vein.http.ProxyAuth(auth_cfg),
    TasksDispatcher(qc, search_route),
    vein.http.AuthLayer(policy),
} {
    vein.test.with_app(h) { app =>
        vein.test.expect_status(app.get("/healthz"), 200u16)?
        assert h.poll_readiness()
        vein.test.expect_status(app.get("/readyz"), 200u16)?
        vein.test.expect_problem(app.get("/tasks"), 401u16, "unauthenticated")?

        let created_res = app.call(
            http.TestReq.post("/tasks")
                .header("X-Vein-Proxy-Secret", "edge-task-secret")
                .header("X-Auth-Subject", "alice")
                .header("X-Auth-Scopes", "tasks:read tasks:write")
                .header("Content-Type", "application/json")
                .body_json("{\"title\":\"Ship Vein v0.5.0\"}")
        )
        let created = vein.test.expect_json<Task>(created_res, 201u16)?
        assert created.owner == "alice"

        // Cross-tenant isolation: bob cannot read alice's task.
        vein.test.expect_problem(
            app.call(
                http.TestReq.get("/tasks/${created.id}")
                    .header("X-Vein-Proxy-Secret", "edge-task-secret")
                    .header("X-Auth-Subject", "bob")
                    .header("X-Auth-Scopes", "tasks:read tasks:write")
            ),
            404u16,
            "not_found",
        )?
    }?
}
```

## 2. Mock Auth in One Line (`StaticAuth`)

Testing route authorization? Skip JWT signing and database lookups with `vein.test.StaticAuth`:

```blood
let alice = vein.core.Principal {
    subject: "alice",
    scopes: ["tasks:read", "tasks:write"],
    scheme: "bearer",
}
provide {
    vein.test.Harness.Runtime(h),
    vein.http.Authenticator.None,
    vein.test.StaticAuth(alice, "bearer"),
    TasksDispatcher(qc, search_route),
    vein.http.AuthLayer(policy),
} {
    vein.test.with_app(h) { app =>
        let res = app.post_json_of<CreateTaskInput>("/tasks", CreateTaskInput { title: "Demo" })
        let created = vein.test.expect_json<Task>(res, 201u16)?
        assert created.owner == "alice"
    }?
}
```

`vein.test.App` also provides `put_json`, `patch_json`, `delete`, and typed `put_json_of<T>`, `patch_json_of<T>`, and `query_json_of<T>`. Set `HarnessConfig { max_body_bytes: limit }` to test pre-buffering `413 Content Too Large` responses deterministically.

> **Tip:** `Harness.Runtime` already supplies a no-op `http.SseHub` — don't nest `http.SseHub.MemoryWithKey` in the same `provide` block.

## 3. Live SSE, WebSocket & `SIGTERM` `1001` Drain Tests

Use `with_live_tcp` or `with_live_unix` to test streaming protocols end-to-end with zero `sleep`:

```blood
provide { http.TlsNone, tls.Disabled } {
    let s_get = vein.test.open_sse_tcp(p, "/events/feed", .Some("10"))?
    let p_get = http.SseParser.new()
    vein.test.expect_sse_event(mut s_get, mut p_get, "welcome", "connected")?

    let s_qry = vein.test.open_sse_query_tcp(p, "/events/feed", "{\"room\":\"general\"}")?
    let p_qry = http.SseParser.new()
    vein.test.expect_sse_event(mut s_qry, mut p_qry, "welcome", "subscribed")?

    let ws1 = vein.test.connect_ws_tcp(p, "/ws/chat", "https://chat.example", .Some("vein.chat.v1"))?
    ws1.send_text("hello-realtime", deadline)?
    vein.test.expect_sse_event(mut s_get, mut p_get, "message", "hello-realtime")?

    // SIGTERM drains WS cleanly with 1001 Going Away.
    std.sys.Signals.Test.inject(.Term)
    vein.test.expect_ws_closed(mut ws1, http.WS_CLOSE_GOING_AWAY, deadline)?
}
```

> **macOS tip:** Keep Unix socket test paths short under `/tmp` (`std.r#test.TempDir.new_in("/tmp", "vs")`) to avoid the 104-byte `sun_path` limit.

## 4. `vein-cli` Quick Reference

```sh
vein new my-api --preset production-proxy --dry-run --json
vein map --registry-json openapi/registry.json --json
vein openapi --check --json
vein doctor --strict --json
vein guide realtime
vein --version
```

| Command | Key Flags | Exit Codes |
|---|---|---|
| `vein new <name>` | `--dir`, `--preset minimal\|production-proxy`, `--dry-run`, `--diff`, `--force`, `--json` | `0` ok / `2` usage / `3` refused |
| `vein map` | `--registry-json`, `--filter`, `--json` | `0` ok / `1` I/O error |
| `vein openapi` | `--registry-json`, `--out`, `--check`, `--dry-run`, `--json` | `0` ok / `2` drift |
| `vein doctor` | `--root`, `--strict`, `--json` | `0` ok / `2` strict security failure |
| `vein guide [topic]` | `list`, `core`, `config`, `auth`, `db`, `http-query`, `realtime`, `logging`, `tracing`, `middleware`, `testing`, `deploy`, `traps` | `0` ok |
| `vein completion [shell]` | `bash`, `zsh`, `fish`, `--json` | `0` ok |
