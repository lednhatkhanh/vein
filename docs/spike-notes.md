# Phase 0 Spike Notes (`blood 0.0.23`)

> **Toolchain:** `blood 0.0.23 (#d1b78d0b, store vintage #ce5d0f30)` on macOS arm64.
> **Outcome:** **19/19** spike tests passed, `blood check` clean, `blood lint` verified `{"lexicon": true}`. No blocking compiler ICEs or architectural mismatches. Throwaway `cmd/spike/` has been deleted.
> **Companion Docs:** [README.md](../README.md), [DECISIONS.md](./DECISIONS.md) (`ADR-001`–`ADR-019`), [PLAN.md](../PLAN.md).

---

## P0-1 — Workspace, `caps`/`grants` & Lexicon Lint

- **Empty workspace member globs work:** `Workspace { members: ["pkg/vein/*", "cmd/*", "examples/*"], grants: [] }` passes cleanly when `pkg/vein/*` and `examples/*` match zero packages.
- **Exact `blood pkg add` dependency caps & transitive grants (`v0.0.23`):**
  - `http`: `Dep { name: "http", source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }`
    - Transitive: `Grant { via: ["http", "schedule"], caps: [.Clock] }`, `Grant { via: ["http", "tls"], caps: [.Fs] }`, `Grant { via: ["http", "tls.io"], caps: [.Fs, .Net] }`
  - `cache`: zero caps required (`Dep { name: "cache", source: .Blood }`).
  - `log`: `Dep { name: "log", source: .Blood, caps: [.Clock, .Env, .Fs, .Stdio] }`.
  - `otel`: `Dep { name: "otel", source: .Blood, caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler] }` (transitively depends on `http`).
- **Workspace `grants` deduplication rule:** Listing the same transitive package twice under different `via` paths (`["http", "schedule"]` and `["otel", "http", "schedule"]`) is rejected with:
  `pkg: ./workspace.blood: 'grants' names 'schedule' twice`.
  Only list each transitive package once in `workspace.blood`.
- **Exact capability token mappings (empirically verified via isolated `caps_probe`):**
  - `std.sys.Unix.Live` requires **`.Net`** (no `.Unix` token; does not require `.Fs`).
  - `std.sys.Signals.Live` (+ `std.sys.SystemProcess`) requires **`.Process`** (no `.Signals` token).
  - **Impact on Phase 1:** `vein.http` must declare **`.Process`** in `caps` (in addition to `.Net, .Clock, .Random, .Fs, .Scheduler`) because `http` itself requires `.Process` and signal-driven shutdown (`BoundServer.run_on_signals` / `run_unix_on_signals`) requires `Signals.Live`.
- **Test caps inheritance:** A package's tests get `caps ∪ test_caps` (not just `test_caps`).
- **Lexicon lint active:** `blood-lint.json` `{"lexicon": true}` actively emits `lex_stutter_type` (e.g., caught `spike.SpikeStore` and `spike.SpikeCtxWithToken`).

---

## P0-2 — `http.Exchange`, `shareable http.WorkerHandler`, `TestServer` & `BoundServer.bind_unix`

- **`http.TestServer` does NOT dispatch to `WorkerHandler`:**
  - `http.TestServer.call(server, req) -> TestRes needs { Exchange }` has no `WorkerLane`/`WorkerHandler` dependency.
  - Calling a `BodyPlan.Worker {}` route on `TestServer` invokes **`http.Exchange.handle`** directly (returned sentinel status `599` `"exchange_saw_worker_route"`).
  - **Impact on Phase 1 (`vein.test`):** Socket-free tests must explicitly dispatch `Worker` routes through `vein.http`'s shared route handler (or `WorkerHandler`) rather than assuming `TestServer` simulates `WorkerPool`.
- **`shareable service` enforcement on `WorkerHandler`:**
  - A `shareable service` backed by `std.sync.Shared<std.sync.Mutex<T>>` works across `WorkerPool` threads.
  - Attempting to `needs` a non-`shareable` service from `http.WorkerHandler` is rejected with:
    `[check] rejected layer_service_mismatch: this layer implements shareable service http.WorkerHandler, whose ops parallel workers may call at once, but it needs ..., which a worker cannot forward: mark ... shareable too, or drop shareable from the service`.
  - Note: `std.sync.Shared.with_atomic` does **not** exist in `std.sig`; use `Shared.new_mutex`/`with_mutex`, or `Shared.new_atomic` with `Shared.with` / `release_atomic`.
- **Live `WorkerPool` + `WorkerLane.FromPool` + `OffloadGate` overload shedding:**
  - Verified inline `GET /inline` (`BodyPlan.Buffer {}`) handled by `Exchange.handle` and `POST /work` (`BodyPlan.Worker {}`) handled by `WorkerHandler.handle`.
  - With `max_in_flight: 1, retry_after_secs: .Some(5)` and 1 worker slot held, a second concurrent request received:
    `HTTP/1.1 503 Service Unavailable` with **`Retry-After: 5`**.
  - `http.OffloadGate.try_acquire` / `try_run` fails `Overloaded` cleanly when saturated.
  - Linear handles (`BoundServer`, `WorkerPool`) cannot be captured directly by `fork`; transfer them into `fork` via a 1-slot `std.sync.Channel` and drain with `Channel.close_drain` (handling `.Full`/`.Closed` arms on `try_send` to satisfy linearity).
- **`BoundServer.bind_unix` works on macOS:**
  - Started, served `GET /inline` (`200 OK`, `"inline"`), shut down cleanly via `handle.shutdown()`, and `handle.is_done() == true`.
  - **macOS `sun_path` caveat:** `std.r#test.TempDir.with_prefix(...)` under `/var/folders/...` can exceed macOS's 104-byte Unix socket path limit. Using `std.r#test.TempDir.new_in("/tmp", "vs")` kept the path short (`/private/tmp/.vs.blood-tmp-.../s.sock`) and succeeded immediately.
  - Also note: `http.RouteConflict` is an `enum`, not a `struct` (cannot match with `http.RouteConflict { .. }`).

---

## P0-3 — `http.Method.Query` Wire Semantics

- **`http.parse_method`:** Parses `"QUERY /notes HTTP/1.1\r\n"` -> `http.Method.Query`, advancing `after_method` to **`6`** (past the trailing space, not `5`).
- **`http.method_name(.Query)`:** Returns `"QUERY"`.
- **`http.Method.is_idempotent(.Query)`:** Returns **`true`**.
- **`http.TestReq.new(.Query, "/notes")`:** `req.req_method() == .Query`, `to_http1_bytes()?` begins with `"QUERY /notes HTTP/1.1\r\n"`, and `http.TestServer.call` delivers both method and JSON body intact.
- **`http.redirects_to_get(status, .Query)` boolean table:**

  | Status | `redirects_to_get(status, .Query)` |
  |---|---|
  | `301` | `false` |
  | `302` | `false` |
  | `307` | `false` |
  | `308` | `false` |

  `pkg/http` preserves `QUERY` across all four redirect status codes; no workaround is needed in `vein.http`.
- **`http.CorsConfig`:**
  - Default `allow_methods` is `"GET, POST, PUT, PATCH, DELETE, OPTIONS"` (explicitly **omits `QUERY`**).
  - Overriding `allow_methods` to include `QUERY` makes `req.cors_preflight(cfg)` return `204` with `Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS, QUERY`, and `req.apply_cors(mut res, cfg)` attaches `Access-Control-Allow-Origin` on `QUERY` responses.

---

## P0-4 — Wrapping `layer`s, Generated Group Wrappers & `CancelToken`

- **Wrapping `layer` ordering, `..` forwarding & LIFO teardown:**
  - With `provide { Pipeline.Base, Pipeline.Outer, Pipeline.Inner }`:
    - Result: `"inner(outer(base(x)))"`.
    - Exact event trace: `[passthrough:base, inner:enter, outer:enter, base:x, outer:exit, inner:exit, drop:inner, drop:outer, drop:base]`.
  - Confirms left-to-right stacking puts the **rightmost** wrapping layer closest to the body, `..` forwards unimplemented ops cleanly, and `defer` cleanups run strictly LIFO.
