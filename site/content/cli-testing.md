Test HTTP, `QUERY`, auth, validation, SQL, SSE, and WebSockets deterministically with **zero `sleep`** using `vein.test`.

## 1. Socket-Free Dual-Lane Tests (`Harness` + `with_app`)

From `examples/tasks-api/tasks_tests.blood` (`TestExchange(config, compiled)` compiles routes once per `with_app`):

```blood
let h = vein.test.Harness.new(vein.test.HarnessConfig { ready: true })
defer h.close()

provide {
    std.sys.Clock.Test,
    std.sys.Random.Fixed,
    vein.test.Harness.Runtime(h),
    TaskStore.Sqlite(db_path, db_lock),
    vein.http.Authenticator.None,
    vein.http.ProxyAuth(auth_cfg),
    TasksDispatcher(qc),
    vein.http.AuthLayer(policy),
} {
    vein.test.with_app(h) { app =>
        vein.test.expect_status(app.get("/healthz"), 200u16)?
        vein.test.expect_problem(app.get("/tasks"), 401u16, "unauthenticated")?

        let created_res = app.call(
            http.TestReq.post("/tasks")
                .header("X-Vein-Proxy-Secret", "edge-task-secret")
                .header("X-Auth-Subject", "alice")
                .header("X-Auth-Scopes", "tasks:read tasks:write")
                .header("Content-Type", "application/json")
                .body_json("{\"title\":\"Ship Vein v0.2.0\"}")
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

## 2. Live Realtime SSE / WebSocket / `SIGTERM` `1001` Drain Tests

From `examples/realtime-chat/realtime_tests.blood`:

```blood
let s_get = vein.test.open_sse_tcp(p, "/events/feed", .Some("10"))?
let p_get = http.SseParser.new()
vein.test.expect_sse_event(mut s_get, mut p_get, "welcome", "connected")?

let s_qry = vein.test.open_sse_query_tcp(p, "/events/feed", "{\"room\":\"general\"}")?
let p_qry = http.SseParser.new()
vein.test.expect_sse_event(mut s_qry, mut p_qry, "welcome", "subscribed")?

let ws1 = vein.test.connect_ws_tcp(p, "/ws/chat", "https://chat.example", .Some("vein.chat.v1"))?
ws1.send_text("hello-realtime", deadline)?
vein.test.expect_sse_event(mut s_get, mut p_get, "message", "hello-realtime")?

// SIGTERM drains WS with 1001 Going Away.
std.sys.Signals.Test.inject(.Term)
vein.test.expect_ws_closed(mut ws1, http.WS_CLOSE_GOING_AWAY, deadline)?
```

> On macOS, keep Unix socket test paths short under `/tmp`: `std.r#test.TempDir.new_in("/tmp", "vs")`.

## 3. `vein-cli` Quick Reference

```sh
vein new my-api --preset production-proxy --dry-run --json
vein map --registry-json openapi/registry.json --json
vein openapi --check --json
vein doctor --strict --json
vein guide realtime
vein --version
```

| Command | Flags | Exit Codes |
|---|---|---|
| `vein new <name>` | `--dir`, `--preset`, `--dry-run`, `--diff`, `--force`, `--json` | `0` ok / `3` refused |
| `vein map` | `--registry-json`, `--filter`, `--json` | `0` ok / `1` io error |
| `vein openapi` | `--registry-json`, `--out`, `--check`, `--dry-run`, `--json` | `0` ok / `2` drift |
| `vein doctor` | `--root`, `--strict`, `--json` | `0` ok / `2` strict fail (incl. `ADR-002` SQL/Redis dep ban) |
| `vein guide [topic]` | `core`, `config`, `auth`, `db`, `http-query`, `realtime`, `testing`, `traps` | `0` ok |
