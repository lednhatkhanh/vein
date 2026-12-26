# Vein SQL Baseline: Blood `pkg/sql` in `tasks-api` & Aligned SQL Strategy

* **Author:** Khanh Le
* **Status:** Implemented
* **Date:** 2026-12-26
* **Linked Issue / Milestone:** [`lednhatkhanh/vein#10`](https://github.com/lednhatkhanh/vein/issues/10) (`Backlog — Future Tracks`)

--------------------------------------------------------------------------------

## Overview

Vein keeps zero SQL and zero Redis dependencies inside `pkg/vein/*` and `cmd/vein-cli` ([`ADR-002`](../DECISIONS.md#adr-002)). Applications wire Blood `v0.0.23`'s built-in `pkg/sql` (`sql.sqlite` and `sql.pg`) behind an application-owned `shareable service` (a capability boundary safe to pass across worker threads).

This design upgrades Vein's reference SQL service ([store.blood](../../examples/tasks-api/store.blood)) to use Blood `v0.0.23`'s `pkg/sql` features directly. Only `@derive(sql.Row)` runs at compile time; `sql"..."`, `sql.Col.new<T>`, `sql.where_all`, `sql.opt`, and `sql.Update` are runtime builder APIs.

This design also aligns Vein's CLI guide, documentation site, philosophy doc, roadmap, and Issue `#10` to retire the broad `marrow.{schema,query,migrate,driver,sqlite,pg,test}` + `marrow-cli` plan. Standalone `.sql`-file codegen (`sqlc-gen-blood`) is recorded only as a future standalone `sqlc-gen-blood` package (outside Vein).

## The Problem

Four gaps remain in Vein's current SQL reference code and documentation:

1. **`examples/tasks-api/store.blood` underuses Blood `v0.0.23` `pkg/sql` and duplicates row/query boilerplate.**
   * All six store methods call raw string queries (`sql.query_as`, `sql.query_one`, `sql.query_opt`, `sql.exec`), which hardcode `stmt_id = 0` (ineligible for prepared-statement caching even on reused connections) and hardcode SQLite `?` placeholders instead of dialect-neutral `sql"..."` tagged queries.
   * `store.blood` defines a duplicate private `TaskRow` struct with `done: i64` and a manual `row_to_task` converter, even though Blood `v0.0.23`'s `FromVal for bool` (external `pkg/sql/value.blood`) decodes SQLite `0`/`1` integers directly.
   * `TaskStore.list` duplicates the full `SELECT` query across `Option<bool>` branches instead of composing optional filters with `sql.where_all` and `sql.opt`.
   * `TaskStore.update` executes two statements (a `SELECT` followed by an `UPDATE`) instead of a single atomic tenant-scoped `sql.Update` with `RETURNING`.
2. **Repo documentation and site pages advertise a retired `marrow.*` SQL stack.**
   * `docs/PHILOSOPHY.md`, `ROADMAP.md`, `PLAN.md`, `README.md`, `cmd/vein-cli/guide.blood`, `site/content/packages.md`, `site/content/http-query.md`, `site/home_view.blood`, `site/layout.blood`, and Issue `#10` still reference `marrow.{schema,query,migrate,driver,sqlite,pg,test}` and `marrow-cli`. Blood `v0.0.23`'s `pkg/sql` already provides drivers, query builders, derives, batching, transactions, and embedded migrations.
3. **`site/content/data-sql.md` and `vein guide db` omit production boundaries.**
   * Neither explains why `sql.Db` is not `shareable` and must sit behind an app-owned `shareable service` under `vein.http`'s `WorkerHandler` (the bounded worker-pool lane handler, [`ADR-003`](../DECISIONS.md#adr-003)), why per-call `sql.sqlite.Open` yields a `0%` cross-request prepared-statement cache hit rate, why primary-key-only `@derive(sql.Table)` helpers (`find`/`update`/`delete`) must not be used directly on multi-tenant routes (`owner` isolation), or why `sql.pg` requires external TLS/auth termination (local sidecar such as PgBouncer, Cloud SQL Auth Proxy, or Envoy, optionally reached over a Unix domain socket) under [`ADR-009`](../DECISIONS.md#adr-009) while Blood crypto/TLS remains unaudited.
4. **No documented boundary for teams expecting `.sql`-file static type safety.**
   * Developers expecting Rust `sqlx::query!()` need a brief explanation of why Blood `std.meta` cannot run live-DB compile-time macros, how far `pkg/sql` reaches today, and why `.sql`-file codegen belongs in a future standalone `sqlc-gen-blood` package (outside Vein).

## Goals

* **Preserve [`ADR-002`](../DECISIONS.md#adr-002) and [`ADR-009`](../DECISIONS.md#adr-009) unchanged:** Keep zero SQL, driver, or TLS dependencies in `pkg/vein/*` and `cmd/vein-cli`, and add zero new workspace packages or `workspace.blood` `grants`.
* **Upgrade `examples/tasks-api/store.blood` and `examples/tasks-api/tasks_tests.blood` onto Blood `v0.0.23` `pkg/sql`:**
  * Derive `@derive(Eq, Show, std.Json, sql.Row)` directly on `pub struct Task` with private typed `sql.Col<T>` handles (`TaskCols` via `sql.Col.new<T>("tasks", ...)`), deleting `TaskRow` and `row_to_task` and keeping tenant-unsafe PK-only `@derive(sql.Table)` helpers off `Task`.
  * Replace raw string queries with static-shape, dialect-neutral `sql"..."` tagged queries and single-statement `sql.Update` (exact method sequences in Detailed Implementation Plan).
  * Separate `sql.sqlite.Open` errors (`503`) from inner `sql.Error` (`map_sql_error`) via a private `map_sql_result` helper (Blood `v0.0.23` closures cannot borrow `sql.Db` provided inside a callee), and share a non-locking `fetch_task` helper between `get` and empty-`PATCH {}`.
  * Expand `examples/tasks-api/tasks_tests.blood` with ordered assertions covering unfiltered `list`, single-field and empty `PATCH {}`, missing IDs, and cross-tenant `404` checks.
  * Preserve `examples/tasks-api/registry.json` and `examples/tasks-api/openapi.json` byte-for-byte with zero HTTP wire or OpenAPI breaking changes.
* **Align SQL documentation, CLI guide, site pages, philosophy doc, and tracker:**
  * Make `site/content/data-sql.md` the single detailed guide matching the refactored `store.blood` code and documenting all five production boundaries (including `sql.pg.Pool`/`sql.pg.Pooled` guidance and the `0%` hit rate on per-call `Open`).
  * Condense `cmd/vein-cli/guide.blood` (`vein guide db`) to a three-sentence summary pointing to `/docs/data-sql`, and update `cmd/vein-cli/cli_tests.blood` to reject `marrow`.
  * Retire `marrow.*` / `marrow-cli` across `docs/PHILOSOPHY.md`, `README.md`, `PLAN.md`, `ROADMAP.md`, `site/content/packages.md`, `site/content/http-query.md`, `site/home_view.blood`, `site/layout.blood`, and GitHub Issue `#10`, while keeping optional multi-replica Redis (`QueryHandleStore`, the deferred multi-replica handle store for `303 Location`/`Content-Location` `QUERY` handles, and distributed rate limiting) linked to `#10`.
* **Pass finish gates:** Pass `./scripts/check.sh` and `./scripts/security-check.sh` offline (zero external database server).

## Non-Goals

* **No new SQL or migration packages in Vein:** Do not create `pkg/vein/sql`, `pkg/vein/migrate`, `cmd/vein-sql`, or `tools/sqlgen`.
* **No `sqlc-gen-blood` implementation in this repo:** `.sql`-file codegen belongs in a future standalone `sqlc-gen-blood` package (outside Vein).
* **No PostgreSQL runtime adapter or live Postgres CI container:** `examples/tasks-api` stays on `sql.sqlite` so `./scripts/check.sh` stays offline.
* **No worker-lane channel actor refactor for `sql.sqlite`:** Keep `TaskStore.Sqlite`'s per-call `sql.sqlite.Open` + `Shared<Mutex<bool>>` lifecycle rather than building a custom DB actor framework.
* **No `LIKE` wildcard escaping change:** `sql.like` binds `pattern` verbatim without escaping `%`/`_`; changing search wildcard semantics belongs in a separate issue.
* **No changes to `tasks-api` HTTP routes, `ProxyAuth` scopes, or `QueryCache` behavior:** Existing wire contracts and OpenAPI `3.2.0` artifacts remain unchanged.

## Critical User Journeys (CUJs)

### CUJ 1: Developer or Coding Agent Adopting `pkg/sql` From Vein's Reference Example and Docs

* **Given**: A developer or coding agent inspects [store.blood](../../examples/tasks-api/store.blood), reads `/docs/data-sql`, or runs `vein guide db` on Blood `v0.0.23`.
* **When**: They build a tenant-scoped CRUD service.
* **Then**: They see a clear separation between:
  * **Durable `pkg/sql` patterns:** `shareable service` boundary, `@derive(sql.Row)` + `sql.Col.new<T>` for multi-tenant tables (`@derive(sql.Table)` reserved for single-tenant tables), explicit `owner` predicates, dialect-neutral `sql"..."` tagged queries (assigning cache-eligible `PrepareMode.Auto` `stmt_id`s on reused/pooled connections), `map_sql_error`, `sql.pg.Pool`/`sql.pg.Pooled` for Postgres, and [`ADR-009`](../DECISIONS.md#adr-009) external TLS termination.
  * **Example-only SQLite shortcuts:** per-call `sql.sqlite.Open` (`0%` cross-request LRU cache hit rate), non-reentrant `Shared<Mutex<bool>>` serialization, single-writer WAL (`readers == 0`), and no cross-request connection pooling.

### CUJ 2: Tenant-Scoped CRUD, Partial Update, and Cached `QUERY` on `tasks-api`

* **Given**: The refactored `examples/tasks-api` test harness running against an isolated SQLite database (`TempDir.new_in("/tmp", "vt")`) with `ProxyAuth` enforcing `tasks:read` and `tasks:write` scopes.
* **When**: `alice` creates a task, lists with and without `?done`, patches `title` alone, `done` alone, and `{}` (RFC 7396 no-op read fallback), searches via RFC 10008 `QUERY /tasks/search`, and deletes the task, while `bob` attempts cross-tenant read/update/delete/search on `alice`'s task and patches a missing ID.
* **Then**: All operations return HTTP statuses and JSON payloads matching `v0.1.0`, `bob` receives `404` on single-item operations and empty results on `list`/`search`, `QueryCache` hits on repeat canonicalized `QUERY` requests, and zero raw SQLite `?` placeholder strings remain in `store.blood`.

### CUJ 3: Clean Repo Hygiene, Roadmap Alignment, and Offline Static Docs Export

* **Given**: The Vein workspace after applying these changes.
* **When**: `./scripts/check.sh` and `./scripts/security-check.sh` run offline in CI.
* **Then**: `fmt-check.sh`, `blood check`, `blood lint`, `blood lint --dead` (`0` dead definitions across the workspace), `blood test`, `vein doctor --strict`, OpenAPI/registry drift checks on `examples/tasks-api`, and `vein-docs --export-static` pass, with zero remaining active references to retired `marrow.*` / `marrow-cli` outside historical archive notes (`ROADMAP.md` `P3-6` and frozen historical ADRs in `docs/DECISIONS.md`).

--------------------------------------------------------------------------------

## Technical Plan (Architecture)

### High-Level Architecture & Boundary Flow

```text
HTTP / QUERY Request (ProxyAuth -> Principal { subject, scopes })
        |
        v
TasksDispatcher (shareable service vein.http.Dispatcher, unchanged)
        |  vein.trace.in_span_result("tasks.store.*", .Internal)
        v
TaskStore (app-owned shareable service, unchanged signature)
        |  TaskStore.Sqlite(db_path, db_lock)
        v
map_sql_result inside provide { sql.sqlite.Open(...) } (locks db_lock per call)
        |  Open failure     -> vein.core.unavailable("database unavailable") (503)
        |  Inner sql.Error  -> map_sql_result -> map_sql_error(err, resource, id, trace_id)
        |  Note: per-call Open => 0% cross-request LRU stmt cache hit rate
        v
@derive(Eq, Show, std.Json, sql.Row) on Task + private TaskCols (sql.Col.new<T>)
        |-- Static-shape sql"..." tagged queries (PrepareMode.Auto stmt_id;
        |   cache-eligible on reused/pooled connections, e.g., sql.pg.Pool)
        |-- Private non-locking fetch_task (shared by get & empty PATCH {})
        +-- Single-statement sql.Update (non-empty PATCH, auto-cached via
            update_stmt_id, returning_opt<Task>() defaults to Task.columns())

Boundary Invariants (Zero Changes):
  pkg/vein/*       -> 0 SQL deps, 0 driver deps, 0 TLS deps (ADR-002, ADR-009)
  cmd/vein-cli     -> deps: [vein.core] only (zero .Net, zero SQL)
  tasks-api wire   -> registry.json & openapi.json byte-identical
```

`Dispatcher` is `vein.http`'s request-handling service interface implemented by `TasksDispatcher`.

### Component Design

#### 1. Model & Column Handles (`examples/tasks-api/store.blood`)

* Derive `@derive(Eq, Show, std.Json, sql.Row)` directly on `pub struct Task`, deleting `priv struct TaskRow` and `priv fn row_to_task`.
* Blood `v0.0.23`'s `sql.FromVal for bool` (external `pkg/sql/value.blood`) decodes both `Val.Bool` and SQLite `Val.Int(0/1)`; `sql.ToVal for bool` binds as `1`/`0` on `sql.sqlite`.
* Keep `@derive(sql.Table)` off multi-tenant `Task` so tenant-unsafe primary-key-only helpers (`find`, `update`, `delete`) do not exist on the type.
* Define a private `TaskCols` struct (`id: sql.Col<i64>`, `owner: sql.Col<str>`, `title: sql.Col<str>`, `done: sql.Col<bool>`) constructed by `priv fn task_cols() -> TaskCols fails { sql.Error }` via `sql.Col.new<T>("tasks", ...)?`.
* Use literal table name `tasks` in `sql"..."` queries and `sql.Update.new("tasks")?` rather than dynamic-shape `sql.ident`, keeping every query static-shape for `PrepareMode.Auto` `wyhash` `stmt_id` assignment.

#### 2. Error Separation, Deadlock Prevention & Query Composition (`examples/tasks-api/store.blood`)

* Extract `priv fn map_sql_result<T>(move res: Result<T, sql.Error>, resource: str, id: str, trace_id: str) -> Result<T, vein.core.Error>` (Blood `v0.0.23` closures cannot borrow `sql.Db` provided inside a callee). Inside each method's `std.sync.Shared.with_mutex(db_lock)` and `provide { sql.sqlite.Open(db_path, sql.sqlite.OpenOptions {}) }`:
  * Open failures return `vein.core.unavailable("database unavailable")` (`503`).
  * Inner `sql.Error` failures (including `?` from `task_cols()`, `sql.Update.new`, `set_if_some`, `where_eq`, and query execution) are captured in `let inner: Result<T, sql.Error> = try { ... }` and routed through `map_sql_result` -> `map_sql_error(e, resource, id_str, trace_id)`.
* Extract `priv fn fetch_task(cols: TaskCols, owner: str, id: i64) -> Option<Task> needs { sql.Db } fails { sql.Error }`, shared by `get` and `update`'s `if u.is_empty()` branch inside the already-locked `provide { sql.sqlite.Open(...) }` block. Never call `TaskStore.get` inside `TaskStore.update` (deadlocks non-reentrant `db_lock`).
* Compose all six methods using `sql"..."` tagged queries and `sql.Update` (exact signatures and per-method sequences in Detailed Implementation Plan, Target File 1).
* Keep `init_db` and the version-1 `sql.Migration` SQL string unchanged so existing SQLite DB files do not trigger `sql.Error.MigrationMismatch`.
* Keep `pub shareable service TaskStore`, `TaskStore.Sqlite`'s signature/`db_lock`/`Open` wrapper, and `map_sql_error` unchanged at their external boundary. `examples/tasks-api/{package,main,app,schema}.blood`, `registry.json`, and `openapi.json` require zero edits.

#### 3. Test Coverage (`examples/tasks-api/tasks_tests.blood`)

* Keep existing assertions intact and insert ordered assertions before step 7 (`alice` `DELETE`) so `done: false` and `"Vein"` remain intact for earlier checks (exact 7-step sequence in Detailed Implementation Plan, Target File 2).

#### 4. Documentation, CLI Guide, Site & Tracker Alignment

* **`site/content/data-sql.md`** is the single detailed SQL guide: it syncs the `store.blood` snippet and migration SQL (including `CREATE INDEX IF NOT EXISTS idx_tasks_owner ON tasks(owner);`), distinguishes durable `pkg/sql` patterns (`shareable service`, `sql.pg.Pool`/`sql.pg.Pooled`, `@derive(sql.Table)` for single-tenant vs. `@derive(sql.Row)` + `sql.Col.new<T>` for multi-tenant) from example-only SQLite shortcuts (per-call `Open` `0%` hit rate, `Mutex<bool>`), and covers `ADR-009` sidecar TLS termination, `StmtCache.Off` behind PgBouncer, and why `std.meta` cannot run live-DB `sqlx::query!()` macros (with one brief note pointing `.sql`-file codegen to a future standalone `sqlc-gen-blood` package outside Vein).
* **`cmd/vein-cli/guide.blood` (`"db"` topic)** is condensed to a three-sentence summary pointing to `/docs/data-sql` (exact text in Detailed Implementation Plan, Target File 3).
* **Active docs & site navigation** (`docs/PHILOSOPHY.md`, `README.md`, `PLAN.md`, `ROADMAP.md`, `site/content/packages.md`, `site/content/http-query.md`, `site/home_view.blood`, `site/layout.blood`) retire `marrow.*` / `marrow-cli` and focus on Blood `pkg/sql` today plus optional multi-replica Redis (`QueryHandleStore` / rate limiting). Historical ADRs in `docs/DECISIONS.md` (`ADR-002`, `ADR-018`, `ADR-019`) and `ROADMAP.md` `P3-6` remain frozen as historical record. `site/site_tests.blood:83` asserts `"v0.2+ EXTENSIONS"` (not `marrow.*`) and requires no edit.

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: Vein-Tied Blood-Native Live-DB `PREPARE`/`DESCRIBE` Codegen (`cmd/vein-sql` + Snapshot IR)

* **Pros:** Zero external `sqlc` binary dependency; verifies queries directly against a live PostgreSQL instance and emits plain `.blood` structs/functions calling `pkg/sql`.
* **Cons:**
  * Blood `v0.0.23` `pkg/sql` (`service Db`) exposes zero `PREPARE`/`DESCRIBE` metadata (`Rows` returns only column names and `Record` values), forcing a custom PostgreSQL v3 wire-protocol client.
  * `sql.pg` relies on unaudited Blood crypto/TLS (conflicts with [`ADR-009`](../DECISIONS.md#adr-009)).
  * Wire `RowDescription` + `pg_attribute.attnotnull` yields unsound non-null types on `LEFT JOIN`s and expressions.
  * `pkg/sql` lacks built-in `uuid`/`timestamptz`/`numeric`/`jsonb`/enum codecs and rejects `Vec<T != u8>` in `@derive(sql.Row)`.
  * Offline snapshot checks produce false greens on unregenerated migration edits, and inline Blood `sql.migrate` creates a build-order cycle (codegen needs the migrated schema, while the app binary containing `sql.migrate` needs the generated code).
  * SQLite (`bsqlite.Statement`) exposes no parameter types or column nullability.
* **Reason for Rejection:** Six architectural, soundness, and security blockers make a Blood-native live-DB introspector impractical on Blood `v0.0.23`.

### Alternative B: Bundle `sqlc-gen-blood` Inside the Vein Repository Now

* **Pros:** Provides `.sql`-file static type safety for PostgreSQL (via `sqlc`'s `libpg_query` parser) and SQLite (via `sqlc`'s separate SQLite parser), `LEFT JOIN` nullability inference, offline dev/CI, and optional live-DB verification via `sqlc` `database.uri`.
* **Cons:** Couples a general-purpose Blood `pkg/sql` code generator to Vein's repository, CI, and release lifecycle, and adds an external Go tool (`sqlc`) dependency before Vein's own reference example uses Blood `pkg/sql` directly.
* **Reason for Rejection:** Any Blood `pkg/sql` project can use a future standalone `sqlc-gen-blood` package (outside Vein) without expanding Vein's scope or CI dependencies.

### Alternative C: Broad Standalone `marrow.*` SQL Stack (`schema`, `query`, `migrate`, `driver`, `sqlite`, `pg`, `test`, `marrow-cli`)

* **Pros:** Full control over drivers, query builders, schema DSL, and testing helpers.
* **Cons:** Duplicates Blood `v0.0.23`'s built-in `pkg/sql`, `sql.sqlite`, and `sql.pg` (drivers, query builders, `@derive(sql.Table)`/`sql.Row`/`sql.Params`/`sql.Patch`, `Batch`, `Tx`, `SlowLog`, `QueryBudget`, `Recorder`, and `sql.migrate`), violating Principle 4 in [docs/PHILOSOPHY.md](../PHILOSOPHY.md) ("build only what Blood lacks") and increasing upgrade maintenance under [`ADR-001`](../DECISIONS.md#adr-001).
* **Reason for Rejection:** Duplicates first-party Blood `pkg/sql` capabilities.

### Alternative D: Separate Blood Migration Module (`vein.migrate` / `marrow.migrate`)

* **Pros:** Could add file-based `.sql` migration loading, multi-replica Postgres advisory locks, and non-transactional DDL (`CREATE INDEX CONCURRENTLY`) in Blood.
* **Cons:** Blood's `sql.migrate` covers single-runner embedded migrations (checksums, lexical preflight, atomic `tx_write`), while language-agnostic tools (`atlas`, `goose`, `dbmate`) already cover multi-replica advisory locks, `.sql` directories, and non-transactional DDL.
* **Reason for Rejection:** Existing tools (`sql.migrate` for single-runner deploys; `atlas`/`goose`/`dbmate` for multi-replica Postgres) already cover these cases without Vein-specific migration tooling.

### Alternative E: Thin `vein.sql` Runtime Adapter Package Inside `pkg/vein/sql/`

* **Pros:** Centralizes `sql.Error` -> `vein.core.Error` mapping, `vein.trace` child spans, and `vein.config` DB URL decoding in one package.
* **Cons:** Requires amending [`ADR-002`](../DECISIONS.md#adr-002) (zero SQL dependencies in `pkg/vein/*`), cannot make non-`shareable` `sql.Db` directly `shareable` without a custom channel actor that risks serializing concurrent Postgres pools, and risks duplicating upstream Blood changes if `sql.Db` later becomes `shareable` or gains OTel hooks.
* **Reason for Rejection:** Keeping `pkg/vein/*` SQL-free and improving Vein's reference example and guide avoids premature framework abstraction.

### Alternative F: Compile-Time Live-DB Macros (`sqlx::query!()`) or Inline `.blood` SQL CLI Verification

* **Pros:** Single-file authoring inside `.blood` source files.
* **Cons:** Blood `v0.0.23` `std.meta` derivers are pure (`fn(std.meta.Schema) -> std.meta.DerivePlan`, zero `.Net`/`.Fs`) and Blood has no expression proc-macros, so `sqlx::query!()` cannot run. Verifying inline SQL strings via an external CLI still forces manual struct definitions and query registration.
* **Reason for Rejection:** `sqlx::query!()` is unsupported in Blood `v0.0.23`, and inline CLI checks do not remove manual parameter/row boilerplate.

### Alternative G: Reject Empty `PATCH /tasks/{id}` `{}` With `422` in `app.blood`

* **Pros:** Removes the `if u.is_empty()` read fallback inside `TaskStore.update` and validates non-empty patches via `vein.core.Violations`.
* **Cons:** Changes `v0.1.0` HTTP behavior for `{}` from `200`/`404` to `422`, diverging from RFC 7396 Section 2 (which defines `{}` as a valid no-op merge patch) and breaking the Non-Goal of preserving `tasks-api` HTTP contracts.
* **Reason for Rejection:** The RFC 7396 no-op read fallback (`fetch_task`) preserves `v0.1.0` HTTP semantics with zero changes to `app.blood`.

--------------------------------------------------------------------------------

## Non-Functional Requirements

* **Security & Tenant Isolation:** Every query in `examples/tasks-api/store.blood` MUST remain parameterized (zero string interpolation of user input into SQL text; zero `sql.frag`/`sql.unsafe_raw` with untrusted input) and MUST enforce `owner = $owner` on every `SELECT`, `UPDATE`, and `DELETE`. [`ADR-002`](../DECISIONS.md#adr-002) and [`ADR-009`](../DECISIONS.md#adr-009) remain unchanged, and `vein doctor --strict` must pass with zero errors.
* **Statement Eligibility & Update Efficiency:** Static-shape `sql"..."` queries with `sql.Col<T>` handles and literal table name `tasks` assign deterministic non-zero `wyhash` `stmt_id` values (`PrepareMode.Auto`) that are cache-eligible on reused/pooled connections (`sql.pg.Pool` or a long-lived `sql.sqlite.Open`). Moving `TaskStore.update` to `sql.Update ... RETURNING` cuts non-empty updates from two SQLite statements to one.
* **Compatibility & Rollback:** Keeping `init_db`'s version-1 migration SQL string, `TaskStore`'s `shareable service` signatures, `tasks-api`'s HTTP wire behavior, and `examples/tasks-api/{registry,openapi}.json` unchanged guarantees zero breaking changes. Repo edits roll back via `git revert`; external `gh issue edit 10` in Phase 3 is not undone by `git revert`.

## Risks & Mitigations

* **`db_lock` serialization & per-call `Open` (`0%` LRU cache hit rate):** Acceptable for the offline SQLite example; `site/content/data-sql.md` and `vein guide db` document this explicitly and direct production services to `sql.pg.Pool` or a long-lived `sql.sqlite.Open`.
* **`sql.Update` `?` error masking:** Calling fallible `sql.Update` / `sql.Col.new` methods with `?` inside the old outer `catch` block would convert `sql.Error` into HTTP `503`. Mitigated by wrapping inner `sql.Error` calls in `let inner: Result<T, sql.Error> = try { ... }` and routing them through `map_sql_result` -> `map_sql_error`, keeping the outer `catch` for `sql.sqlite.Open` failures (`503`).
* **Non-reentrant `db_lock` deadlock on empty `PATCH {}`:** Calling `TaskStore.get` from `TaskStore.update` would re-acquire `db_lock` and deadlock. Mitigated by private non-locking `fetch_task` shared inside the already-locked `provide { sql.sqlite.Open(...) }` scope.
* **`sql.pg` unaudited crypto/TLS ([`ADR-009`](../DECISIONS.md#adr-009)) & PgBouncer pooling:** Production PostgreSQL apps must terminate TLS/auth in a local sidecar (PgBouncer, Cloud SQL Auth Proxy, or Envoy) and configure `sql.StmtCache.Off` under transaction pooling.
* **Migration checksum drift (`sql.Error.MigrationMismatch`):** Mitigated by keeping `migrations()` version-1 SQL byte-identical in `store.blood` and syncing the same SQL (including `idx_tasks_owner`) in `site/content/data-sql.md`.

## Future Improvements

* **Future standalone `sqlc-gen-blood` package (outside Vein):** A separate standalone `sqlc` plugin package targeting Blood `pkg/sql` for teams needing `.sql`-file static type safety on PostgreSQL or SQLite.
* **Upstream Blood `pkg/sql` evolution:** Revisit persistent worker-lane DB wiring and direct production `sql.pg` TLS once upstream Blood exposes a `shareable` pool/service for `sql.Db` or completes a security audit of `std.crypto`/`pkg/tls`.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

Work on a branch (e.g., `refactor/tasks-api-pkg-sql-baseline`) touching zero files in `pkg/vein/*`, `workspace.blood`, `examples/tasks-api/{package,main,app,schema}.blood`, or generated JSON files (`examples/tasks-api/{registry,openapi}.json`). Execution proceeds in three checkpointed phases.

### Phase 1: Reference SQL Store & Integration Tests

#### 1. `examples/tasks-api/store.blood` (Modify)

* **Verified Blood `v0.0.23` `pkg/sql` signatures (`blood show --docs`):**
  * `pub fn Col.new<T>(table: str, name: str) -> Col<T> fails { Error }`
  * `pub fn Col.name<T>(c: Col<T>) -> str from {}`
  * `pub fn where_all(parts: [Query]) -> Query`
  * `pub fn opt<T>(val: Option<T>, f: |T| -> Query from { f }) -> Query`
  * `pub fn eq<C: Column, T: ToVal>(col: C, x: T) -> Query`
  * `pub fn like<C: Column>(col: C, pat: str) -> Query`
  * `pub fn order_by(parts: [Query]) -> Query`
  * `pub fn asc<C: Column>(col: C) -> Query`
  * `pub fn Update.new(table: str) -> Update fails { Error }`
  * `pub fn Update.set_if_some<T: ToVal>(mut u: Update, col: str, opt: Option<T>) fails { Error }`
  * `pub fn Update.where_eq(mut u: Update, col: str, move val: Val) fails { Error }`
  * `pub fn Update.is_empty(u: Update) -> bool`
  * `pub fn Update.returning_opt<T: Row>(u: Update) -> Option<T> needs { Db } fails { Error }` (auto-caches static-shape `Update` via `update_stmt_id`; defaults to `RETURNING <T.columns()>` when neither `returning` nor `returning_star` is set, so manual `u.returning([...])` is omitted)
* **Model & helpers:**
  * Add `sql.Row` to `@derive(Eq, Show, std.Json, sql.Row)` on `pub struct Task`. Delete `priv struct TaskRow` and `priv fn row_to_task`.
  * Add private `struct TaskCols { id: sql.Col<i64>, owner: sql.Col<str>, title: sql.Col<str>, done: sql.Col<bool> }` and `priv fn task_cols() -> TaskCols fails { sql.Error }` calling `sql.Col.new<T>("tasks", ...)?` for each column.
  * Add `priv fn map_sql_result<T>(move res: Result<T, sql.Error>, resource: str, id: str, trace_id: str) -> Result<T, vein.core.Error>` (Blood `v0.0.23` closures cannot borrow `sql.Db` provided inside a callee). Inside each method's `provide { sql.sqlite.Open(db_path, sql.sqlite.OpenOptions {}) }`, wrap `task_cols()`, `sql.Update`, and query execution in `let inner: Result<T, sql.Error> = try { ... }` and pass it to `map_sql_result`. Return `vein.core.unavailable("database unavailable")` only when `sql.sqlite.Open` fails.
  * Add `priv fn fetch_task(cols: TaskCols, owner: str, id: i64) -> Option<Task> needs { sql.Db } fails { sql.Error }` running `sql"SELECT ${cols.id}, ${cols.owner}, ${cols.title}, ${cols.done} FROM tasks WHERE ${cols.owner} = $owner AND ${cols.id} = $id".query_opt<Task>()`. Forbid calling `TaskStore.get` inside `TaskStore.update` (deadlocks non-reentrant `db_lock`).
* **Six method sequences (all use literal table `tasks` and static-shape `Col<T>` handles):**
  * **`list(owner, done_filter, trace_id)`:** `filter = sql.where_all([sql.eq(cols.owner, owner), sql.opt(done_filter) { d => sql.eq(cols.done, d) }])`, `ord = sql.order_by([sql.asc(cols.id)])`, execute `sql"SELECT ${cols.id}, ${cols.owner}, ${cols.title}, ${cols.done} FROM tasks $filter $ord".query_as<Task>()`.
  * **`get(owner, id, trace_id)`:** Call `fetch_task(cols, owner, id)?`; map `.None` to `vein.core.not_found("task", std.text.show(id))`.
  * **`create(owner, title, trace_id)`:** Execute `sql"INSERT INTO tasks (${cols.owner}, ${cols.title}, ${cols.done}) VALUES ($owner, $title, false) RETURNING ${cols.id}, ${cols.owner}, ${cols.title}, ${cols.done}".returning_one<Task>()` (SQLite `>= 3.23.0` supports the `false` literal).
  * **`update(owner, id, title, done, trace_id)`:** Build `u = sql.Update.new("tasks")?`, call `u.set_if_some(cols.title.name(), title)?` and `u.set_if_some(cols.done.name(), done)?` directly on `Option<str>` / `Option<bool>`. Choosing `sql.Update` over a single static `COALESCE` query keeps omitted fields out of `SET` (avoiding redundant writes/triggers) while auto-caching static-shape shapes via `update_stmt_id`.
    * If `u.is_empty()` (RFC 7396 empty `PATCH {}`), call `fetch_task(cols, owner, id)?` inside the same `provide { sql.sqlite.Open(...) }` block (mapping `.None` to `vein.core.not_found("task", std.text.show(id))`).
    * Otherwise call `u.where_eq(cols.owner.name(), sql.text(owner))?`, `u.where_eq(cols.id.name(), sql.int(id))?`, and `u.returning_opt<Task>()?` (no manual `u.returning([...])`); map `.None` to `vein.core.not_found("task", std.text.show(id))`.
  * **`delete(owner, id, trace_id)`:** Execute `n = sql"DELETE FROM tasks WHERE ${cols.owner} = $owner AND ${cols.id} = $id".exec()?`, return `n > 0i64` (errors routed through `map_sql_result` -> `map_sql_error`).
  * **`search(owner, q, trace_id)`:** Build `pattern = "%$q%"` (`sql.like` binds `pattern` verbatim without escaping `%`/`_`), `ord = sql.order_by([sql.asc(cols.id)])`, execute `sql"SELECT ${cols.id}, ${cols.owner}, ${cols.title}, ${cols.done} FROM tasks WHERE ${cols.owner} = $owner AND ${sql.like(cols.title, pattern)} $ord".query_as<Task>()`.
* **Preserved boundaries:** Keep `migrations()`, `init_db`, `map_sql_error`, `pub shareable service TaskStore`, and `TaskStore.Sqlite`'s signature, `db_lock`, and `Open` wrapper unchanged.

#### 2. `examples/tasks-api/tasks_tests.blood` (Modify)

* Keep existing assertions intact and insert this exact ordered sequence before step 7 (`alice` `DELETE`):
  1. Unfiltered `GET /tasks` (`len == 1`).
  2. `PATCH /tasks/{id}` with `{}` as `alice` (`200`, unchanged) and as `bob` (`404`).
  3. `PATCH /tasks/{id}` with `{"title":"Ship Vein v0.1.1"}` (retains `"Vein"`, asserts `done == false`).
  4. `bob` `PATCH` and `DELETE` on `alice`'s task (`404`, `alice`'s row unchanged).
  5. `PATCH /tasks/{id}` with `{"done":true}`, then `GET ?done=true` (`len == 1`) and `GET ?done=false` (`len == 0`).
  6. Title-only `PATCH /tasks/{id}` with `{"title":"Ship Vein v0.1.2"}` confirming `done` stays `true`.
  7. Missing-ID `PATCH /tasks/999999` with `{}` and with `{"done":true}` (`404` for both).

* **Phase 1 Gate:** `./scripts/check.sh fast examples/tasks-api && blood lint --dead`

### Phase 2: CLI Guide, Docs Site & Active Repo Documentation

#### 3. `cmd/vein-cli/guide.blood` (Modify)

* Replace `guide_text("db")` (`line 6`) with this exact three-sentence summary:
  `"Keep zero SQL/Redis deps inside vein.* (ADR-002). Wire Blood's pkg/sql (sql.sqlite.Open or sql.pg.Pool/sql.pg.Pooled) and sql.migrate behind an app-owned shareable service using parameterized queries, explicit map_sql_error conversion, vein.trace.in_span_result, and principal.subject as QueryCache scope_key (see examples/tasks-api/store.blood). Terminate sql.pg TLS/auth externally (ADR-009) and see /docs/data-sql for tenant scoping, PrepareMode.Auto caching limits (0% hit rate on per-call Open), and PgBouncer StmtCache.Off."`

#### 4. `cmd/vein-cli/cli_tests.blood` (Modify)

* Keep the existing `assert out_db.contains("pkg/sql")` and `assert out_db.contains("shareable service")` checks in `cli_tests.blood:66-71`, and add `assert !out_db.contains("marrow")`.

#### 5. `site/content/data-sql.md` (Modify)

* Replace the `TaskRow` (`done: i64`) code block with the refactored `@derive(Eq, Show, std.Json, sql.Row)` + `TaskCols` (`sql.Col.new<T>`) + `map_sql_result` + `fetch_task` + `sql"..."` + `sql.Update` pattern from `examples/tasks-api/store.blood`.
* Sync the `migrations()` snippet to include `CREATE INDEX IF NOT EXISTS idx_tasks_owner ON tasks(owner);` (matching `store.blood:69`).
* Separate durable `pkg/sql` patterns (`shareable service`, `owner` scoping, `sql"..."`, `map_sql_error`, `sql.pg.Pool`/`sql.pg.Pooled`) from example-only SQLite shortcuts (per-call `Open` `0%` hit rate, `Mutex<bool>` serialization, single-writer WAL with `readers == 0`, and no cross-request connection pooling).
* Add five subsections with these exact headings:
  1. `Service Boundary & Worker Lanes` (`sql.Db` non-`shareable` under `WorkerHandler`, `ADR-003`)
  2. `Multi-Tenant Column Safety` (`@derive(sql.Table)` for single-tenant tables; `@derive(sql.Row)` + `sql.Col.new<T>` for multi-tenant tables)
  3. `Prepared-Statement Caching` (`PrepareMode.Auto` `stmt_id` vs. raw `sql.query_*`, `0%` hit rate on per-call `sql.sqlite.Open`, `sql.StmtCache.Off` behind PgBouncer)
  4. `PostgreSQL Sidecar TLS (ADR-009)` (local sidecar proxy termination such as PgBouncer, Cloud SQL Auth Proxy, or Envoy, optionally over Unix domain socket, until Blood crypto/TLS is audited)
  5. `Static .sql Codegen Boundaries` (why `std.meta` cannot run live-DB `sqlx::query!()` macros, with one brief note pointing `.sql`-file codegen to a future standalone `sqlc-gen-blood` package outside Vein)

#### 6. `site/content/packages.md` (Modify)

* Under `Post-v0.1.0 (v0.2+) Extension Slots`, replace `- marrow.* — Standalone SQL toolkit & optional multi-replica Redis backing` with optional multi-replica Redis (`QueryHandleStore` / distributed rate limiting) and a note that SQL apps use Blood `pkg/sql` directly.

#### 7. `site/content/http-query.md` (Modify)

* Remove `/marrow.*` from line `1`, stating that stateful `QueryHandleStore` handles are deferred to `v0.2+` until shared multi-replica Redis backing exists.

#### 8. `site/home_view.blood` (Modify)

* Update card `09` (`line 36`) heading from `09 · marrow.*` to `09 · Redis` and body copy to `"Optional multi-replica Redis backing for <code>QueryHandleStore</code> and distributed rate limiting."` Leave the `examples/tasks-api` card unchanged.

#### 9. `site/layout.blood` (Modify)

* Update the sidebar `v0.2+ EXTENSIONS` line (`line 93`) from `vein.grpc · vein.gql · marrow.*` to `vein.grpc · vein.gql · Redis`. (`site/site_tests.blood:83` asserts `"v0.2+ EXTENSIONS"` and requires no edit.)

#### 10. `docs/PHILOSOPHY.md` (Modify)

* Update line `15` from `Redis/marrow.*` to `Redis`. Leave historical ADRs in `docs/DECISIONS.md` (`ADR-002`, `ADR-018`, `ADR-019`) frozen as historical record.

#### 11. `README.md` (Modify)

* Update line `173` to remove `marrow.* (schema, query, migrate, test)`, keeping optional multi-replica Redis (`QueryHandleStore`) and noting that Vein uses Blood's `pkg/sql` directly (`.sql`-file codegen deferred outside Vein).

#### 12. `PLAN.md` (Modify)

* Update line `129` (`Post-v0.1.0 (v0.2+)`) to remove `standalone marrow.* SQL` while keeping `vein.grpc`, `vein.gql`, and optional multi-replica Redis.

#### 13. `ROADMAP.md` (Modify)

* Update the Mermaid diagram node (`line 36`), Milestone Summary Backlog row (`line 62`), and `Post-v0.1.0 Deferred Track` section (`lines 235–237`) to retire `marrow.{schema,query,migrate,driver,sqlite,pg,test}` and `marrow-cli`, point SQL users directly to Blood `pkg/sql` (referencing `examples/tasks-api`), and keep optional multi-replica Redis linked to Issue `#10`. Leave historical `P3-6` (`line 155`) unchanged.

* **Phase 2 Gate:**
  * `./scripts/check.sh fast cmd/vein-cli && ./scripts/check.sh fast site`
  * `git grep -n 'marrow' -- cmd/ site/ docs/PHILOSOPHY.md README.md PLAN.md ROADMAP.md` (expect only `ROADMAP.md:155` `P3-6`)
  * `git diff -- examples/tasks-api/registry.json examples/tasks-api/openapi.json examples/tasks-api/package.blood examples/tasks-api/main.blood examples/tasks-api/app.blood examples/tasks-api/schema.blood pkg/vein/ workspace.blood` (expect empty)
  * `blood lint && blood lint --dead` (verify `0` lint findings and `0` dead definitions across the entire Vein workspace)
  * `./scripts/check.sh`
  * `./scripts/security-check.sh`

### Phase 3: Post-Merge Tracker & Design Doc Status

#### 14. GitHub Issue `#10` (External Mutation via `gh issue edit 10`)

* Run **after** the PR merges (note: `git revert` does not undo `gh issue edit 10`).
* Title: `"Explore optional multi-replica Redis backing for QueryHandleStore and rate limiting"`
* Body:
  ```markdown
  Explore optional multi-replica Redis backing for:
  - Shared `QueryHandleStore` state across `replicas >= 2` (`303 Location` / `Content-Location` handles for RFC 10008 `QUERY`)
  - Distributed rate limiting across replicas

  Out of scope / retired: the broad `marrow.{schema,query,migrate,driver,sqlite,pg,test}` + `marrow-cli` SQL stack is retired because Blood `v0.0.23`'s built-in `pkg/sql` (`sql.sqlite`, `sql.pg`, `sql.migrate`) already covers drivers, query builders, derives, and embedded migrations. See `examples/tasks-api/store.blood` and `/docs/data-sql`.
  ```

#### 15. Design Doc Index & Status (`docs/designs/README.md`, `docs/designs/sql-baseline.md`)

* After merge, update `docs/designs/README.md` (`:29`) and `docs/designs/sql-baseline.md` status from `Accepted` to `Implemented`.

--------------------------------------------------------------------------------

<!-- Provenance: Indicates initial structural drafting via EGM. -->

*Drafted with EGM*