- **Static per-route-group wrapper** *(superseded in Phase 1 `P1-29` / `ADR-014`: Vein standardized on wrapping `Dispatcher` layers + plain guard functions instead of generated wrappers)*:
  - Calling `mw_auth` (`needs { AuthService } fails { AuthError }`), `mw_audit` (`needs { AuditService }`), and `handle_create` (`fails { DomainError }`) inside a single static wrapper `group_authed_create(...) needs { AuthService, AuditService } fails { AuthError, DomainError }` compiles and wires cleanly inside `shareable service http.WorkerHandler` with zero traits or stored closures.
- **`std.tasks.CancelToken` vs `CancelSource` placement in `vein.core.Context`:**
  - Within a single scope, `CancelToken` can sit inside a plain struct (`struct SpikeCtxWithToken { pub request_id: str, pub cancel: Option<std.tasks.CancelToken> = .None }`).
  - **Cannot cross `std.sync.Channel` / `WorkerLane`:** Moving a struct containing `CancelToken` into `std.sync.Channel` fails with BOTH:
    1. `[access] rejected trait_impl: no impl of Portable for T0` (`CancelToken` is not `Portable`).
    2. `[access] rejected view_escapes: borrowed view` (`CancelSource.token(s)` returns `CancelToken from { s }`, borrowing `s`).
  - **Cross-task solution verified:** `std.tasks.CancelSource.share()` IS `Portable` and moves cleanly into `Channel` / `fork`; workers call `ss.token()` locally and `ss.close()` on exit.
  - **Locked `vein.core.Context` layout:** Keep `cancelled: bool = false` (plain value, `Portable`, zero-cap) on `vein.core.Context`. Pass `CancelSource` / `CancelToken` as a separate parameter when a handler needs live async cancellation waiting across `WorkerLane`.

---

## P0-5 — `cache.Loading`, `cli.Spec`, `std.Log`/`pkg/log`, `pkg/otel` & `SseHub`

1. **`cache.Loading` + `SipHash` + `std.SecureMap.with_key`:**
   - `std.SecureMap.with_key<str, str>(sip_key)` works with zero `std.sys.Random` capability.
   - `cache.Loading.new<CacheKey, CachedItem, LoadError>` compiles cleanly with `CacheKey { route_id: u32, digest: u64 }` pre-hashed via `std.SipHash.sip_hash(..., sip_key)` (`@derive(Copy, Eq, Hash)`).
   - Verified miss (`misses: 1`), fresh hit (`hits_fresh: 1`), and concurrent `fork` coalescing (`loads_ok: 1, coalesced: 1`).
   - Note: non-linear types automatically implement `Clone` (adding `@derive(Clone)` is rejected with `derive_attr`).
   - Note: `cache.Loading.get` `fails { std.tasks.Cancelled }`, and linear `Shared<V>` inside `Result` must match all arms explicitly (no wildcard `_ =>`).
2. **`cli.Spec` + `cli.sub` + `cli.ErrorStyle.Json` under `Stdio.Capture`:**
   - Valid `["map", "--json"]` matches `cli.chosen(m, cli.ROOT_CMD) == map_id`.
   - Invalid `["map", "--bogus"]` via `cli.report(move u)` returns exit code **`2`**, writes to **`stderr`** (stdout is empty), and emits valid JSON parsed by `std.json.Cursor`:
     `{"kind":"unknown_flag","cmd":"vein map","flag":"--bogus"}`.
3. **`std.Log` + `pkg/log` (`Filter`, `With`, `Ring`) + `linear struct std.log.Span`:**
   - `log.Ring(ring)` **borrows** `ring` (no `.clone()` needed or supported on `Ring.Buffer`).
   - Stacking `provide { std.sys.Clock.Fixed, std.Log.Null, log.Ring(ring), log.With([...]), log.Filter(.Info) }` filtered out `Debug`, attached `log.With`'s `"service": "spike"` alongside `"req": "r1"`, and recorded `SpanBegin` + `SpanEnd` with non-zero `std.log.SpanContext` (`3` records total).
4. **`pkg/otel` + non-zero `std.log.SpanContext` bridge:**
   - `otel.extract_trace_context_from_str`, `otel.Tracer.seeded`, `otel.inject_trace_context`, `otel.extract_trace_context`, and `otel.SharedBatchProcessor` all work cleanly with parent-child span linkage intact.
   - `Span.context` is a `pub` field.
   - Bridge `otel.SpanContext -> Option<std.log.SpanContext>` via `std.log.TraceId.from_u64s(sc.trace_id.hi, sc.trace_id.lo)` + `std.log.SpanId.from_u64(sc.span_id.raw)` maps valid contexts cleanly to `.Some(...)` and `otel.SpanContext.invalid()` safely to `.None`.
5. **`http.SseHub` cross-task wakeup (`#4078` status check):**
   - **Fixed on `v0.0.23`!** With `ServerConfig { port: 0, tick_ms: .None }` and `http.SseHub.MemoryWithKey`:
     - `delivered: 1`
     - **`elapsed_ms: 0`** (< 1 ms from `publish()` in a `fork` to client socket read)
     - Received full frame: `event: tick\nid: 1\ndata: hi\n\n`.
   - Note: `http.FlightId` has a `priv` field; construct with `http.FlightId.new(0u64)` (not `http.FlightId {}`).

---

## `v0.2.0` Phase 4 — `std.crypto.Secret<T>` `Wipe` Bound (`vein.auth`)

- **`std.crypto.Secret<str>` is rejected in Blood `v0.0.23`:** `std.crypto.Wipe` is explicitly not implemented for `str` (per `blood show --docs std.crypto.Wipe`, keep secret text in `std.crypto.Secret<Vec<u8>>`). Accordingly, `vein.auth.SessionToken.raw_token` uses `std.crypto.Secret<Vec<u8>>`, with `into_raw(move t)` extracting UTF-8 via `std.bytes.Bytes.to_str` and wiping the secret buffer immediately.

---

## Locked Phase 1 Decisions

1. **Workspace layout:** Keep `Workspace { members: ["pkg/vein/*", "cmd/*", "examples/*"], grants: [...] }` and `blood-lint.json` `{"lexicon": true}`. Deduplicate transitive `grants` by package name in `workspace.blood` (use the `via: ["http", ...]` entries recorded above once `vein.http` / `vein.trace` are created).
2. **`vein.http` `caps` ceiling:** Include **`.Process`** (`caps: [.Net, .Clock, .Random, .Fs, .Process, .Scheduler]`) for `http` and `std.sys.Signals.Live`. (`std.sys.Unix.Live` is already covered by `.Net`.)
3. **`vein.core.Context`:** Keep `cancelled: bool = false` only (do **not** embed `std.tasks.CancelToken`). Pass `CancelSource.share()` or `CancelToken` separately if a worker needs live cancellation waiting.
4. **`vein.test`:** Explicitly dispatch `BodyPlan.Worker` routes to `WorkerHandler` (or shared route dispatcher) because `http.TestServer` calls `Exchange.handle` for all `BodyPlan`s.
5. **`vein.http` `QUERY` semantics:** Reuse `http.redirects_to_get` directly (preserves `QUERY` on `301`/`302`/`307`/`308`), override `CorsConfig.allow_methods` to include `QUERY`, and note `http.parse_method` advances past the trailing space (`after == 6`).
6. **SSE readiness (`vein.http` / `vein.gql`):** `http.SseHub` wakes cross-task subscribers promptly (`0ms`) without `tick_ms`, unblocking Phase 3 SSE in `vein.http` and Phase 4 `vein.gql` `graphql-sse`.
7. **Blood `v0.0.23` ergonomics for `skills/vein/SKILL.md`:** `std.time.millis(...)` takes `i64`; non-linear types auto-implement `Clone` (no `@derive(Clone)`); `http.FlightId.new(0u64)` instead of struct literal; `Shared.with_atomic` does not exist (use `Shared.with` or `Shared.with_mutex`); short Unix socket paths on macOS (`/tmp/...`); `Channel` handoff for linear values entering `fork`.
8. **`M3.4` empirical Blood `v0.0.23` closure & packaging findings:**
   - Closure parameter types do not accept `needs { ... }`, and closure bodies are checked against the *call site's* `provide` scope — prefer zero-closure `ServiceRuntime.{init, Runtime, serve, release}` over callback runners like `run_service`.
   - Non-`@inline` functions with `needs { std.tasks.Tasks }` treat passed closures as parallel, forbidding capture of non-`Shareable` services (`std.sys.Unix`, `http.Tls`, `std.sys.Signals.TestControl`). Mark `vein.test.{with_live_tcp, with_live_unix}` `@inline`.
   - Avoid passing closure params directly across `scope` / `fork` (`BIR UseUninit` risk); hand off notifications via `Shared<Mutex<Option<Sink<u16>>>>` (`serve_with_port_notify`).
   - Parameter defaults across packages must be closed values (literals/`const`/pure `fn`); `[str] = ["application/json"]` triggers `field_default`.
   - `provide { A, B }` rejects two providers for the same service (`ambiguous_provider`); nest `provide { http.SseHub.MemoryWithKey(...), ... }` inside `provide { Harness.Runtime(h) } { ... }`.
   - Standalone `.Git` apps provide `{ http.Client.Host }` in `main()` so `pkg/vein/*` stays free of host layers and passes `blood pkg lock` cleanly.

