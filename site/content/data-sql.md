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

Map `sql.Error` cleanly to RFC 9457 `vein.core.Error`:

```blood
priv fn map_sql_error(err: sql.Error, resource: str, id: str, trace_id: str) -> vein.core.Error {
    match err {
        .NotFound => vein.core.not_found(resource, id),
        .UniqueViolation | .ForeignKeyViolation | .Constraint => vein.core.conflict("sql_constraint", "database constraint violation"),
        .Busy | .Timeout => vein.core.unavailable("database busy"),
        _ => vein.core.internal(trace_id),
    }
}
```

Run embedded migrations at startup with `sql.migrate`:

```blood
priv fn migrations() -> Vec<sql.Migration> {
    [
        sql.Migration {
            version: 1i64,
            name: "create_tasks",
            up: "CREATE TABLE IF NOT EXISTS tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL, title TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0); CREATE INDEX IF NOT EXISTS idx_tasks_owner ON tasks(owner);",
        },
    ]
}

pub fn init_db(db_path: str) needs { std.sys.Fs, std.sys.Clock, std.sys.Random } fails { vein.core.Error } {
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

## 2. Tagged Queries & Atomic `sql.Update`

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

## 3. Wrap Access in a `shareable service`

Because `sql.Db` connections are not shared directly across worker threads, expose a clean `shareable service` boundary that returns `vein.core.Error`:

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

Provide it right alongside `ServiceRuntime` in `main.blood`:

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

> **Error mapping tip:** Keep an inner `let inner: Result<T, sql.Error> = try { ... }` block inside `provide { sql.sqlite.Open(...) }` so query errors (like `UniqueViolation` → `409`) don't get swallowed into the outer connection-open `catch` (`503`).

## 4. Moving from SQLite to PostgreSQL

The same `shareable service` pattern works identically for PostgreSQL:
- On Blood `0.0.28`, `sql.sqlite` requires `caps: [.Clock, .Fs, .Random, .Stdio]` (`std.sys.Random` in your store `needs`).
- Swap `sql.sqlite.Open` for `sql.pg.Pool` / `sql.pg.Pooled` so connections are reused across requests.
- Use static `sql"..."` queries (with `sql.Col<T>` handles) rather than raw string SQL so pooled connections benefit from prepared-statement caching.
- If you run behind a transaction pooler like **PgBouncer**, set `sql.StmtCache.Off`.
- Terminate PostgreSQL TLS in a local sidecar proxy (PgBouncer, Cloud SQL Auth Proxy, or Envoy), connect `sql.pg` over loopback TCP or a Unix socket, and supply `provide { tls.Disabled, crypto.Unaudited }` around `sql.pg` (with `crypto.Unaudited` handling SCRAM-SHA-256 auth while `tls.Disabled` keeps TLS out of the Blood process).

Full working examples: [`examples/tasks-api`](https://github.com/lednhatkhanh/vein/tree/main/examples/tasks-api) and [`examples/auth-api`](https://github.com/lednhatkhanh/vein/tree/main/examples/auth-api).
