Vein keeps **zero SQL and zero Redis dependencies inside `pkg/vein/*`** (`ADR-002`). Applications wire Blood `v0.0.23`'s non-`(early)` `pkg/sql` (`sql.sqlite` / `sql.pg`) behind an app-owned `shareable service`.

## 1. Row Model, Column Handles, Migrations & Error Mapping (`store.blood`)

From `examples/tasks-api/store.blood`:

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

priv fn map_sql_error(err: sql.Error, resource: str, id: str, trace_id: str) -> vein.core.Error {
    match err {
        .NotFound => vein.core.not_found(resource, id),
        .UniqueViolation | .ForeignKeyViolation | .Constraint => vein.core.conflict("sql_constraint", "database constraint violation"),
        .Busy | .Timeout => vein.core.unavailable("database busy"),
        _ => vein.core.internal(trace_id),
    }
}

priv fn map_sql_result<T>(move res: Result<T, sql.Error>, resource: str, id: str, trace_id: str) -> Result<T, vein.core.Error> {
    match res {
        .Ok(v) => .Ok(v),
        .Err(e) => .Err(map_sql_error(e, resource, id, trace_id)),
    }
}

priv fn migrations() -> Vec<sql.Migration> {
    [
        sql.Migration {
            version: 1i64,
            name: "create_tasks",
            up: "CREATE TABLE IF NOT EXISTS tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL, title TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0); CREATE INDEX IF NOT EXISTS idx_tasks_owner ON tasks(owner);",
        },
    ]
}

pub fn init_db(db_path: str) needs { std.sys.Fs, std.sys.Clock } fails { vein.core.Error } {
    let migs = migrations()
    let open_res: Result<(), vein.core.Error> = try {
        provide { sql.sqlite.Open(db_path, sql.sqlite.OpenOptions {}) } {
            let _ = sql.migrate(migs.view_of())?
        }
        .Ok(())
    } catch {
        e => .Err(map_sql_error(e, "database", db_path, "init_db")),
    }
    match open_res {
        .Ok(()) => (),
        .Err(err) => fail err,
    }
}
```

## 2. Tagged Queries & Atomic `sql.Update` (`TaskStore.Sqlite`)

Keep `sql.sqlite.Open` errors separated from inner `sql.Error` failures via `map_sql_result`:

```blood
// list: optional filter composition with sql.where_all + sql.opt
let filter = sql.where_all([
    sql.eq(cols.owner, owner),
    sql.opt(done_filter) { d => sql.eq(cols.done, d) },
])
let ord = sql.order_by([sql.asc(cols.id)])
sql"SELECT ${cols.id}, ${cols.owner}, ${cols.title}, ${cols.done} FROM tasks $filter $ord".query_as<Task>()?

// create: SQLite >= 3.23.0 supports the false boolean literal
sql"INSERT INTO tasks (${cols.owner}, ${cols.title}, ${cols.done}) VALUES ($owner, $title, false) RETURNING ${cols.id}, ${cols.owner}, ${cols.title}, ${cols.done}".returning_one<Task>()?

// update: single-statement PATCH with RFC 7396 empty {} read fallback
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

## 3. Service Boundary (`shareable service TaskStore`)

```blood
pub shareable service TaskStore {
    fn list(owner: str, done_filter: Option<bool>, trace_id: str) -> Vec<Task> fails { vein.core.Error }
    fn get(owner: str, id: i64, trace_id: str) -> Task fails { vein.core.Error }
    fn create(owner: str, title: str, trace_id: str) -> Task fails { vein.core.Error }
    fn update(owner: str, id: i64, title: Option<str>, done: Option<bool>, trace_id: str) -> Task fails { vein.core.Error }
    fn delete(owner: str, id: i64, trace_id: str) -> bool fails { vein.core.Error }
    fn search(owner: str, q: str, trace_id: str) -> Vec<Task> fails { vein.core.Error }
}
```

## 4. Provide `TaskStore.Sqlite` in `main.blood`