---

## Auth & Crypto Spike

> **Issue:** `#17` (`docs/designs/vein-auth.md` Phase 0)
> **Toolchain:** `blood 0.0.23 (#d1b78d0b)` on macOS arm64.
> **Outcome:** **4/4 native, 4/4 `--engine vm` passed** — all four Open Questions are **GO**. Throwaway `cmd/spike-auth/` deleted and temporary `package.lock`/`workspace.blood` changes reverted.

### Q1 — `pkg/jwt` (Gates Phase 2) — **GO**
- **Package & caps:** `blood pkg add jwt` resolves official short name `jwt 0.1.0` (`f3fc22cb0bea`) as `Dep { name: "jwt", source: .Blood }` with **zero `caps`** and **zero transitive `workspace.blood` `grants`**. (Do not combine official short name `jwt` with `--tag`/`--branch`/`--rev`.)
- **Supported algorithms:** `jwt.Algorithm` has `HS256` (min 32-byte key), `HS384` (min 48-byte key), `HS512` (min 64-byte key), and `EdDSA` (Ed25519, 32-byte seed/public key, 64-byte signature). Built-in `ES256`/`RS256` are not included; `jwt.verify_with(token, allowed_algs, validation, max_sig_bytes, verify_sig)` supports external verifiers if ever needed.
- **`alg: none` & confusion rejection:** `"none"` is absent from `jwt.Algorithm` and rejected unconditionally with `jwt.Error.UnsupportedAlgorithm`. Verifying an `HS256` token with an `EdDSA` `VerifyingKey` and `Validation.new(.EdDSA, now)` fails with `jwt.Error.AlgorithmNotAllowed { actual: .HS256 }`.
- **Headers, keys, validation & claims:**
  - `jwt.SigningKey` / `jwt.VerifyingKey` pin their algorithm and implement `std.crypto.Wipe`.
  - `jwt.peek_header(token)` returns `UnverifiedHeader { alg, typ, cty, kid }` (distinct from verified `Header`) for `kid`-based key lookup.
  - `jwt.Validation.new(alg, now)` / `Validation.with_algorithms(allowed, now)` takes explicit caller-supplied `now: i64` (no ambient clock), defaults fail-closed (`require_exp: true`, `leeway: 0`, `Limits.default()` with `max_token_bytes: 16384`, `max_header_bytes: 4096`, `max_payload_bytes: 16384`, `max_header_fields: 64`, `max_payload_fields: 256`, `max_audience_entries: 64`), and supports `issuer`, `audience`, `subject`, `required_typ` (strips leading `"application/"`), `require_sub`, `require_iss`, `require_aud`, `require_nbf`, `require_iat`, `require_jti`, and `reject_future_iat`.
  - `jwt.sign_typed<T: std.Json>` and `jwt.verify_typed<T: std.Json>` handle custom claims (`scope`, `tenant_id`) cleanly; strict base64url and duplicate JSON key rejection are built in.
- **Verified:** Native & VM tests passed (HS256 + `kid` + custom claims round-trip, `alg: none` rejection, `HS256`-vs-`EdDSA` confusion rejection).

### Q2 — `std.crypto.argon2` & `std.crypto.sha256` (Gates Phase 2) — **GO**
- **Signatures:**
  - `std.crypto.sha256(data: [u8]) -> [u8; 32]` (plus streaming `std.crypto.Sha256` with inherent `wipe()`, `finish_into_wipe()`, and `is_wiped()` — no `impl Wipe`).
  - `std.crypto.argon2id(password: [u8], salt: [u8], mem_kib: u32, iterations: u32, parallelism: u32, out_len: u64) -> Vec<u8> fails { Argon2Error }` (plus `argon2`, `argon2_into`, `argon2id_into`, `Argon2Params.{rfc9106_first, rfc9106_second, validate}`). Returns raw `Vec<u8>` (no built-in PHC string formatter/parser — Phase 2 `password.blood` encodes/parses PHC using stdlib helpers). Note: `argon2id` takes `[u8]` and returns plain `Vec<u8>` (which implements `Wipe` but does not auto-wipe on drop), so Phase 2 must bridge passwords via `Secret` / explicit buffer wiping.
  - Companion stdlib helpers verified: `std.crypto.ct_eq(a: [u8], b: [u8]) -> bool`, `std.crypto.ct_eq_fixed`, `std.crypto.Secret<T>`, `std.crypto.Wipe`, `std.enc.hex_32([u8; 32]) -> str`, `std.enc.Base64.{Standard, StandardNoPad, Url, UrlNoPad}`, `std.enc.base64_str`, `std.enc.base64_decode_vec_with`.
- **Native `--release --opt 3` OWASP benchmark (`mem_kib = 19456`, `iterations = 2`, `parallelism = 1`, `out_len = 32`, measured via `/usr/bin/time -l <binary>`):**
  - CPU time: `0.02s user`, `0.00s sys` (`0.35s real` including macOS process startup/dyld overhead).
  - Peak RSS: `21,807,104` bytes (~20.8 MiB); peak memory footprint `21,332,304` bytes (~20.3 MiB), matching the 19 MiB working set tightly.
- **VM & unit tests:** SHA-256 known-answer vector (`"hello"`) and fast Argon2id (`64 KiB, t=1, p=1`) passed on both native and `--engine vm`. (OWASP `19456 KiB` was benchmarked natively only, not under the 64 MiB `--engine vm` byte cap — justifying `PasswordHasherConfig.for_tests()` for VM/unit tests.)
- **Blood entry/bytes notes:** `main()` entry must return `()` or `u8`; `str` has no `.as_bytes()` (use `std.bytes.of_str(s).view_of()`); `std.bytes.Bytes` uses `push_byte(u8)` and `to_str()?` raises `std.Malformed`.

### Q3 — `http.Cookie`, Multi-`Set-Cookie` & `http.CorsConfig.allow_credentials` (Gates Phase 1 & 2) — **GO**
- **`http.CorsConfig`:** Already exposes `pub allow_credentials: bool` alongside `allow_origins: Vec<str>`, `allow_methods: str`, `allow_headers: str`, and `max_age_secs: Option<u64>`. When `allow_credentials` is `true`, `"*"` entries are ignored by `pkg/http`; Phase 1 still rejects empty or `"*"` `cors_origins` in all profiles at startup.
- **Cookies:** `http.SameSite` (`Strict`, `Lax`, `None`) and `http.CookieOptions { http_only, secure, same_site, path, max_age }` already exist in `http` — Phase 2 `cookies.blood` should reuse `http.SameSite` directly instead of redefining `CookieSameSite`.
  - `http.Cookie.format(name, value, attrs) -> Option<str>` enforces RFC 6265 chars and returns `.None` when `same_site: .None` without `secure: true`.
  - `http.Cookie.get(header, name) -> Option<str>` parses and trims cookie headers cleanly (`http.Cookie.{sign, verify}` also exist).
