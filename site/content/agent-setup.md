Vein is built to be easy for both you **and** your coding agents to work in. Instead of guessing framework magic or grepping giant docs, an agent can inspect exact live signatures, validate your OpenAPI spec, and catch security issues in deterministic JSON.

## 1. Point Your Agent at `SKILL.md`

Vein ships a compact, high-signal cheat sheet (`skills/vein/SKILL.md`, under 250 lines) covering every package, CLI command, and common pitfall. Reference it in your project's agent instructions or prompt:

```text
Read skills/vein/SKILL.md, then add a GET /tasks/{id} route to my Vein v0.5.0
service using routes_from_registry and vein.http.path_param<u64>.
```

## 2. Inspect Live Signatures Before Editing

Encourage agents to query live types and effects instead of memorizing APIs:

```sh
blood map --sig 'vein.*'
blood map --sig 'vein.http.*'
blood show --docs vein.http.ServiceRuntime
vein guide http-query
vein guide traps
```

Every `vein.*` helper declares static `needs` and `fails` clauses — so agents know immediately whether a function can hit the network, read the filesystem, or fail with `vein.core.Error`.

## 3. Recommended Inner Loop for Your App

```sh
# 1. Type-check, lint, and run your service tests
blood check && blood lint && blood test

# 2. Verify OpenAPI 3.2.0 matches your Registry with zero drift
vein openapi --check --json

# 3. Check CORS, tracer seeding, secrets, and banned packages
vein doctor --strict --json
```

All `vein` CLI commands support `--json` with stable exit codes (`0` ok, `1` I/O error, `2` drift or strict failure, `3` refused), making them straightforward for agents and CI pipelines to parse:

```json
{"schema_version":1,"ok":true,"command":"doctor","dry_run":false,"diagnostics":[],"data":{"strict":true,"files_scanned":42}}
```

## 4. Machine-Readable Docs Endpoints

Every page on this site is available as clean Markdown with no HTML chrome:

| Endpoint | Format | Purpose |
|---|---|---|
| `/llms.txt` | `text/plain` | Concise index of all Vein guides and endpoints |
| `/llms-full.txt` | `text/plain` | Full Vein `v0.5.0` documentation corpus in one Markdown file |
| `/docs/<slug>.md` | `text/markdown` | Raw Markdown mirror for any guide (e.g., `/docs/auth.md`) |
| `Accept: text/markdown` | `text/markdown` | Negotiated directly on `/`, `/benchmarks`, `/guides`, `/packages`, `/docs/<slug>` |
| `/benchmarks.md` | `text/markdown` | Full 12-row benchmark matrix, environment, and caveats |

> **Tip:** Paste `/docs/auth.md` or `/docs/http-query.md` directly into an agent prompt when implementing a specific feature — raw Markdown keeps code blocks and Mermaid sources intact with minimal token overhead.