```blood
let db_lock = std.sync.Shared.new_mutex<bool>(false)
defer std.sync.Shared.release_mutex(move db_lock)
provide {
    vein.http.ServiceRuntime.Runtime(svc),
    http.SseHub.None,
    TaskStore.Sqlite(db_path, db_lock),
    vein.http.Authenticator.None,
    vein.http.ProxyAuth(auth_cfg),
    TasksDispatcher(qc),
    vein.http.AuthLayer(policy),
} {
    svc.serve()
}
```

## 5. Production Boundaries

Distinguish **durable `pkg/sql` patterns** (`shareable service`, explicit `owner` predicates, dialect-neutral `sql"..."` queries, `map_sql_error`, and `sql.pg.Pool`/`sql.pg.Pooled` for PostgreSQL) from **example-only SQLite shortcuts** in `examples/tasks-api/store.blood` (per-call `sql.sqlite.Open`, non-reentrant `Shared<Mutex<bool>>` serialization, single-writer WAL with `readers == 0`, and no cross-request connection pooling).

### Service Boundary & Worker Lanes

`sql.Db` is not `shareable`, so it cannot cross worker threads directly under `vein.http`'s `WorkerHandler` (`ADR-003`). Wrap database access inside an app-owned `shareable service` (such as `TaskStore`) that provides `sql.sqlite.Open` or `sql.pg.Pool`/`sql.pg.Pooled` inside each call and maps `sql.Error` to `vein.core.Error` before returning.

Because Blood `v0.0.23` closures cannot borrow a service provided inside their callee, keep the inner `let inner: Result<T, sql.Error> = try { ... }` block inside `provide { sql.sqlite.Open(...) }` and pass it to `map_sql_result` so query/builder `?` errors never leak into the outer `Open` `catch` (`503 database unavailable`). Never call `TaskStore.get` inside `TaskStore.update` while holding the non-reentrant `db_lock`; share a non-locking `fetch_task` helper instead.

### Multi-Tenant Column Safety

Reserve `@derive(sql.Table)` for single-tenant tables. On multi-tenant tables, use `@derive(sql.Row)` with private `sql.Col.new<T>` column handles (`TaskCols`) so primary-key-only helpers (`find`, `update`, `delete`) do not exist on the type and every `SELECT`, `UPDATE`, and `DELETE` enforces an explicit `owner` predicate.

### Prepared-Statement Caching

Raw string helpers (`sql.query_as`, `sql.query_one`, `sql.query_opt`, `sql.exec`) hardcode `stmt_id = 0` and bypass prepared-statement caching. Static-shape `sql"..."` queries (with literal table name `tasks` and `sql.Col<T>` handles) and static-shape `sql.Update` builders assign deterministic non-zero `wyhash` `stmt_id`s (`PrepareMode.Auto`) that are cache-eligible on reused or pooled connections (`sql.pg.Pool` or a long-lived `sql.sqlite.Open`).

In `examples/tasks-api/store.blood`, opening and closing `sql.sqlite.Open` per call gives a `0%` cross-request LRU cache hit rate by design. When running `sql.pg.Pool` behind transaction-pooled proxies such as PgBouncer, configure `sql.StmtCache.Off`.

### PostgreSQL Sidecar TLS (ADR-009)

While Blood crypto and TLS remain unaudited (`ADR-009`), terminate PostgreSQL TLS and authentication in a local sidecar proxy (PgBouncer, Cloud SQL Auth Proxy, or Envoy), optionally reached over a Unix domain socket, and connect `sql.pg` to that local endpoint over plaintext.

### Static .sql Codegen Boundaries

Blood `v0.0.23` `std.meta` derivers are pure (`fn(std.meta.Schema) -> std.meta.DerivePlan`, zero `.Net`/`.Fs`) and Blood has no expression proc-macros, so compile-time live-DB `sqlx::query!()` macros cannot run. For `.sql`-file static type safety across PostgreSQL or SQLite, use a future standalone `sqlc-gen-blood` package (outside Vein) once available.

## 6. Build, Run & Export OpenAPI

```sh
blood build --dev examples/tasks-api -o /tmp/tasks-api
TASKS_DB_PATH=/tmp/tasks.db /tmp/tasks-api
/tmp/tasks-api --export-openapi
vein guide db
```