- **Multiple `Set-Cookie` headers:** `http.Response.with_header` **replaces** matching header names (ASCII case-insensitive). Use **`http.Response.with_added_header`** and **`http.ResponseHead.with_added_header`** to append multiple `Set-Cookie` lines without overwriting (infallible on `Response`, which silently ignores invalid headers; `fails { InvalidHeader }` and wipes prior headers on `ResponseHead`).
- **Verified:** Native & VM tests passed.

### Q4 — `@derive(std.Json)` Default Fields & `vein.core` VM Headroom (Gates Phase 1) — **GO**
- **Default-field compatibility:** `@derive(std.Json)` decodes a synthetic legacy JSON struct missing newly added defaulted `Vec<T> = []` and enum `= .Inherit` fields cleanly (`{"name":"legacy"}` -> `OldRegistry { name: "legacy", schemes: [], sec: .Inherit }`). `Option<T> = .None` / `str = ""` defaults on `Principal` and actual `examples/*/registry.json` files will be exercised directly in Phase 1 `core_tests.blood`.
- **`vein.core` `--engine vm` baseline (`main` at `0607372`):** `8 passed, 2 refused` (both `Registry validation rejects OutputObject used as input and serializes deterministically` and `Stream (GET and QUERY) and BidiStream OpenAPI 3.2.0 export and validation` already hit the 64 MiB VM byte cap `67108864`). Keep `std.json.format_pretty` and place new Phase 1 OpenAPI tests in focused `test` blocks.
- **Verified:** Native & VM tests passed.

---

## `v0.2.0` Framework Boundary Spike

> **Issue:** `#25` (`docs/designs/vein-v020-boundary.md` Phase 0)
> **Toolchain:** `blood 0.0.23 (#d1b78d0b)` on macOS arm64.
> **Outcome:** All `.sig` verifications confirmed and both pending empirical checks completed (`move port_notify` default param = **GO**; `http.serve_file` serves dotfiles = **guard in Phase 2 `serve_static`**).

### Signature Verifications (`share/skill/{pkg,std}.sig`)
- **`http.Cookie.{sign, verify}` (`pkg.sig:5508-5509`):** Raw `[u8]` secret + string payload, no expiry metadata — WS/SSE upgrade tickets stay restricted to `JwtAuth`.
- **`pkg/ansi.strip_into` (`pkg.sig:39`):** ANSI/OSC stripping only — retain `vein.log.sanitize_str` for C1/`U+2028`/`U+2029` parity and existing fuzz coverage.
- **`cache.Loading` (`pkg.sig:2546-2558`):** `Config.max_weight`, `get_weighted`, and single-key `invalidate(c, key)` only (no `clear()` or prefix delete).
- **`std.hash.Xxh64` (`std.sig:1758-1760`):** Streaming 64-bit non-crypto hash (no 128-bit non-crypto hash in `std.hash`).
- **`http.Form.parse` (`pkg.sig:5502`):** Infallible `fn(body: view str) -> Vec<(str, str)>` requiring UTF-8 validation first.
- **`http.Request.bearer()` (`pkg.sig:4851`):** Returns `.None` for both absent `Authorization` and non-Bearer schemes like `Basic`.
- **`http.ConnId.raw()` (`pkg.sig:6527`):** Returns `u64` (`http.ConnId` does not implement `std.SipHash`; used to key `TrackedSseStream`).
- **`http.ServerConfig.addr: u32` (`pkg.sig:6561`):** IPv4-only bind address in Blood `v0.0.23`.
- **`jwt.Audience.contains` (`pkg.sig:7588`):** Matches `Single(str)` or `Many(Vec<str>)` claims (`jwt.Validation.audience` is single `Option<str>`).
- **`otel.normalize_traces_endpoint` (`pkg.sig:9694`):** Normalizes OTLP HTTP base URLs to `/v1/traces`.
- **`otel.OtlpHttpExporter.flush_shared_batch` (`pkg.sig:9705`):** Returns `ExportResponse` (not `Result<u64, _>`); check queue emptiness via `SharedBatchProcessor.is_empty()` (`pkg.sig:9833`).
- **`std.sys.Clock.now()` (`std.sig:5120`):** Available clock function (`Clock.monotonic()` does not exist).

### Empirical Check 1 — Cross-Package `move port_notify: Option<std.sync.Sink<u16>> = .None` — **GO**
- Compiled and ran in a two-package temporary workspace (`p0.lib` -> `p0.app`) calling both `p0.lib.opt_sink_default()` (omitted arg -> `false`) and `p0.lib.opt_sink_default(.Some(ch.sink()))` (`true`, linear `Sink<u16>` released cleanly).
- Phase 1 can expose `ServiceRuntime.serve(rt, move port_notify: Option<std.sync.Sink<u16>> = .None)` and `serve_with_otlp(rt, move port_notify: Option<std.sync.Sink<u16>> = .None)` directly without a separate `serve_with_port_notify` fallback.

### Empirical Check 2 — `http.serve_file` (`pkg.sig:6632`) Dotfiles & Encoded Separators — **Phase 2 Guard Needed**
- Tested against a temporary directory containing `hello.txt`, `.env`, `.hidden/x`, `a/b`, and sibling `../secret`:
  - **Rejected (`404`):** `../secret`, `%2e%2e%2fsecret`, `a%2fb`, `a%5cb`, `a\b`, `a/../.env`, `/etc/passwd`, `""`, `missing.txt`.
  - **Served (`200`):** `hello.txt`, `a/b`, `a/./b`, and **dotfiles** (`.env`, `.hidden/x`, `%2eenv`, `./.env`).
- **Action for Phase 2 (`vein.http.serve_static`):** Document serving strictly from a dedicated `public/` directory *and* reject any path segment starting with `.` (other than `.` itself) after percent-decoding `%2e`/`%2E` so dotfiles (`.env`, `.hidden/x`, `%2eenv`, `./.env`) fail closed as `vein.core.not_found("static_file", ...)` (`404`; double-encoded `%252eenv` is also checked if `serve_static` guards raw or decoded segments — add a Phase 2 regression test confirming `%252eenv` returns `404` and note RFC 8615 `.well-known/` is intentionally blocked unless served explicitly).
- Temporary workspace `/tmp/vein_phase0_check` deleted immediately after verification.

---

## `v0.2.0` Stabilization Empirical Probes

> **Design spec:** `docs/designs/vein-v020-stabilization.md` (Phase 0 / Slice 0)
> **Toolchain:** `blood 0.0.23 (#d1b78d0b)` remains pinned in `workspace.blood` for `v0.2.0`. Developers with `blood 0.0.24+` installed as the default toolchain must export `BLOOD_TOOLCHAIN=0.0.23` before running `blood` or `./scripts/*.sh`.

### Local `macos-arm64` Results (`BLOOD_TOOLCHAIN=0.0.23`)
- `blood test --tsan --skip-tag fuzz pkg/vein/http pkg/vein/auth pkg/vein/log pkg/vein/trace`: **55/55 passed (10s)**.
- `blood test --release --skip-tag fuzz pkg/vein/core pkg/vein/http pkg/vein/auth pkg/vein/log pkg/vein/trace pkg/vein/test cmd/vein-cli`: **81/81 passed (15s)**.
- `blood test --release --skip-tag fuzz examples/tasks-api examples/auth-api site`: **13/13 passed**.
- `blood test --tsan --skip-tag fuzz examples/tasks-api examples/auth-api site`: **13/13 passed**.
- `blood test --asan`, `--ubsan`, and `--fuzz 1s --tag fuzz pkg/vein/log` (**895 cases / 1s**, `corpus=47 edges=1295`): exit `0`.

### Standalone `Package` Offline `.Path` Probe (`B-04`)
- Blood `v0.0.23` rejects resolving `.Path` dependencies from a standalone `Package` manifest without a common-ancestor `workspace.blood`:
  `pkg: package.blood: dependency 'vein.core' at '...' does not resolve to a workspace member; declare both packages in a workspace at their common ancestor`
- **Decision:** `scripts/check.sh` retains `demo-ws/workspace.blood`, asserts all 4 generated `Grant` entries (`http/schedule`, `http/tls`, `http/tls.io`, `vein.config/config`) before stripping `toolchain:` and `grants:`, and verifies `--preset production-proxy` package-scoped alongside `diff -rq -x deploy` parity with `--preset minimal`.

