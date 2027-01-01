Vein has **zero SQL or Redis dependencies** — you bring Blood's `pkg/sql` (`sql.sqlite` or `sql.pg`) directly and wrap database access behind your own `shareable service`. That keeps your worker lanes safe, your error responses consistent, and your app free of framework lock-in.

## 1. Define a Row Model, Column Handles & Migrations

For multi-tenant tables, derive `sql.Row` and keep private typed column handles (`sql.Col<T>`) so every query enforces an explicit `owner` predicate:

```blood
@derive(Eq, Show, std.Json, sql.Row)
pub struct Task {
    pub id: i64
    pub owner: str
    pub title: str
    pub done: bool
}

priv struct TaskCols {
    id: sql.Col<i64>
    owner: sql.Col<str>
    title: sql.Col<str>
    done: sql.Col<bool>
}

priv fn task_cols() -> TaskCols fails { sql.Error } {
    TaskCols {
        id: sql.Col.new<i64>("tasks", "id")?,
        owner: sql.Col.new<str>("tasks", "owner")?,
        title: sql.Col.new<str>("tasks", "title")?,
        done: sql.Col.new<bool>("tasks", "done")?,
    }
}

priv fn fetch_task(cols: TaskCols, owner: str, id: i64) -> Option<Task> needs { sql.Db } fails { sql.Error } {
    sql"SELECT ${cols.id}, ${cols.owner}, ${cols.title}, ${cols.done} FROM tasks WHERE ${cols.owner} = $owner AND ${cols.id} = $id".query_opt<Task>()?
}
```

Map `sql.Error` cleanly to RFC 9457 `vein.core.Error` without threading `trace_id` through your store (log `.Internal { detail }` at the HTTP handler boundary with `ctx.correlation_id()`):

```blood
priv fn map_sql_error(err: sql.Error, op: str, resource: str, id: str) -> vein.core.Error {
    match err {
        .NotFound => vein.core.not_found(resource, id),
        .UniqueViolation | .ForeignKeyViolation | .Constraint => vein.core.conflict("sql_constraint", "database constraint violation"),
        .Busy | .Timeout => vein.core.unavailable("database busy"),
        .Connection => vein.core.unavailable("database unavailable"),
        _ => vein.core.internal("sql_${op}_${sql_error_class(err)}"),
    }
}
```

## 2. Single Long-Lived WAL SQLite Actor (`sql.sqlite.Open`)

Because Blood's `service sql.Db` is task-local (non-`shareable`), opening SQLite per request loses prepared-statement caching (`stmt_cache` hit rate drops to 0%) and pays repeated file-open overhead. Instead, run **one long-lived DB actor task** inside `scope` over a bounded `std.sync.Channel<DbCommand>` (capacity `64`) with non-blocking `try_send` (`503` on `.Full`/`.Closed`):

```blood
let open_opts = sql.sqlite.OpenOptions {
    readers: 0u64,                      // single writer (no idle reader handle)
    busy_ms: 1_500u64,                  // bounded inside readiness / termination budget
    stmt_cache: .Lru { cap: 64u64 },    // persistent across requests
}
provide { sql.sqlite.Open(db_path, open_opts) } {
    let _ = sql.migrate(migrations().view_of())? // WAL, synchronous=NORMAL, foreign_keys=ON set by Open
    // signal startup_ch -> .Ok(()), then serve DbCommand loop until cmd_ch closes
}
```

Expose both a `shareable service TaskStore` and a `vein.http.ReadinessCheck` layer backed by the actor:

```blood
pub layer TaskReadiness(db: TaskDb): vein.http.ReadinessCheck {
    fn check_name() -> str { "sqlite" }
    fn check() -> Result<(), str> { db.ping() }
}
```

Mount `TaskReadiness(db)` in an inner `provide` block inside `ServiceRuntime.Runtime(svc)` (with `ServiceOptions.readiness: .Some(ReadinessOptions { interval_ms: 2_000u64, max_stale_ms: 6_000u64 })`), then stop and join the actor after `svc.serve()` completes its 5-stage drain:

```blood
let db = TaskDb.new()
defer db.close() // Channel.close_drain releases any pending oneshot reply sinks
scope {
    let db_task = fork { run_task_db_actor(db_path, db) }
    match try db.wait_ready() {
        .Ok(()) => (),
        .Err(e) => { db.stop(); std.tasks.Task.join_ok(move db_task); fail e },
    }
    let rc = provide {
        vein.http.ServiceRuntime.Runtime(svc),
        http.SseHub.None,
        TaskStore.Actor(db),
        vein.http.Authenticator.None,
        vein.http.ProxyAuth(auth_cfg),
        TasksDispatcher(qc, search_route),
        vein.http.AuthLayer(policy),
    } {
        provide { TaskReadiness(db) } { svc.serve() }
    }
    db.stop()
    std.tasks.Task.join_ok(move db_task)
    rc
}
```

> **Single-actor ceiling:** One SQLite actor eliminates per-request file opens and keeps `stmt_cache` warm, while serializing queries on one task and sharing its 64-slot queue with `TaskReadiness` pings. Under sustained queue saturation, excess requests shed with `503` and `/readyz` flips unready. For multi-reader concurrent workloads, use PostgreSQL (`sql.pg.Pool`).

## 3. Tagged Queries & Atomic `sql.Update`

```blood
// Optional filter composition with sql.where_all + sql.opt
let filter = sql.where_all([
    sql.eq(cols.owner, owner),
    sql.opt(done_filter) { d => sql.eq(cols.done, d) },
])
let ord = sql.order_by([sql.asc(cols.id)])
sql"SELECT ${cols.id}, ${cols.owner}, ${cols.title}, ${cols.done} FROM tasks $filter $ord".query_as<Task>()?

// Insert returning the created row
sql"INSERT INTO tasks (${cols.owner}, ${cols.title}, ${cols.done}) VALUES ($owner, $title, false) RETURNING ${cols.id}, ${cols.owner}, ${cols.title}, ${cols.done}".returning_one<Task>()?

// Partial PATCH update returning the updated row
let u = sql.Update.new("tasks")?
u.set_if_some(cols.title.name(), title)?
u.set_if_some(cols.done.name(), done)?
if u.is_empty() {
    fetch_task(cols, owner, id)?
} else {
    u.where_eq(cols.owner.name(), sql.text(owner))?
    u.where_eq(cols.id.name(), sql.int(id))?
    u.returning_opt<Task>()?
}
```

## 4. Production PostgreSQL (`sql.pg.Pool`) & Readiness Tuning

The same `shareable service` + `ReadinessCheck` boundary scales directly to PostgreSQL:
- **Pooling (`pkg/pool`):** Use `sql.pg.Pool` / `sql.pg.Pooled` so worker threads check out live pooled connections concurrently (`pool.release_if_healthy` and idle eviction keep broken connections out of the pool).
- **TLS & Crypto Boundary (`ADR-009`/`ADR-026`):** Terminate PostgreSQL TLS externally in a local sidecar proxy (Cloud SQL Auth Proxy, PgBouncer, or WireGuard), connect `sql.pg` over loopback TCP or a Unix socket, and mount `provide { tls.Disabled, crypto.Unaudited }` around `sql.pg` (Tier 2 advisory for SCRAM-SHA-256 auth while keeping TLS out of the Blood process).
- **PgBouncer Transaction Pooling:** Set `stmt_cache: .Off` (`sql.StmtCache.Off`) when running behind PgBouncer in transaction-pooling mode; otherwise use `.Lru { cap: 64u64 }` with static `sql"..."` queries.
- **Multi-Replica Migrations:** Run `sql.migrate` in a pre-deploy migration Job or guard boot migrations with `pg_advisory_lock` so concurrent pod startups never race on DDL.
- **Scale-to-Zero Serverless Databases:** `ServiceOptions.readiness` defaults to `.None` (opt-in) because fixed-interval polling issues 1 query per `interval_ms` even at zero traffic. On scale-to-zero serverless Postgres tiers, tune `interval_ms` / `max_stale_ms` upward or leave background polling disabled so idle pings do not prevent auto-suspend.

Full working examples: [`examples/tasks-api`](https://github.com/lednhatkhanh/vein/tree/main/examples/tasks-api) and [`examples/auth-api`](https://github.com/lednhatkhanh/vein/tree/main/examples/auth-api).