### `http.Response.with_header` Value Validation (`M-08`)
- Inspected `pkg/http` (`app/routes.blood`): `Response.with_header` checks `valid_header_pair(name, value)`, which calls `http.token_end` and `http.field_value_end` with **no maximum value-length cap**.
- **Action for Slice 1 (`vein.http.redirect`):** Tightening the byte check at `pkg/vein/http/extract.blood:73` from `b < 0x21u8 || b == 0x7fu8` to `b < 0x21u8 || b >= 0x7fu8` enforces visible US-ASCII (`0x21..=0x7e`).

### Remote GitHub Actions Runner Probes (Completed — All Green)
- Note: `blood test --fuzz 15s` runs 15s **per target** (currently 4 fuzz targets ≈ 60s in Slice 0; 7 targets ≈ 1m45s in Slice 1).
- `workflow_dispatch` run `52066497448` (`ci/v020-stabilization-slice0`): **6/6 active jobs passed** (`Check & Test` + `Security Deep` on `ubuntu-24.04`, `ubuntu-24.04-arm`, and `macos-15`, including Linux `--tsan` with zero ASLR issues and 15s per-target VM fuzzing). `Security (ASan / UBSan / Fuzz)` was skipped as expected on non-PR runs.
- `pull_request` run `52066497907` (PR `#42`): **4/4 active jobs passed** (`Check & Test` × 3 + `Security (ASan / UBSan / Fuzz)`), `Security Deep` skipped as expected on PR runs.
- `setup-blood/action.yml` `blood-pkgs` cache-hit path (skipping `blood pkg fetch`): both runs above were cache misses that populated the cache post-job; verify cache-hit skip on a subsequent CI run (e.g., PR `#43`).

---

## `v0.3.0` Blood `0.0.26` Empirical Spike (`Slice 0`)

> **Design spec:** `docs/designs/vein-v030-roadmap.md` (`Slice 0`, Issue `#53`)
> **Toolchain:** `blood 0.0.26 (#26b18274, store vintage #33f2e756)` on macOS arm64.
> **Outcome:** All 8 checks completed against throwaway workspaces `/tmp/vein_s0_probe` and `/tmp/vein_s0_copy` (both deleted after verification). Every gate decision for Slices `1a`–`4` is resolved.

### Check 1 — `otel.http` Caps/Grants, `Config.from_env`, and Error Variants
- **`otel.http` manifest & transitive graph (`blood pkg add otel.http`):**
  - Direct `Dep`: `Dep { name: "otel.http", source: .Blood, caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio] }`.
  - Transitive dependencies of `otel.http`: `http`, `log`, `otel`, `schedule` (`[.Clock]`), `tls` (`[.Fs]`), `tls.io` (`[.Fs, .Net]`).
  - **Root `workspace.blood` impact:** **Zero new transitive grants** (`http`, `log`, and `otel` are direct workspace dependencies, and `schedule`, `tls`, `tls.io` are already granted via `["http", ...]`).
  - **Standalone `cmd/vein-cli/scaffold.blood` impact:** Add `Grant { via: ["vein.http", "otel.http"], caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio] }` alongside existing `schedule`/`tls`/`tls.io` grants.
- **`otel.http.Config.from_env(.Traces)` 5 safety checks:**
  - `OTEL_EXPORTER_OTLP_PROTOCOL=grpc` and `OTEL_EXPORTER_OTLP_TRACES_PROTOCOL=grpc` -> `Err(otel.Error.InvalidConfig { detail: "unsupported OTLP protocol: grpc" })`.
  - `OTEL_EXPORTER_OTLP_ENDPOINT=grpc://...` / `grpcs://...` -> `Err(otel.http.Error.InvalidEndpoint { endpoint })`.
  - `OTEL_EXPORTER_OTLP[_TRACES]_ENDPOINT=http://user:pass@...` -> `Err(otel.http.Error.UserinfoNotAllowed)`.
  - `OTEL_EXPORTER_OTLP[_TRACES]_TIMEOUT=0` / `-5` -> `Err(otel.Error.InvalidConfig { detail: "invalid OTLP timeout: ..." })`.
  - Empty or whitespace-only `OTEL_EXPORTER_OTLP_ENDPOINT` -> **falls back to default `.Base("http://127.0.0.1:4318")`** with `.Identity` compression (`timeout = 10_000 ms`).
  - **Action for Slice 1a:** Retain a thin `priv` `// STOP-GAP(blood)` guard in `pkg/vein/http/otlp.blood` only if empty/whitespace endpoint rejection is required, or reject explicitly set empty `OTEL_EXPORTER_OTLP[_TRACES]_ENDPOINT` before delegating to `otel.http.Config.from_env(.Traces)`.
- **Exact error variant mapping for Slice 1a `run_otlp_export_loop` (`{ otel.Error, otel.http.Error }`):**
  - `otel.http.Error.Transport { status, retryable, message }` -> `error_kind: "transport"`, `http_status: status`, `retryable`, `error_detail: message`.
  - `otel.http.Error.InvalidEndpoint { endpoint }` -> `error_kind: "invalid_endpoint"`, `retryable: false`, `error_detail: endpoint`.
  - `otel.http.Error.UserinfoNotAllowed` -> `error_kind: "userinfo_not_allowed"`, `retryable: false`.
  - `otel.http.Error.InvalidHeader { name }` -> `error_kind: "invalid_header"`, `retryable: false`, `error_detail: name`.
  - `otel.http.Error.InvalidDuration { field }` -> `error_kind: "invalid_duration"`, `retryable: false`, `error_detail: field`.
  - `otel.http.Error.UnsupportedProtocol` -> `error_kind: "unsupported_protocol"`, `retryable: false`.
  - `otel.http.Error.InvalidQueueCapacity` -> `error_kind: "invalid_queue_capacity"`, `retryable: false`.
  - `otel.http.Error.InvalidBatchSize` -> `error_kind: "invalid_batch_size"`, `retryable: false`.
  - `otel.Error.InvalidTraceId { detail }` / `InvalidSpanId { detail }` / `InvalidTraceState { detail }` / `InvalidBaggage { detail }` / `Encode { detail }` / `InvalidConfig { detail }` -> matching `error_kind`, `retryable: false`, `error_detail: detail`.
  - `otel.Error.Proto { .. }` -> `error_kind: "proto"`, `retryable: false`.
  - `otel.Error.Shutdown` -> `error_kind: "shutdown"`, `retryable: false`.

### Check 2 — `pkg update`, `blood rewrite` Chaining, `#7118` Audit & `as_str` Lexicon Lint
- **`BLOOD_TOOLCHAIN=0.0.26 blood pkg update --dry-run`:** 23 lockfile changes (`+ decimal 0.1.0`, `~22` packages to commit `5e39bf1df33b`; `otel` drops `-Fs -Net -Process -Scheduler`).
- **`blood rewrite` chaining:**
  - `--to 0.0.24 --from 0.0.23` is rejected (`toolchain 0.0.24 is older than the minimum allowed checkout pin 0.0.26`).
  - `--to 0.0.26 --from 0.0.23` runs all bundled release migrations in `(0.0.23, 0.0.26]` in one step, but requires `blood pkg update` first *and* requires removed `otel.extract_trace_context` references to be migrated first so workspace load succeeds.
- **`#7118` `{ CONST }` pattern shorthand workspace audit:** **0 hits** in pattern positions (`match`/`is`/`let`/`catch`); all uppercase names in `{ ... }` across the repo are `if ... { CONST } else { CONST }` expression blocks.
- **`blood lint` (`{"lexicon": true}`) on `Copy`-enum `as_str() -> str`:** **0 lexicon warnings** on `pub enum ProbeCopyEnum` + `pub fn ProbeCopyEnum.as_str(e: ProbeCopyEnum) -> str`. Retain Vein's 6 `Copy`-enum `as_str() -> str` methods unchanged (`ADR-015` Skip #5). Note that Blood `0.0.26` `blood lint` enables new lints (`unmarked_copy`, `assertless_test`, `conditional_assert`, `silent_catch`) that Slice 1a/1b will keep at `0` findings.

### Check 3 — `encode_pretty`, `BodyPlan.effective_max_body`, `std.Redacted`, `Vec.sort_by` & `term_hazard_at`
- **`std.json.encode_pretty<T>`:** Byte-for-byte identical to `std.json.format_pretty(std.json.encode<T>)` (2-space indentation, compact empty arrays `[]`, no trailing newline). Slice 1b can safely replace `describe_json` with `"${std.json.encode_pretty<Registry>(reg)}\n"`.
- **`http.BodyPlan.effective_max_body(.Discard, .Some(1024))`:** Returns **`.Some(0)`** (`Buffer {}` returns `.Some(1024)`).
- **`std.json.encode<std.Redacted<str>>(std.Redacted.new("super-secret-value"))`:** Emits **`"<REDACTED>"`** (safe redacted output; raw secret text is never emitted).
- **`Vec.sort_by` / `std.slice.sort_by`:** Guaranteed **O(n log n)** stable merge sort (`sort_by_stack` <= `SORT_STACK_MAX`, `sort_indexed_core` up to `std.u32.MAX`) — safe against O(n²) key-sort DoS in `QueryCache.canonicalize_json`.
- **`std.text.term_hazard_at(bytes, at)`:** Returns `Option<std.text.Decoded>` (`{ c: Char, len: u64 }`) without a discriminated delete-vs-replace hazard enum; `vein.core.sanitize_str` keeps its explicit two-tier byte loop.

### Check 4 — `std.json.decode_bytes<T>` `Bad` Tuples & `Cursor.skip_value()` Depth
- **Observed `(field, expected, found)` tuples on Blood `0.0.26`:**
  - Unknown field (`deny_unknown_fields: true`): `field=Some(name), expected="a known field", found=.Str` -> `422 unknown_field`.
  - Missing required field: `field=Some(name), expected=<type>, found=.Missing` -> `422 required`.
  - Duplicate known field (even *without* `deny_unknown_fields: true`): `field=Some(name), expected="a unique field", found=.Str` -> `400 duplicate_json_key` (static message, no field echo). Duplicate *unknown* fields still pass when `deny_unknown_fields` is `false`, so cached `QueryCache` retains canonical duplicate-key rejection.
  - Wrong field value type / `u64` overflow / negative `u64` / nested field mismatch: `field=Some(name), expected=<type>, found=.Str|.Open|.OpenList|.Number` -> `422 invalid_value`.
  - Truncated value or bad string escape inside field: `field=None, expected="a JSON value", found=.End|.Other` -> `400 invalid_json`.
  - Trailing bytes after root value: `field=None, expected="the end of the input", found=.Other` -> `400 trailing_json_bytes`.
  - Root wrong type (`[]` for struct): `field=None, expected=<StructName>, found=.OpenList` -> `400 invalid_json`.
- **`Cursor.skip_value()` depth cap:** Already enforces `std.json.MAX_DEPTH = 128` (`field=None, expected="at most 128 levels of nesting", found=.OpenList`), matching `std.json.check_depth_at`.

### Check 5 — `ProblemDetails.from_status`, Reactor `check_head`/`Discard`/`TestServer` & `204`
- **`http.ProblemDetails.from_status(code).title`:**
  - `400` -> `"Bad Request"`, `401` -> `"Unauthorized"`, `403` -> `"Forbidden"`, `405` -> `"Method Not Allowed"`, `406` -> `"HTTP error"`, `413` -> `"Content Too Large"`, `415` -> `"Unsupported Media Type"`, `422` -> `"Unprocessable Content"`.
  - **Impact:** No `413` title stopgap needed in `problem.blood`; `406` keeps its explicit `"Not Acceptable"` / RFC 9457 title via `vein.core.Error` / `status_problem_response`.
- **Reactor `ExchangeHeadVerdict.Reply` & `RFC 9112 §9.6` keep-alive:** Verified in `pkg/http` (`server/exchange.blood:679` + `server/app_service.blood:531`): every `ExchangeHeadVerdict.Reply` unconditionally writes `Connection: close` (`.Close`) and closes the socket (`drop_rx`, `break true`). **No `STOP-GAP(blood)` `Connection: close` guard is needed in `reply_early_head`.**
- **Reactor `route_max_body` & chunked `.Discard`:**
  - `server/app_service.blood:515-520` rejects `!head.chunked && head.content_length > limit` with plain `413` + `Connection: close` *before* `Exchange.check_head` whenever a matched route's `BodyPlan` carries a concrete cap (`.Discard` -> `.Some(0)`, or `.Buffer`/`.Worker { max_bytes: .Some(n) }`).
  - `read_body_with_policy` (`server/app_service.blood:318-337`) enforces the same `route_max_body` on `Transfer-Encoding: chunked` (rejecting non-empty chunked bodies on `.Discard` with `413` + `Connection: close`), so **no chunked `.Discard` stopgap is needed**.
  - Routes registered with `max_bytes: .None` (when `eff_max == default_max_body`) plus unmatched/`WrongMethod` routes reach `Exchange.check_head` first (producing Vein's RFC 9457 `413` + `X-Request-Id` + `AccessRecord` + span attributes) while still enforcing `Config.max_body` on chunked bodies.
- **`http.TestServer.new(config)`:** Passes `config.max_body` directly to the real `Conn` framing pipeline (`server/exchange.blood:2101`).
- **`http.Response.no_content()` (`204`):** Returns `status = 204`, empty `content_type`, empty `headers`, `Body.Empty`, and `h1/response.blood` (`no_length`) omits `Content-Length` and body encoding per RFC 9110 §15.3.5. **No `204` header-stripping stopgap is needed.**

### Check 6 — Legacy `Option<str>`, `SpanContext.child`, & `cli.Attrs.choices`
- **Legacy JSON `"output_type": "OkOut"`:** Decodes into `Option<str>.Some("OkOut")`; `null` decodes into `.None` (`core_tests.blood:605` stays compatible).
- **`std.log.SpanContext.child`:** Masks `flags & 1` (`0xFF -> 1`) and sets `is_remote: false`.
- **`cli.Attrs.choices` on `.Option`:** Informational only (help/completion); `cli.matches` does **not** reject unlisted `--preset` values. Slice 4 must keep an explicit `match preset` check in `cmd/vein-cli/scaffold.blood`.

### Check 7 — `blood fmt` Status
- `blood fmt` remains unshipped in Blood `0.0.26` (`unknown command 'fmt'\nformatting is not implemented yet`). Retain `scripts/fmt-check.sh` and update its version comment in Slice 1a.

### Check 8 — Blood `0.0.26` CI Archive URLs & SHA-256 Checksums
- Served via `https://anoma.ly/release/blood/files/${SHA256}/${ARCHIVE}` (verified identical to GitHub Release `anomalyco/blood` `v0.0.26`, commit `5e39bf1df33b6f948a10ad29dc8060682bf0233d`):
  - `blood-0.0.26-linux-x86_64.tar.gz`: `48d8559540831112ae35d5699db990eec5176566eee8e3ac29505fd34e62c1e6`
  - `blood-0.0.26-linux-arm64.tar.gz`: `5dfb7513c951b806aa32caf6c2bfedefd07e509571634624f5f27062ad219870`
  - `blood-0.0.26-macos-arm64.tar.gz`: `d057a989731a975d68da322a5cee546b72dff5a0553ae9a7df0bf3cdbe2bf028`

---

## `v0.4.0` Blood `0.0.28` Empirical Spike (`Slice 0`)

> **Design spec:** `docs/designs/vein-v040-roadmap.md` (`Slice 0`, Issue `#69` — Track 1 of `v0.4.0` before `vein.grpc` `#2`–`#4` and `v0.4.0` release prep)
> **Toolchain:** `blood 0.0.28 (#43475fb3, store vintage #b6a0044a)` on macOS arm64.
> **Outcome:** All 6 probes completed against throwaway workspaces `/tmp/vein_s0_probe`, `/tmp/vein_s0_standalone`, and `/tmp/vein_s0_copy` (all deleted after verification). Every gate decision for Slices `1`–`3` is resolved.

### Probe 1 — `tls.Tls` Caps, `fork` Compatibility, `DetachedConn.close()`, `http.TlsNone` & Standalone `Grant`s
- **`tls` dep `caps`:** Blood `0.0.28` **requires `caps: [.Fs]`** (`Dep { name: "tls", source: .Blood, caps: [.Fs] }`); `caps: []` is rejected (`direct dependency 'tls' requires caps: [.Fs]`).
- **`provide { tls.Disabled }` inside non-entry functions and `scope { fork { ... } }`:** **PASS.** `tls.Tls` is a `shareable service` and `tls.Disabled` is a stateless zero-`needs` layer (`pkg.sig:14043,14057`); providing `tls.Disabled` inside `pkg/vein/http/ws.blood :: run_ws_session` compiles and passes tests without leaking `tls.Tls` into `ServiceRuntime.serve()` or plaintext app manifests.
- **`http.DetachedConn.close(move d)` (`pkg.sig:6531`):** `needs { std.sys.Net }` only (**no `tls.Tls`**); `pkg/vein/http/server.blood` needs zero changes.
- **`http.Tls` and `http.TlsNone` (`pkg.sig:6736-6746`):** Unchanged in Blood `0.0.28`; `vein.test` SSE helpers remain intact alongside `tls.Disabled` for WebSocket helpers.
- **Standalone `Package` `Grant`s:** Every root `Grant` requires `source: .Blood`. Root `workspace.blood` and `scripts/check.sh`'s `demo-ws/workspace.blood` drop `Grant { via: ["http", "tls"], ... }` once `pkg/vein/http` and `pkg/vein/test` depend on `tls` directly (keeping `Grant { via: ["http", "tls.io"], source: .Blood, caps: [.Fs, .Net] }` and `Grant { via: ["http", "schedule"], source: .Blood, caps: [.Clock] }`). Standalone `Package` manifests without a direct `tls` dep retain `Grant { via: ["http", "tls"], source: .Blood, caps: [.Fs] }` (or `["vein.http", "tls"]`).

### Probe 2 — `crypto.Crypto` Sites, `shareable`, & `std.crypto.argon2id`
- **`crypto.Crypto` (`pkg.sig:2961`):** Declared `shareable service crypto.Crypto`, compatible with `shareable` `JwtAuth` and `AuthApiDispatcher`.
- **Exact `jwt` `needs { crypto.Crypto }` sites (`pkg.sig:7543-7619`):** `jwt.sign*`, `jwt.verify*`, and `jwt.SigningKey.verifying_key` require `crypto.Crypto`; `jwt.SigningKey.{hs256,hs384,hs512,ed25519_seed}` do **not**, so `build_signing_key` stays unchanged while `build_verifying_key`, `JwtConfig.init`, `sign_jwt`, `verify_jwt_inner`, `verify_jwt`, and `layer JwtAuth` thread `needs { crypto.Crypto }`.
- **`std.crypto.argon2id` / `std.crypto.sha256`:** Unchanged; `pkg/vein/auth/password.blood` and `session.blood` stay unchanged.

### Probe 3 — `http.serve_file` Dotfile / Encoding / Symlink Matrix — **CLEAR TO RETIRE `serve_static`**
- Tested against a real temp directory containing `ok.txt`, `.env`, `.hidden/x`, `.well-known/security.txt`, and a symlink `innocent.txt -> .env`:
  - **Default `http.FileOptions {}` (`dotfiles: .Forbid`, `symlinks: .Forbid`):** `ok.txt` -> `200` (preserves `cache_control: .Some("public, max-age=300")`); `missing.txt` -> `404`; symlink `innocent.txt -> .env` -> `404`; and **all 9 dotfile/encoding/backslash paths** (`.env`, `.hidden/x`, `./.env`, `%2eenv`, `%2Eenv`, `%252eenv`, `%5c.env`, `a\.env`, `.well-known/security.txt`) -> uniform **`404`**.
  - **Explicit `http.FileOptions { dotfiles: .WellKnown }`:** `.well-known/security.txt` -> **`200`** while `.env` remains **`404`**.
- **Action for Slice 2:** Delete `segments_have_dotfile`, `has_dotfile_segment`, and `vein.http.serve_static` from `pkg/vein/http/extract.blood`, call `http.serve_file` directly in `site/app.blood` (preserving `Cache-Control`), and update `http_tests.blood` and `security_tests.blood`.

### Probe 4 — `otel.http` Empty Endpoint, `flush_shared_batch`, Retries & `resource_from_env`
- **Empty / whitespace `OTEL_EXPORTER_OTLP_ENDPOINT`:** `otel.http.Config.from_env(.Traces)` **still defaults** explicitly set `""` and `"   "` to `http://127.0.0.1:4318/v1/traces` (`otel.http/config_tests.blood:34-40`). **Action for Slice 2:** Retain `pkg/vein/http/otlp.blood`'s 10-line `build_otlp_config_from_env` `// STOP-GAP(blood)` guard.
- **`otel.http.Exporter.flush_shared_batch` (`pkg.sig:10398`, `otel.http/exporter.blood:185-232,642-648`):**
  - Static signature is `needs { http.Client, std.sys.Clock }` (**zero `std.sys.Random` needed**; full jitter uses `schedule.Jitter.Full` with an internal `jitter_seed`).
  - Exports **at most one batch per call** (`flush_shared_up_to(shared, std.u64.MAX)`).
  - Enforces `config.timeout` as the **total per-export deadline across all attempts and retry backoff sleeps** (`require_deadline` before every attempt and sleep).
  - **Action for Slice 2:** Remove `out.max_retries = 0u32` from `clamp_otlp_exporter_config`, keep `rt.otlp_config` clamped to full `otlp_shutdown_timeout_ms` in `ServiceRuntime.init` for Stage 5a `flush_traces_bounded` (which keeps `max_retries = 0u32`), and pass `clamp_otlp_exporter_config(cfg, rt.otlp_shutdown_timeout_ms / 2u64)` **only** to the steady-state background channel `otlp_cfg_ch`.
- **`otel.resource_from_env()` & `Resource.merge`:**
  - OWS-only `OTEL_SERVICE_NAME="   "` alone returns `service.name="unknown_service"` (`4` attributes including `telemetry.sdk.*`); paired with `OTEL_RESOURCE_ATTRIBUTES="service.name=from-attrs"` returns `service.name="from-attrs"`.
  - `otel.Resource.merge(res, otel.Resource.new([otel.Attribute { key: "service.name", value: .Str(fallback) }]))` replaces `service.name` **in place with count `1`** while preserving all `telemetry.sdk.*` attributes.

### Probe 5 — Still-Blocked Upstream Primitives
- **`http.BodyPlan.Spool`:** `http/server/exchange.blood:20` confirms `CompletedBody.Spooled` is still not produced (`Spool` routes arrive as `Buffered`).
- **`cli.Attrs.choices`:** Still informational in `std.sig:781`; keep explicit `match preset` in `cmd/vein-cli/scaffold.blood`.
- **`blood fmt`:** Still unshipped (`unknown command 'fmt'\nformatting is not implemented yet`); keep `scripts/fmt-check.sh`.

### Probe 6 — Workspace `0.0.28` Sweep & Verified Archive SHA-256 Checksums
- **`blood pkg update && blood pkg lock`:** 25 lockfile changes (`+ crypto 0.1.0`, `~24` packages bumped to commit `c3b7430d145ebedb7248e0b92a86780d14c8c211`, `+Random` on `sql.sqlite` & `bsqlite`). **Zero `awslc` or `allow_ffi` entries** in `package.lock` (Blood `0.0.28` omits `allow_ffi` when false).
- **`blood check --all-errors` sweep:** Exactly 24 refused definitions, all matching Slice 1 targets (`ws.blood`, `jwt.blood`, `auth_tests.blood`, `realtime.blood`, `test_tests.blood`, `realtime_tests.blood`, `trace_tests.blood`, `http_tests.blood`, `tasks-api/store.blood`, `auth-api/store.blood`). Zero ownership-settling or `@interior_mut` errors. Note: `examples/{tasks-api,auth-api}/store.blood` emit a secondary `service_wiring` message on `sql.sqlite.Open` until `std.sys.Random` is added to the enclosing function/layer `needs`, after which `blood check` passes cleanly.
- **Verified official Blood `0.0.28` CI archive SHA-256 checksums** (`https://anoma.ly/release/blood/files/${SHA256}/${ARCHIVE}`, all 3 verified HTTP `200` and matching `anomalyco/blood` `v0.0.28/SHA256SUMS.txt`):
  - `blood-0.0.28-linux-x86_64.tar.gz`: `6722f48ec0407017595c0539682077132385607710f1657e3766884a6483365b`
  - `blood-0.0.28-linux-arm64.tar.gz`: `657610f36a2c0b04148a651f2f1308f58ef304e11f2991a4b7e0ad2207db1bce`
  - `blood-0.0.28-macos-arm64.tar.gz`: `67037f4b13d6e8eacfd9f320dac2a02f9f6fe393263bed06d02ba281db2d9ee1`

---

## `v0.5.0` Blood `0.0.30` Empirical Spike (`Slice 0`)

> **Design spec:** `docs/designs/vein-v050-roadmap.md` (`Slice 0`, Issue `#85` — Blood `0.0.30` baseline before `#79` and `#81`)
> **Toolchain:** `blood 0.0.30 (#76630ce8, store vintage #0a10e4f8)` on macOS arm64 (`Apple clang version 21.0.0`).
> **Outcome:** All 6 probes verified directly against Blood `0.0.30` compiler/stdlib/packages and workspace `blood check`/`blood lint`. Every gate decision for Slices `1`–`4` is resolved.

### Probe 1 — Blood `0.0.30` Toolchain, Lockfile, CI AArch64 Clang Floor & Workspace Sweep
- **`blood pkg update`:** 25 package entries updated to Blood `0.0.30` commit `c28f09053cb2`; **zero `awslc` or `allow_ffi` entries** in `package.lock`.
- **Workspace `blood check --all-errors` sweep:** Zero `view_escapes`, zero `sql.where_all`, and zero `pub impl`/`priv impl` regressions. All load/typecheck failures matched expected `0.0.29`/`0.0.30` deltas (`log.OwnedRecord` -> `std.log.Record`, `log.OwnedField` -> `std.log.OwnedField`, `log.Record.Kind` -> `std.log.Record.Kind`, `log.own_fields` -> `std.log.own_fields`, `http.Duplex.from_detached` `Result`, `jwt.Validation.AudiencePolicy`, and `FailingCrypto` missing 9 new `crypto.Crypto` ops).
- **Verified official Blood `0.0.30` CI archive SHA-256 checksums** (`https://anoma.ly/release/blood/files/${SHA256}/${ARCHIVE}`, all 3 verified HTTP `200` and matching `anomalyco/blood` `v0.0.30/SHA256SUMS.txt`):
  - `blood-0.0.30-linux-x86_64.tar.gz`: `634709a5df3dcea0b6922ad6d48c426cfe92987f1457c4a13e678ab4915cf1ab`
  - `blood-0.0.30-linux-arm64.tar.gz`: `db755c912a1de54152ba1cb7bebcc0cf7266356416df4f29e650df3bae96a387`
  - `blood-0.0.30-macos-arm64.tar.gz`: `302e8fa1c7cdf15822870f8c4577eb7fd1f4796f06beedba6f545f2ac55007ed`
- **AArch64 Clang floor:** `.github/actions/setup-blood/action.yml` verifies `clang >= 18` on `Linux-ARM64` (installing `clang-19`/`lld-19` or `clang-18`/`lld-18` and setting `BLOOD_CC` when default `clang < 18`) and verifies `Apple clang >= 17` on `macOS-ARM64`.
- **Blood `0.0.30` lexicon lint note:** `blood lint` emits `advice lint[lex_banned_suffix]` on public functions ending in `_opt` (recommending `*_if_some` for setters/releasers skipping `.None`); Slice 2 uses `LifecycleHandle.release_if_some`.

### Probe 2 — `crypto.Disabled`, `jwt.Validation.AudiencePolicy` & `http.Duplex.from_detached`
- **`crypto.Disabled`:** Zero host caps, zero FFI, every fallible op fails `crypto.Error.Unsupported` and `ed25519_verify` returns `false`. Replaces `priv layer FailingCrypto: crypto.Crypto` in `pkg/vein/auth/auth_tests.blood` cleanly, allowing deletion of `allow_custom_crypto_layer` in `cmd/vein-cli/doctor.blood`.
- **`jwt.Validation.AudiencePolicy`:** Default `.Absent` rejects any present `aud` claim per RFC 7519 §4.1.3; `.RequireNonEmpty` requires `aud` present and non-empty (`[]` rejected), pairing with Vein's `accepted_audiences` allowlist check.
- **`http.Duplex.from_detached(move detached)`:** Returns `Result<http.Duplex, http.DetachedConn>`. On `.Err(rejected)`, `ws.blood` releases the WS permit, closes `rejected` via `rejected.close()`, logs `ws.detach_failed`, and returns without invoking `on_ws_close`. (`http.DetachedConn` has private fields with no public constructor, and `SocketTransport` always sets `owned: .Some(fd)`, so the `.Err` arm is unreachable under `SocketTransport` and verified statically by Blood's linear type checker.)

### Probe 3 — `STOP-GAP(blood)` Retirement Check & `std.log.Value`
- **`otel.http.Config.from_env(.Traces)` (`pkg/vein/http/otlp.blood`):** Verified in Blood `0.0.30` docs (`blood show --docs otel.http.Config.from_env`): `"Values are trimmed of ASCII space and tab (OWS) only; OWS-only values count as unset."` **Retain** `pkg/vein/http/otlp.blood`'s `build_otlp_config_from_env` `STOP-GAP(blood)` guard.
- **`http.Request.header` (`pkg/vein/http/headers.blood`):** Remains single-value `Option<str>`; **retain** `headers.blood` `STOP-GAP(blood)` scanner.
- **`blood fmt`:** Still unshipped (`unknown command 'fmt'\nformatting is not implemented yet`); **retain** `scripts/fmt-check.sh`.
- **`std.log.Value` / `std.log.Field`:** Exact 5 variants (`Str`, `Int`, `Uint`, `Float`, `Bool`), all covered in `vein.log.Redactor` (`redact.blood`), `write_record_json` (`sink.blood`), and `format_pretty_record` (`pretty.blood`).

### Probe 4 — `pkg/http` `HEAD`, `Body.SizedEmpty` & `http.Response.empty(304)`
- **`http.Response.empty(304u16)`:** Confirmed `content_type: ""`, empty `headers`, and `Body.Empty`.
- **`http.Body.SizedEmpty(n)`:** Confirmed bodyless variant carrying only a declared length for `HEAD` responses (`BodyMode.HeadOnly`); `with_conditional_etag` must return `res` untouched for `Body.SizedEmpty(_)` when no `ETag` is set.

### Probe 5 — `sql.sqlite.Open`, `readers: 0u64`, `sql.Db` Non-Shareability & Linux `sigprocmask`
- **`pub service sql.Db`:** Remains non-`shareable` (task-local) in Blood `0.0.30`, confirming the single long-lived DB actor in `examples/tasks-api` (Slice 3b).
- **`sql.sqlite.Open` & `OpenOptions`:** Confirmed `sql.sqlite.Open` configures WAL, `synchronous = NORMAL`, and `foreign_keys = ON` automatically, and `readers: 0u64` uses the single writer connection cleanly without opening an idle second reader connection (`busy_ms: 1_500u64`, `stmt_cache: .Lru { cap: 64u64 }`). `sql.sqlite` exports no standalone `Conn` type for `pkg/pool`.
- **Linux `sigprocmask` inheritance (`ADR-006`):** `ServiceRuntime.serve*` already forks `AsyncDrain`/OTLP inside `scope`; Slice 2 hoists/verifies signal handling and Slice 3b runs `--asan` + `--tsan` on the DB actor (with Wait-for-Upstream fallback noted in `docs/designs/vein-v050-roadmap.md` if Linux CI surfaces any pre-`Signals.open` `sigprocmask` regression).

### Probe 6 — `std.sys.Clock.now()` Monotonicity & Readiness Loop
- **`std.sys.Clock.now() -> u64`:** Documented as `"Nanoseconds from an arbitrary fixed point, for measuring elapsed time"` (monotonic), backed by the 1-line `now_ns < last_ok_ns` fail-closed rollback guard in `LifecycleHandle.readiness_status`.

