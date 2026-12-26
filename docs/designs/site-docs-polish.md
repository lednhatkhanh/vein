# Issue #1 — Static-First Vein Docs: `pkg/mermaid` SVGs, Client-Side Fuzzy Search, and Mobile/Theme Polish

* **Author:** Khanh Le (`@lednhatkhanh`)
* **Status:** Implemented
* **Date:** 2026-12-26
* **Linked Issue / Milestone:** [`lednhatkhanh/vein#1`](https://github.com/lednhatkhanh/vein/issues/1) (`v0.1.1 — Docs Polish & Post-Launch`)

--------------------------------------------------------------------------------

## Overview

This design covers the remaining documentation site polish for Vein's pure-Blood documentation app (`vein-docs` in [`site/`](../../site)) under a **static-first GitHub Pages** hosting model, superseding [ADR-020](../DECISIONS.md#adr-020-dogfooded-vein--htmx-documentation-site-site-with---export-static--agent-llmstxt) with `ADR-022`. (`ADR-020` previously planned `Vein + htmx` with `hx-boost="true"`, server-side `pkg/fuzzy`, and live Caddy-hosted `QUERY`/SSE demos.)

The site serves two audiences from one Markdown source of truth in `site/content/`:

1. **Human readers** browsing static HTML exported via `vein-docs --export-static` on GitHub Pages (or previewed locally via `blood run site`), who need themed architecture/protocol diagrams in `ink` (dark) and `paper` (light), client-side subsequence search across pages and sections, native `md.to_html` heading-slug deep links, and copyable `curl` recipes.
2. **Coding agents** consuming `/docs/<slug>.md`, `/index.md`, `/llms.txt`, and `/llms-full.txt`, who read raw Mermaid text in Markdown with zero inline `<svg>` markup.

All docs-only Blood dependencies (`md`, `html`, `syntax`, `mermaid`, and `color`) remain isolated inside `site/package.blood`, with zero dependency or API changes in `pkg/vein/*` or `cmd/vein-cli`.

## The Problem

Four gaps remain in `site/` after the `v0.1.0` launch:

1. **Diagrams are limited to static ASCII and decorative right-rail artwork:** `site/content/architecture.md` relies on a raw `text` code block for the 6 library packages + 2 binaries DAG, and `http-lanes.md`, `http-query.md`, and `realtime.md` lack inline protocol flow diagrams. Readers have to reconstruct request lanes, `QUERY` cache/fallback paths, and SSE/WS lifecycles from prose and code snippets.
2. **Search is substring-only and section anchors are injected after initial navigation:**
  * `#vein-search-index` (an inline `<script id="vein-search-index" type="application/json">` element) only indexes 17 top-level pages using exact substring matching in `site/static/site.js`, with no section-level results, no subsequence scoring, and no `ArrowUp`/`ArrowDown`/`Enter` keyboard navigation.
  * `site/static/site.js` previously assigned `id="sec-N"` after `DOMContentLoaded` (`initTocAnchors`), which runs deterministically after the browser attempts initial fragment scrolling, so cross-page section links landed at the top of the page. Using `md.to_html`'s native deduplicated heading IDs directly resolves this at export/render time.
  * `extract_toc_headings` in `site/pages.blood` scans raw Markdown lines for `## ` without skipping fenced code blocks, indented blocks, or Setext/inline-formatted headings, causing TOC labels and anchors to drift from rendered `<h2>` tags.
3. **Inert `htmx` scaffolding and per-request disk I/O create drift and reactor stalls:**
  * `site/layout.blood` emits `<body hx-boost="true">`, `site/app.blood` branches on `HX-Request: true`, and `site/static/site.js` + `site/static/dither-anim.js` listen for `htmx:afterSwap` even though `htmx` is not loaded and GitHub Pages is static. Leaving unused `htmx` branches violates [ADR-019](../DECISIONS.md#adr-019-agent-first-ergonomics-p0-scaffoldopenapi-fixes--pre-v010-surface-simplification) (zero dead code).
  * In local server mode (`site/app.blood`), `DocsDispatcher` calls `load_pages(content_root)` and re-renders Markdown on every `.Inline` (single-threaded HTTP reactor) request, while static asset routes also call `http.serve_file` on `.Inline` and `render_home_page` runs 14 `pkg/syntax` highlight calls per request — blocking the reactor under [ADR-003](../DECISIONS.md#adr-003-dual-service-http-runtime-httpexchange--workerhandler).
4. **Missing `curl` recipes and mobile diagram containment:** `/docs/http-query` and `/docs/realtime` show wire examples and Blood snippets, but lack copyable `curl` recipes tied to `examples/notes-api` and `examples/realtime-chat` so readers can test RFC 10008 `QUERY` and SSE locally without a hosted playground server. Wide inline SVGs also need horizontal scroll containment on narrow viewports (`<= 680px`).

## Goals

* **Server-rendered `pkg/mermaid` SVGs (`site/` only):** Add Blood `v0.0.23`'s `mermaid` and `color` packages (zero FFI, `caps: []` — Blood's zero-host-capability ceiling requiring zero `workspace.blood` transitive `grants`) to `site/package.blood`; render ```` ```mermaid ```` fences to inline SVG 1.1 using `ink`/`paper` CSS variables inside `overflow-x: auto` containers, falling back to an HTML-escaped code block on parse/layout error while failing CI if any real docs diagram hits fallback.
* **Diagram coverage on core docs:** Add inline ```` ```mermaid ```` diagrams to `architecture.md`, `http-lanes.md`, `http-query.md`, and `realtime.md` while preserving raw Mermaid text in `/docs/*.md` and `/llms-full.txt`.
* **Native `md.to_html` heading IDs & unified client subsequence search:** Use `md.to_html`'s built-in `heading_ids: true` deduplicated slugs and extract `DocHeading { id, text }` in one pass over `md.to_html` output (skipping `<pre>...</pre>`), expand `#vein-search-index` with script-safe JSON escaping (`<` -> `\u003c`) to include pages plus `## ` section headings on Markdown-rendered pages (prefixed under `--base-path /vein` or `""` on custom domains), and upgrade `site/static/site.js` with subsequence scoring, `ArrowUp`/`ArrowDown`/`Enter` keyboard navigation, and `dialog.close()` on result selection.
* **Unified `SiteSnapshot` & ADR-003 compliance in local `vein-docs`:** Preload and pre-render pages, `home_html`, `benchmarks_html`, and `#vein-search-index` once into a single `SiteSnapshot` shared by both `--export-static` and local `DocsDispatcher`, and route static asset serving (`http.serve_file`) onto `.Worker` (`dispatch_worker`) so `.Inline` performs zero `std.sys.Fs` reads and zero `md`/`syntax`/`mermaid` work per request.
* **Static runnable recipes for `QUERY` & SSE:** Add ```` ```sh ```` `curl` recipes and HTTP wire transcripts on `/docs/http-query` and `/docs/realtime` targeting `examples/notes-api` and `examples/realtime-chat`.
* **Zero dead `htmx` code & aligned records:** Remove inert `hx-boost="true"`, `is_htmx_request` / `HX-Request` branches, `render_fragment`, `data-toc-heading`, and `htmx:afterSwap` listeners; add responsive `.mermaid-diagram`, `.prose h2` `scroll-margin-top`, `.search-result-item.active`, and `focus-visible` CSS rules; append `ADR-022` (marking `ADR-020` `Superseded by ADR-022`) in `docs/DECISIONS.md`; and sync `README.md`, `PLAN.md`, `ROADMAP.md`, and GitHub Issue `#1`.
* **Green finish gates:** Pass `./scripts/check.sh` (including `fmt-check`, `blood check`, `blood lint`, `blood lint --dead`, `blood test`, `vein doctor --strict` — Vein's static security/hygiene audit CLI — and updated `--export-static` smoke checks).

## Non-Goals

* **Live server hosting & deployment pipelines:** Provisioning a VPS/Caddy, Cloud Run, Fly, or Altare (free-tier container host) server or setting up `prod`/`dev` deploy workflows. GitHub Pages (`--export-static`) stays the sole published host.
* **GitHub Pages custom domain DNS/settings cutover:** `.github/workflows/pages.yml` reads `steps.pages.outputs.base_path` from `actions/configure-pages@v5` so it works seamlessly at `/vein` today and at `/` once DNS and the `vein.khanhle.space` custom domain setting are enabled; actual DNS and repository Settings changes remain manual.
* **Interactive live `/playground` endpoints:** Adding live `QUERY /playground/query` (`QueryCache`) or `GET`/`QUERY /playground/events` (`http.SseHub.MemoryWithKey`) routes and abuse caps.
* **Server-side `pkg/fuzzy` and vendored `htmx.min.js`:** Maintaining a `GET /search?q=...` endpoint that cannot run on GitHub Pages or shipping a second search engine.
* **Framework changes:** Any edits to `pkg/vein/*` or `cmd/vein-cli`.

## Open Questions

*(All design questions resolved — dual-theme Mermaid SVG strategy settled as single SVG with near-`ink` sentinel hex values rewritten to `var(--token, #fallback)` CSS variables.)*

## Critical User Journeys (CUJs)

### CUJ 1: Reading Themed Architecture & Protocol Diagrams on Desktop and Mobile

* **Given:** The static site exported by `vein-docs --export-static` is open on GitHub Pages (`/vein`) in either `ink` (dark) or `paper` (light) theme, on desktop or a `375px`/`680px` mobile viewport.
* **When:** A reader opens `/docs/architecture`, `/docs/http-lanes`, `/docs/http-query`, or `/docs/realtime` and toggles the color theme between `ink` and `paper`.
* **Then:** Each ```` ```mermaid ```` block renders as an inline SVG whose `fill`, `stroke`, and `text` attributes reference active theme CSS variables (`var(--ink, ...)`, `var(--surface-elevated, ...)`, `var(--surface, ...)`, `var(--hairline-strong, ...)`) with zero unrewritten sentinel colors, stays contained within an `overflow-x: auto` wrapper satisfying `document.documentElement.scrollWidth <= window.innerWidth`, and triggers zero `.prose-code-lang">mermaid<` fallback code blocks.

### CUJ 2: Deep-Linking to a Documentation Section via Subsequence `⌘K` Search

* **Given:** A reader is on any page of the GitHub Pages deployment under subpath `/vein` (or local `vein-docs`).
* **When:** The reader presses `⌘K` (or `Ctrl+K`), types a partial or abbreviated section query (such as `qcache` or `5stage`), navigates results with `ArrowDown`/`ArrowUp`, and presses `Enter` (or clicks a result).
* **Then:** Matching pages and `## ` section headings appear in the modal with exact title matches ranked ahead of group/summary and ordered-subsequence matches, making zero network requests; activating a result closes `<dialog>`, navigates to `/vein/docs/<slug>#<heading-id>`, and scrolls the `<h2 id="<heading-id>">` heading into view below the 56px sticky header on initial page load.

### CUJ 3: Coding Agent Reading Raw Markdown and `/llms-full.txt`

* **Given:** A coding agent fetches `/docs/architecture.md` or `/llms-full.txt` from GitHub Pages (or requests `Accept: text/markdown` against local `vein-docs`).
* **When:** The agent parses the Markdown content.
* **Then:** The response contains raw ```` ```mermaid ```` graph syntax and Markdown tables with zero `<svg>` elements, and `/llms.txt` + `/llms-full.txt` URLs are prefixed under `--base-path /vein`.

### CUJ 4: Testing RFC 10008 `QUERY` and SSE Locally From Docs Recipes

* **Given:** A developer reads `/docs/http-query` or `/docs/realtime` on the static GitHub Pages site.
* **When:** The developer copies the documented `curl` commands and runs them against local `examples/notes-api` or `examples/realtime-chat` (`http://127.0.0.1:8080`).
* **Then:** The commands execute against the running example services and return the documented status codes and headers (`Cache-Control: private`, `Accept-Query`, `ETag`/`304`, `Deprecation`/`Sunset`, or `text/event-stream` frames).

--------------------------------------------------------------------------------

## Technical Plan (Architecture)

### High-Level Data Flow

```text
site/content/*.md (17 pages, raw ```mermaid & ```blood/http/sh fences)
        │
        ├──► Raw Markdown Endpoints (for coding agents — zero inline SVG)
        │      ├── /docs/<slug>.md, /index.md, /benchmarks.md, /guides.md, /packages.md
        │      ├── /llms.txt
        │      └── /llms-full.txt
        │            └──► [--export-static --base-path] apply_text_base_path
        │
        └──► Unified SiteSnapshot (shared by local vein-docs & --export-static)
               ├── Markdown-backed pages (is_doc || guides || packages):
               │     ├── md.to_html(md)              [native heading_ids: true, escapes raw HTML, validates URLs]
               │     ├── extract_h2_headings(html)   [single pass: extracts DocHeading { id, text }]
               │     └── highlight_markdown_html     [runs AFTER heading pass]
               │           ├── ```mermaid ──► site/mermaid.blood (pkg/mermaid + near-ink -> var(--*, #fallback))
               │           └── other code ──► pkg/syntax highlighting + copy bar
               ├── Bespoke HTML pages (index, benchmarks):
               │     └── Pre-rendered home_html & benchmarks_html (headings: [], no section entries)
               ├── build_search_index_json(rendered) [pages + Markdown #<slug> sections, < escaped as \u003c]
               └── render_shell(...)                 [no hx-boost, no HX-Request, Vary: Accept]
                     ├── Local vein-docs: .Inline serves memory snapshot; .Worker serves static files
                     └── --export-static: apply_html_base_path prefixes href="/, src="/, "url":"/
```

### Component Architecture & Contracts

#### 1. `site/package.blood` & Capability Boundary
* Add `mermaid` and `color` (both `caps: []` in Blood `v0.0.23`; `mermaid` depends only on `color` and `xml`, requiring zero `workspace.blood` `grants`) strictly to `site/package.blood`. Zero changes to `pkg/vein/*` or `cmd/vein-cli`.

#### 2. `site/mermaid.blood` — Server-Rendered Single-SVG Dual-Theme Renderer
* Calls `mermaid.render_svg_bare` (static SVG 1.1 with XML-escaped labels, zero `<script>`, zero `<foreignObject>`, zero `<defs>` IDs, and no outer background `<rect>`).
* **Near-`ink` sentinel palette -> `var(--token, #fallback)`:** Pass 10 distinct dark-palette `color.Rgba` values (matching Vein's `ink` theme with ±1 LSB disambiguation for shared roles) into `mermaid.Style`, then rewrite emitted `#rrggbb` values inside `fill=`/`stroke=` attributes to `var(--token, #fallback)` CSS variables (mapping `cluster_fill` to `var(--surface, #0a0a0a)` so subgraphs contrast against `var(--surface-elevated)` in both `ink` and `paper` themes). If an upstream version ever adds a derived color or an SVG is viewed standalone, it degrades to Vein's dark palette rather than neon hues.
* **Render error fallback & CI gate:** `render_mermaid_svg(src)` returns `Option<str>` so `highlight_markdown_html` wraps `.Some(svg)` in `<figure class="mermaid-diagram"><div class="mermaid-scroll">...</div></figure>` and falls through on `.None` to its existing `.prose-code-wrap` + `highlight_by_lang` HTML-escaping path. To prevent broken real-doc diagrams from shipping silently, `site_tests.blood` and `scripts/check.sh` assert all 4 diagram pages emit `<figure class="mermaid-diagram">` and zero `prose-code-lang">mermaid<` fallback blocks.
* **Diagram placement (4 docs pages, no hardcoded hex `classDef`):**
  * `site/content/architecture.md`: Replace the static `text` DAG box with a `flowchart TD` diagram covering the 6 library packages and 2 binaries (`vein-cli`, `vein-docs`).
  * `site/content/http-lanes.md`: Add two `flowchart LR` diagrams (request lane dispatch `.Inline` vs `.Worker`/`OffloadGate`, and the 5-stage graceful shutdown lifecycle).
  * `site/content/http-query.md`: Add a `sequenceDiagram` covering `OPTIONS`/`QUERY`/`POST` fallback -> `QueryCache` (`scope_key`) -> `200`/`304`/`415`/`422`.
  * `site/content/realtime.md`: Add a `sequenceDiagram` covering `GET`/`QUERY` SSE via `SseHub` and RFC 6455 WS `101` upgrade -> `WsHub` -> `1001 Going Away` drain.

#### 3. Native Heading IDs & Inline Search Index (`site/pages.blood`)
* Use Blood `v0.0.23`'s `md.to_html(markdown)` directly (which enables `heading_ids: true` and emits deduplicated heading IDs by default).
* Replace the old dual-parser approach (`extract_toc_headings` on raw Markdown) with a single pass `extract_h2_headings(raw_html)` running on `md.to_html` output **before** `highlight_markdown_html`. Skipping `<pre>...</pre>` blocks, it collects `DocHeading { id, text }` from each `<h2 id="...">` with tag-stripped, entity-unescaped text — keeping TOC, search, and rendered `<h2>` anchors in exact 1:1 lockstep with zero custom ID stamping.
* `build_search_index_json` emits `"Home"` (`/`) and `"Performance & Benchmarks"` (`/benchmarks`) as `kind: "page"`, emits all other pages as `kind: "page"`, and emits `kind: "section"` entries (with empty `summary`) **only** for Markdown-rendered pages (`is_doc || slug == "guides" || slug == "packages"`), escaping `<` as `\u003c` before embedding inside `<script id="vein-search-index" type="application/json">`.

#### 4. Client-Side Subsequence Search & Keyboard Navigation (`site/static/site.js`)
* Replace the substring filter with a deterministic case-insensitive scorer (~30 lines, zero dependencies) ranking exact `title` substrings ahead of `group`/`summary`/`url` and ordered-subsequence matches (with word-boundary and consecutive-character bonuses), capped at 12 results.
* Empty query renders top-level `page` items only; `ArrowDown`/`ArrowUp`/`Enter` support keyboard navigation with valid ARIA `combobox`/`listbox`/`option` roles; activating any result closes `<dialog>` so same-page `#<slug>` jumps are not obscured. Delete `initTocAnchors` and `htmx:afterSwap`.

#### 5. Unified `SiteSnapshot`, `.Worker` Static Assets & Dead `htmx` Removal
* Build one immutable `SiteSnapshot` (single `pages: Vec<RenderedPage>` with `prose_html: str` for `Portable`/`Clone` safety on `shareable service Dispatcher`, plus pre-rendered `home_html`, `benchmarks_html`, and `search_index_json`) consumed identically by both `--export-static` and local `DocsDispatcher`.
* Move the 3 static asset routes (`ROUTE_STATIC_*`) to `lane: .Worker` (`dispatch_worker`) so `.Inline` performs zero `std.sys.Fs` reads and zero `md`/`syntax`/`mermaid` work per request (strict [ADR-003](../DECISIONS.md#adr-003-dual-service-http-runtime-httpexchange--workerhandler) compliance).
* Remove `<body hx-boost="true">`, `is_htmx_request`, `HX-Request: true` branches, `render_fragment`, `data-toc-heading`, and `htmx:afterSwap` listeners (`site.js`, `dither-anim.js`), simplifying `Vary` to `Vary: Accept`.

#### 6. Static `QUERY` / SSE Wire Transcripts, `curl` Recipes & Theme/Mobile CSS
* Add ```` ```sh ```` `curl` recipes in `site/content/http-query.md` (against `examples/notes-api`) and `site/content/realtime.md` (against `examples/realtime-chat`).
* Add `.mermaid-diagram`, unconditional `overflow-x: auto` `.mermaid-scroll`, SVG sans/monospace typography rules, `scroll-margin-top: 76px` on `.prose h2` and `#doc-top`, active/focus search result styles, and `@media (max-width: 680px)` containment rules in `site/static/site.css`.

#### 7. Governance & Docs Sync
* Append **`ADR-022`** (*Static-First GitHub Pages Documentation Site*) to `docs/DECISIONS.md`, mark `ADR-020` as `Superseded by ADR-022` (preserving `ADR-020`'s heading/anchor per append-only ADR rules), and sync `README.md`, `PLAN.md`, `ROADMAP.md`, `site/content/architecture.md`, `site/content/packages.md`, and `scripts/check.sh`.

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: Hosting Live `vein-docs` on Cloud Run, Vercel, Netlify, Altare, or a VPS + Caddy

* **Pros:** Allows live over-the-wire `QUERY`, SSE, `Accept: text/markdown` header negotiation, and server-side `GET /search?q=...` on the public domain.
* **Cons:** Managed L7 edge proxies (Google Front End on Cloud Run, Vercel Edge, Netlify Edge, Cloudflare orange-cloud, shared container ingress on Altare) either cannot execute compiled Blood binaries or risk rejecting RFC 10008 `QUERY` with `405`/`501`. Running a dedicated VPS (Hetzner/DigitalOcean/Vultr + Caddy) solves `QUERY` forwarding but introduces ongoing billing, OS patching, TLS/deploy ops, and public abuse exposure disproportionate to a documentation site.
* **Reason for Rejection:** Staying static on GitHub Pages keeps hosting cost and operational burden at zero while serving both humans and coding agents from `--export-static`.

### Alternative B: Interactive Live RFC 10008 `QUERY` and SSE `/playground` Page

* **Pros:** Lets readers click buttons in the browser to execute live `QUERY` requests and view real `text/event-stream` bursts against `vein.http`.
* **Cons:** Requires a live server host, switching `site/main.blood` to `http.SseHub.MemoryWithKey`, enforcing `subscriber_count` admission caps (Blood `v0.0.23`'s `http.SseHub` has no server-side `close(conn_id)` or `max_subscribers` config field), wiring `QueryCache` lifecycle teardown, allowlisting `scope_key` values against unbounded cardinality, driving `QUERY` SSE via `fetch()` + `ReadableStream`, and maintaining a dual `SiteMode { Live, Static }` rendering path.
* **Reason for Rejection:** Static HTTP wire transcripts, copyable `curl` recipes, and the runnable `examples/notes-api` and `examples/realtime-chat` services cover documentation needs without that runtime and maintenance surface.

### Alternative C: Server-Side `pkg/fuzzy` + Vendored `htmx.min.js` (`GET /search?q=...`)

* **Pros:** Dogfoods Blood's `pkg/fuzzy` package and `htmx` fragment swaps in local `vein-docs` mode.
* **Cons:** GitHub Pages cannot serve dynamic `/search` fragments, so a server-side search endpoint would only run on `localhost` while GitHub Pages would still require a separate client-side JS search engine — creating two code paths that can drift in ranking, indexed fields, and UI.
* **Reason for Rejection:** Upgrading the existing `#vein-search-index` client-side search gives one unified search engine across both GitHub Pages and local preview with zero extra dependencies.

### Alternative D: Fixing `<body hx-boost="true">` Instead of Removing It

* **Pros:** Keeps SPA-style full-page transitions if `htmx` were ever re-introduced.
* **Cons:** Enabling `hx-boost="true"` with `htmx.min.js` triggers four separate defects in the current codebase: chrome stripping on `HX-Request: true` (`site/app.blood`), hijacking `.md` and `/llms.txt` links into `<body>`, detaching `DOMContentLoaded` listeners in `site/static/site.js`, and leaking `requestAnimationFrame` loops in `site/static/dither-anim.js`.
* **Reason for Rejection:** Once `htmx` is dropped, removing the inert `hx-boost="true"` attribute and `HX-Request` branches eliminates all four risks and upholds [ADR-019](../DECISIONS.md#adr-019-agent-first-ergonomics-p0-scaffoldopenapi-fixes--pre-v010-surface-simplification).

### Alternative E: Dual Mermaid SVGs (`.only-dark` + `.only-light`)

* **Pros:** Zero SVG string post-processing, zero risk of linear-to-sRGB sentinel rounding drift, and matches the existing `band-*-dark/light.png` illustration convention.
* **Cons:** Roughly doubles inline SVG DOM/HTML size on pages with multiple diagrams and requires keeping two Blood palette structs in sync with `site/static/site.css`.
* **Reason for Rejection:** Single SVG with near-`ink` sentinel hex values rewritten to `var(--token, #fallback)` CSS variables halves inline SVG payload and switches themes directly from `site/static/site.css` tokens (guarded by unit tests asserting all sentinel hexes rewrite cleanly).

### Alternative F: Single Mermaid SVG With CSS `[fill]`/`[stroke]` Attribute Overrides

* **Pros:** Single SVG payload with zero Blood string rewriting.
* **Cons:** Couples `site/static/site.css` directly to `pkg/mermaid`'s internal default hex palette, and breaks if two semantic roles share the same default hex color or if upstream updates `Style.dark()`.
* **Reason for Rejection:** Explicit near-`ink` sentinels map each semantic role deterministically to CSS variables with dark-palette fallback values.

--------------------------------------------------------------------------------

## Risks & Mitigations

* **Stored XSS via inline `<script id="vein-search-index">` JSON:** `std.json.Writer` does not escape `<` or `/`. *Mitigation:* Escape `<` as `\u003c` before embedding inside `<script>` and cover `</script><script>alert(1)</script>` headings with a regression test.
* **Upstream `pkg/mermaid` formatting churn or silent broken diagrams:** Blood `v0.0.23` packages evolve without back-compat shims ([ADR-001](../DECISIONS.md#adr-001-track-latest-blood--zero-backward-compatibility)), and silent fallback could hide a syntax typo. *Mitigation:* Compute exact emitted `#rrggbb` strings via `color.to_srgb_u8`, emit `var(--token, #fallback)` using near-`ink` fallbacks (never neon hues), and fail `site_tests.blood` and `scripts/check.sh` if any of the 4 real docs pages emits a `prose-code-lang">mermaid<` fallback or surviving sentinel hex.
* **Inline search-index scaling (`O(N_pages × N_sections)`):** Duplicating `#vein-search-index` inline across exported HTML files stays small at 17 pages + ~75 sections (~6–8 KB uncompressed without section summaries, ~1.5 KB gzipped). *Mitigation:* Drop `summary` from `kind: "section"` entries; revisit moving to `/static/search-index.json` only if the docs corpus exceeds ~60 pages / ~50 KB uncompressed.
* **Literal `"url":"/` base-path rewriting:** `apply_html_base_path` rewrites `"url":"/` across HTML for GitHub Pages subpath `/vein`. *Mitigation:* Keep compact `std.json.Writer` formatting covered by `site_tests.blood`, and avoid literal `"url":"/` strings in documented JSON examples (or scope rewriting if needed later).
* **Local authoring reload trade-off:** Startup `SiteSnapshot` preloading means editing `site/content/*.md` during local `blood run site` preview requires restarting the server to see changes (acceptable given ~1s dev rebuilds).

--------------------------------------------------------------------------------

## Non-Functional Requirements

* **Security & XSS Safety:** `mermaid.render_svg_bare` emits static SVG 1.1 with XML-escaped labels and zero `<script>`, `<foreignObject>`, or `<defs>` IDs. Sentinel rewriting operates strictly on `fill=`/`stroke=` attribute values mapped to constant `var(--token, #fallback)` strings. Inline search-index JSON escapes `<` as `\u003c`. On Mermaid render error, raw source is HTML-escaped inside the fallback code block.
* **Performance & Bundle Size:** Static HTML adds single-SVG diagrams on 4 docs pages plus ~6–8 KB of section search entries (compressed by HTTP gzip/Brotli on GitHub Pages). Local `vein-docs` serves pre-rendered `SiteSnapshot` data from RAM on `.Inline` and serves static files on `.Worker`, doing zero `std.sys.Fs` reads and zero `md`/`syntax`/`mermaid` work per `.Inline` request.
* **Rollout & Rollback:** PR scoped to `site/`, `scripts/check.sh`, `docs/DECISIONS.md`, `README.md`, `PLAN.md`, `ROADMAP.md`, and Issue `#1`. Deploying to GitHub Pages runs automatically on merge to `main` via `.github/workflows/pages.yml`; rollback is a standard `git revert` commit.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

### Phasing & Checkpoints

Partition work into 4 incremental phases that each leave the workspace buildable and testable:

* **Phase 1 — Mermaid SVG Pipeline & Styles:** Items 1, 2, 3, Mermaid CSS in Item 12, and Mermaid unit tests in Item 14.
  * *Checkpoint:* `./scripts/check.sh fast site` passes.
* **Phase 2 — Single-Pass Headings, Unified `SiteSnapshot`, `.Worker` Static Assets & Dead `htmx` Cleanup:** Items 4, 5, 6, 7, 8, 9, 11, and snapshot/anchor/XSS tests in Item 14.
  * *Checkpoint:* `./scripts/check.sh fast site && blood lint --dead` passes with 0 dead definitions.
* **Phase 3 — Client Subsequence `⌘K` Search & Mobile/Theme CSS:** Item 10 and search/sticky-header/mobile CSS in Item 12.
  * *Checkpoint:* `./scripts/check.sh fast site` passes and local manual `⌘K` / `#<heading-id>` check succeeds.
* **Phase 4 — Docs Diagrams, `curl` Recipes, CI Smoke Checks & Governance Sync:** Items 13, 14 (real-content 4-page Mermaid test), 15, and 16.
  * *Checkpoint:* `./scripts/check.sh` passes and live `curl` verification against `examples/notes-api` and `examples/realtime-chat` succeeds.

### Target Files to Create/Modify

#### 1. `site/package.blood` (Modify)
* **Type / Scope:** Blood package manifest
* **Proposed Changes:** Add `Dep { name: "mermaid", source: .Blood }` and `Dep { name: "color", source: .Blood }` to `deps` (both `caps: []`; zero `workspace.blood` `grants` changes; run `blood pkg lock` to update tracked `package.lock`). Leave `pkg/vein/*` and `cmd/vein-cli` untouched.

#### 2. `site/mermaid.blood` (Create)
* **Type / Scope:** Blood module (`namespace vein_docs`)
* **Proposed Changes:**
  * Declare `priv fn vein_mermaid_style() -> mermaid.Style` starting from `mermaid.Style.dark()` with 10 normative distinct near-`ink` RGBA `u32` sentinel constants via `color.from_rgba_u32(...)`:
    * `text`: `0xedebe7ff` -> `var(--ink, #edebe7)`
    * `muted`: `0x9a9892ff` -> `var(--ink-secondary, #9a9892)`
    * `surface`: `0x0a0a0aff` -> `var(--surface, #0a0a0a)`
    * `surface_border`: `0x262626ff` -> `var(--hairline, #262626)`
    * `node_fill`: `0x111111ff` -> `var(--surface-elevated, #111111)`
    * `node_border`: `0x3a3a3aff` -> `var(--hairline-strong, #3a3a3a)`
    * `line`: `0x9a9893ff` -> `var(--ink-secondary, #9a9892)`
    * `cluster_fill`: `0x0a0a0bff` -> `var(--surface, #0a0a0a)` (distinct from `var(--surface-elevated)` in `[data-theme="light"]`, where `--surface-code` equals `--surface-elevated` `#ece9e2`)
    * `cluster_border`: `0x3a3a3bff` -> `var(--hairline-strong, #3a3a3a)`
    * `label_bg`: `0x0a0a0cff` -> `var(--ground, #0a0a0a)`
  * Provide `priv fn sentinel_hex(c: color.Rgba) -> str` computing `#rrggbb` via `color.to_srgb_u8` + `std.enc.hex_digit_lower` (matching `pkg/mermaid/svg.blood`), and `priv fn rewrite_mermaid_theme(svg: str) -> str` scanning `fill="#rrggbb"` and `stroke="#rrggbb"` attributes in a single pass and replacing each computed sentinel hex with its `var(--token, #fallback)` value.
  * Provide `pub fn render_mermaid_svg(src: str) -> Option<str>` calling `try mermaid.render_svg_bare(src, vein_mermaid_style())`, returning `.Some(rewrite_mermaid_theme(svg))` on `.Ok(svg)` and `.None` on `.Err(_)`.

#### 3. `site/highlight.blood` (Modify)
* **Type / Scope:** Blood module (`namespace vein_docs`)
* **Proposed Changes:**
  * Change `unescape_html_entities` visibility from `priv` to `pub` so `site/pages.blood` can reuse it when extracting plain heading text.
  * In `highlight_markdown_html(raw_html: str)`: for every `<pre><code...>...</code></pre>` block, increment `blk_idx` on both SVG renders and fallbacks. When `lang == "mermaid"`, call `render_mermaid_svg(decoded)` (where `decoded` is already unescaped by `unescape_html_entities`). On `.Some(svg)`, emit `<figure class="mermaid-diagram"><div class="mermaid-scroll">$svg</div></figure>`. On `.None`, fall through to the existing `.prose-code-wrap` + `highlight_by_lang` escaping path (`<span class="prose-code-lang">mermaid</span>` + `data-copy="code-blk-$blk_idx"` + HTML-escaped source).

#### 4. `site/pages.blood` (Modify)
* **Type / Scope:** Blood module (`namespace vein_docs`)
* **Proposed Changes:**
  * Add `pub struct DocHeading { pub id: str, pub text: str }` and `pub struct RenderedPage { pub page: DocPage, pub prose_html: str, pub headings: Vec<DocHeading> }` (`str` rather than `html.Html` so `SiteSnapshot` stays `Portable` and `Clone` for `shareable service Dispatcher`) and `pub struct SiteSnapshot { pub pages: Vec<RenderedPage>, pub search_index_json: str, pub home_html: str, pub benchmarks_html: str }`.
  * Add `pub fn extract_h2_headings(raw_html: str) -> Vec<DocHeading>`: scan `md.to_html` output skipping `<pre>...</pre>` regions; for each `<h2 id="...">...</h2>`, collect `DocHeading { id, text }` with inline HTML tags (`<code>`, `<em>`, `<a>`, etc.) stripped and entities decoded via `unescape_html_entities`.
  * Add `pub fn render_markdown_with_headings(markdown: str) -> (str, Vec<DocHeading>)` (removing `render_markdown`) running in strict order: `md.to_html(markdown)` -> `extract_h2_headings` -> `highlight_markdown_html` (so `extract_h2_headings` scans unmodified `<pre><code>` blocks and never touches Mermaid `<svg>` output).
  * Add `pub fn build_search_index_json(rendered: [RenderedPage]) -> str` (moved from `site/layout.blood`): emit hardcoded `"Home"` (`"/"`, `kind: "page"`) and `"Performance & Benchmarks"` (`"/benchmarks"`, `kind: "page"`), emit each other page as `kind: "page"`, and emit `kind: "section"` entries (with `summary: ""`, `group: page.title`, `url: "<page_url>#<heading.id>"`) **only** for Markdown-rendered pages (`p.is_doc || p.slug == "guides" || p.slug == "packages"`). Escape `<` as `\u003c` in the finished JSON string before returning so `<script type="application/json">` cannot break out on `</script>`.
  * Add `pub fn build_site_snapshot_from_pages(pages: [DocPage]) -> SiteSnapshot` (running `render_markdown_with_headings` once per Markdown-backed page, leaving `prose_html: ""` and `headings: []` for `index` and `benchmarks`, building `search_index_json`, and pre-rendering `home_html` and `benchmarks_html` via `render_home_page` / `render_benchmarks_page`), `pub fn build_site_snapshot(content_root: str) -> SiteSnapshot`, and `pub fn find_rendered(snapshot: SiteSnapshot, slug: str) -> Option<RenderedPage>` (looking up a pre-rendered page without re-running Markdown rendering).
  * Update `export_static(out_dir: str, pages: [DocPage], static_root: str, base_path: str = "")` (preserving its public signature) to call `let snapshot = build_site_snapshot_from_pages(pages)` and pass `snapshot.home_html`, `snapshot.benchmarks_html`, `snapshot.search_index_json`, and pre-rendered `RenderedPage` values to all 7 render sites (eliminating double-rendering of `http-query`). Keep `export_static`'s static asset copy list unchanged.
  * Delete `is_htmx_request`, `extract_toc_headings`, and `render_fragment`.

#### 5. `site/layout.blood` (Modify)
* **Type / Scope:** Blood module (`namespace vein_docs`)
* **Proposed Changes:**
  * Remove `hx-boost="true"` from `<body>` in `render_shell`, remove `priv fn build_search_index_json`, and add `role="listbox"` to `<div id="vein-search-results" class="search-results" role="listbox">`.
  * Lock exact signatures (dropping now-unused `pages` parameters):
    * `pub fn render_shell(page_title: str, active_nav: str, body_html: html.Html, search_index_json: str) -> html.Html`
    * `pub fn render_docs_page(rendered: RenderedPage, pages: [DocPage], search_index_json: str) -> html.Html`
    * `pub fn render_directory_page(rendered: RenderedPage, search_index_json: str, active_nav: str) -> html.Html`
    * `pub fn render_not_found_page(search_index_json: str) -> html.Html`
  * In `render_docs_page` and `render_directory_page`, wrap `html.Html.raw_trusted(rendered.prose_html.clone())` directly inside `<article class="prose">$prose</article>` (replacing deleted `render_fragment`).
  * In `render_docs_page`, render TOC links from `rendered.headings` with `href="#${h.id}"` and label `h.text`, removing the dead `data-toc-heading` attribute.

#### 6. `site/home_view.blood` (Modify)
* **Type / Scope:** Blood module (`namespace vein_docs`)
* **Proposed Changes:** Change `pub fn render_home_page(pages: [DocPage]) -> html.Html` to `pub fn render_home_page(search_index_json: str) -> html.Html` and pass `search_index_json` to `render_shell`.

#### 7. `site/benchmarks_view.blood` (Modify)
* **Type / Scope:** Blood module (`namespace vein_docs`)
* **Proposed Changes:** Change `pub fn render_benchmarks_page(pages: [DocPage]) -> html.Html` to `pub fn render_benchmarks_page(search_index_json: str) -> html.Html` and pass `search_index_json` to `render_shell`.

#### 8. `site/app.blood` (Modify)
* **Type / Scope:** Blood HTTP dispatcher (`namespace vein_docs`)
* **Proposed Changes:**
  * Change `DocsDispatcher(content_root: str, static_root: str)` to `DocsDispatcher(snapshot: SiteSnapshot, static_root: str)`.
  * In `docs_routes()`, set `ROUTE_STATIC_FILE`, `ROUTE_STATIC_LOGO`, and `ROUTE_STATIC_ILLUST` to `lane: .Worker`, and move their 3 `serve_static_asset` arms from `dispatch_inline` into `dispatch_worker`.
  * Remove all `is_htmx_request(req)` branches (`ROUTE_HOME`, `ROUTE_BENCHMARKS`, `ROUTE_GUIDES`, `ROUTE_PACKAGES`, `ROUTE_DOCS_INDEX`, `ROUTE_DOC_PAGE`) and change `Vary: Accept, HX-Request` to `Vary: Accept`.
  * Serve `snapshot.home_html`, `snapshot.benchmarks_html`, `RenderedPage` views, raw `.md`, `/llms.txt`, and `/llms-full.txt` strictly from `snapshot` on `.Inline` (zero `std.sys.Fs` reads and zero `md`/`syntax`/`mermaid` work per `.Inline` request).

#### 9. `site/main.blood` (Modify)
* **Type / Scope:** Binary entrypoint (`namespace vein_docs`)
* **Proposed Changes:** In live server mode (after the `--export-static` early return), build `let snapshot = build_site_snapshot(content_root)` once before `ServiceRuntime.init` and pass `snapshot` into `DocsDispatcher(snapshot, static_root)`.

#### 10. `site/static/site.js` (Modify)
* **Type / Scope:** Client-side vanilla JS
* **Proposed Changes:**
  * Upgrade `initSearch()`:
    * Empty query (`!q`) renders `kind === "page"` items only (up to 12).
    * Non-empty query scores all items case-insensitively: exact `title` substring (`100`) > `group` substring (`60`) > `summary` substring (`40`) > `url` substring (`30`) > ordered subsequence match on `title`/`group` (ignoring spaces in query for multi-word queries like `"query cache"`, with bonuses for word-boundary starts and consecutive runs); ties break `kind === "page"` before `"section"`, then index order; cap rendered list at top 12.
    * Render each result `<a class="search-result-item" role="option" aria-selected="false">` with `page` or `§ section` in `.search-result-meta`. On click, call `dialog.close()` (fixes stuck modal on same-page `#<slug>` jumps).
    * Track `activeIdx` reset to `0` on `input`: on `keydown`, call `ev.preventDefault()` for `ArrowDown`/`ArrowUp`/`Enter`, wrap `activeIdx` modulo `renderedLinks.length`, update `.active`, `aria-selected="true"/"false"`, and `scrollIntoView({ block: "nearest" })`. On `Enter`, no-op when `renderedLinks.length === 0`; otherwise call `dialog.close()` and navigate to `renderedLinks[activeIdx].href`. Update empty-state copy to `"No matching pages or sections."`.
  * Delete `function initTocAnchors(root)`, its call `initTocAnchors(document)` in `boot()`, and the dead `document.body.addEventListener("htmx:afterSwap", ...)` block.

#### 11. `site/static/dither-anim.js` (Modify)
* **Type / Scope:** Client-side canvas animation JS
* **Proposed Changes:** Delete the dead `document.body.addEventListener("htmx:afterSwap", ...)` block in `boot()` (lines 809–813).

#### 12. `site/static/site.css` (Modify)
* **Type / Scope:** Stylesheet (`ink` dark / `paper` light tokens)
* **Proposed Changes:**
  * Add `scroll-margin-top: 76px;` to `.prose h2` and `#doc-top` (clears the 56px sticky `.site-header`).
  * Add `.mermaid-diagram` (`margin: 20px 0; border: 1px solid var(--hairline); background: var(--surface);`), `.mermaid-scroll` (`overflow-x: auto; padding: 16px;`), `.mermaid-diagram svg` (`display: block; max-width: none; height: auto; margin: 0 auto;`), `.mermaid-diagram svg text` (`font-family: "IBM Plex Sans", system-ui, sans-serif;`), and `.mermaid-diagram svg text[font-family="monospace"]` (`font-family: "JetBrains Mono", ui-monospace, monospace;`).
  * Add `.search-result-item.active` (`background: var(--surface-elevated); border-left: 2px solid var(--crimson);`) and `.search-result-item:focus-visible` (`outline: 2px solid var(--focus); outline-offset: -2px;`).
  * Under `@media (max-width: 680px)`: tighten `.mermaid-scroll` padding (`12px`), `.prose pre` font-size/padding, `.search-result-item` padding, and ensure `.docs-main { min-width: 0; }` so `document.documentElement.scrollWidth <= window.innerWidth` holds at 375px and 680px.

#### 13. `site/content/{architecture,http-lanes,http-query,realtime,packages}.md` (Modify)
* **Type / Scope:** Documentation Markdown content
* **Proposed Changes:**
  * `architecture.md`: Replace the `text` DAG box with a ```` ```mermaid ```` `flowchart TD` diagram (6 library packages + 2 binaries, no hardcoded hex `classDef`), and update the ADR table row to reference `ADR-022` superseding `ADR-020`.
  * `http-lanes.md`: Add two ```` ```mermaid ```` `flowchart LR` diagrams (request lane dispatch `.Inline` vs `.Worker`/`OffloadGate`, and the 5-stage graceful shutdown lifecycle).
  * `http-query.md`: Add a ```` ```mermaid ```` `sequenceDiagram` (`OPTIONS`/`QUERY`/`POST` fallback -> `QueryCache` -> `200`/`304`/`415`/`422`) and ```` ```sh ```` `curl` recipes targeting `http://127.0.0.1:8080/notes/search` (`examples/notes-api`: seed `POST /notes` with `title` and `body`, `OPTIONS /notes/search`, `QUERY /notes/search` with `{"q":"architecture"}`, `If-None-Match` `304`, and `POST /notes/search` emitting `Deprecation: @1767225600` + `Sunset: Wed, 01 Dec 2027 00:00:00 GMT`).
  * `realtime.md`: Add a ```` ```mermaid ```` `sequenceDiagram` (`GET`/`QUERY` SSE via `SseHub` and RFC 6455 WS `101` upgrade -> `WsHub` -> `1001 Going Away` drain) and ```` ```sh ```` `curl -N` recipes targeting `http://127.0.0.1:8080/events/feed` (`GET` and `QUERY` with `{"room":"general"}`) plus companion `POST http://127.0.0.1:8080/messages` (`{"room":"general","text":"hello"}`) for `examples/realtime-chat`.
  * `packages.md`: Update `vein-docs` row from `Vein + htmx` to static-first `vein-docs` (`md`, `html`, `syntax`, `mermaid`, `color`, `ADR-022`).

#### 14. `site/site_tests.blood` (Modify)
* **Type / Scope:** Blood test suite
* **Proposed Changes:**
  * Update test name (`site/site_tests.blood:3`) and fixture string (`site/site_tests.blood:12`) to drop `htmx`; construct `SiteSnapshot` via `build_site_snapshot(content_dir)` and pass into `DocsDispatcher(snapshot, static_dir)`.
  * Replace `Vary: Accept, HX-Request` and `HX-Request: true` assertions with `Vary: Accept` and assert `<body hx-boost` and `data-toc-heading` are absent.
  * Update `--base-path` test to assert `href="#query"`, `<h2 id="query">`, `"url":"/vein/docs/http-query#query"`, and both `"/vein"` and `"/vein/"` normalization.
  * Add unit tests covering:
    * Single-SVG Mermaid rendering via `render_markdown`: `<figure class="mermaid-diagram">`, `<svg`, CSS variables (`var(--ink,`, `var(--surface-elevated,`, `var(--surface,`), zero unrewritten sentinel hexes (`#9a9893`, `#0a0a0b`, `#3a3a3b`, `#0a0a0c`), and all 10 computed sentinel hexes distinct.
    * Invalid Mermaid syntax falling back to an HTML-escaped `.prose-code-wrap` block (`<span class="prose-code-lang">mermaid</span>`, `&lt;script&gt;` escaped) without failing render.
    * Real `site/content` smoke test rendering `architecture`, `http-lanes`, `http-query`, and `realtime`, asserting each emits `<figure class="mermaid-diagram"><div class="mermaid-scroll"><svg` and **zero** `prose-code-lang">mermaid<` fallbacks.
    * `extract_h2_headings`: skips `<pre><code>` blocks, skips empty/unclosed/`id`-less `<h2>` tags, strips inline `<code>`/`<em>` tags, decodes entities, and preserves `md.to_html`'s native deduplicated heading IDs (`#query`, `#query-1`).
    * `#vein-search-index`: contains `"kind":"page"` for `/` and `/benchmarks`, contains `"url":"/docs/http-query#declaring-query"` (with `"summary":""`), excludes `"/#` and `"/benchmarks#`, and escapes `## </script><script>alert(1)</script>` as `\u003c/script>` with zero raw `</script>`.
    * `SiteSnapshot` zero-disk-read invariant: build snapshot from temp dir, delete source `.md`, request `/docs/http-query` and `/docs/http-query.md`, and assert preloaded content is still served.
    * Raw `/docs/architecture.md` and `/llms-full.txt` preserve ```` ```mermaid ```` without `<svg>`.

#### 15. `scripts/check.sh` (Modify)
* **Type / Scope:** CI finish gate script
* **Proposed Changes:** Append `--export-static` smoke checks on `$TMPDIR_BUILD/site-dist` verifying `<figure class="mermaid-diagram">` and zero `prose-code-lang">mermaid<` fallbacks in `docs/{architecture,http-lanes,http-query,realtime}/index.html`, `<h2 id="` and `"kind":"section"` in `docs/http-query/index.html`, zero `hx-boost` in `index.html`, and raw ```` ```mermaid ```` in `docs/architecture.md`.

#### 16. `docs/DECISIONS.md`, `README.md`, `PLAN.md`, `ROADMAP.md` (Modify)
* **Type / Scope:** Architecture decision log & synced repo docs
* **Proposed Changes:**
  * `docs/DECISIONS.md`: Append `ADR-022` (*Static-First GitHub Pages Documentation Site (`site/`) With `pkg/mermaid` & Unified Client Search*, listing `md`, `html`, `syntax`, `mermaid`, `color` strictly inside `site/package.blood`, static `/docs/*.md`, `/llms.txt`, `/llms-full.txt`, and local `Vary: Accept`), add its Summary Index row, and mark `ADR-020` Status as `Superseded by ADR-022` without altering `ADR-020`'s heading or history.
  * `README.md`, `PLAN.md`, `ROADMAP.md`: Replace `Vein + htmx` / `fuzzy` / `playground` descriptions of `site/` with static-first `vein-docs` (`ADR-022`).

### Verification Plan

* **Fast inner loop:** `./scripts/check.sh fast site` (runs `fmt-check.sh` + `blood test site`).
* **Dead-code audit:** Run `blood lint --dead` and audit its `"only tests use it"` report to ensure zero unused `site/` helpers remain.
* **Full finish gate:** `./scripts/check.sh` (runs `fmt-check`, `blood --json check`, `blood lint`, `blood lint --dead`, `blood test`, builds `vein-cli`, `notes-api`, `realtime-chat`, `tasks-api`, and `vein-docs`, executes `--export-static` smoke assertions, `vein doctor --strict --json`, and verifies zero OpenAPI/registry/Caddyfile drift).
* **GitHub Pages subpath smoke check:** Run `blood build --dev site -o <tmp>/vein-docs && <tmp>/vein-docs --export-static <tmp>/dist --base-path /vein` and verify `<tmp>/dist/docs/{architecture,http-lanes,http-query,realtime}/index.html` contain `<figure class="mermaid-diagram">` and zero `prose-code-lang">mermaid<` fallbacks, `<tmp>/dist/docs/http-query/index.html` contains `<h2 id="` and `"url":"/vein/docs/http-query#`, `<tmp>/dist/index.html` contains zero `hx-boost`, and `<tmp>/dist/docs/architecture.md` contains raw ```` ```mermaid ```` with zero `<svg>`.
* **Live CUJ 4 & browser verification (before PR merge):**
  * Open exported pages in both `ink` and `paper` themes at desktop, `680px`, and `375px` viewports; verify `document.documentElement.scrollWidth <= window.innerWidth`, Mermaid theme switching, `⌘K` subsequence search + `ArrowDown`/`ArrowUp`/`Enter` deep-linking (including same-page modal close and heading clearance below the 56px sticky header).
  * Start `examples/notes-api` and `examples/realtime-chat` locally and execute the copied `curl` recipes from `http-query.md` and `realtime.md`, confirming expected status codes and headers.
* **Post-Verification / PR Tracking:** Update GitHub Issue `#1` body to match the static-first `ADR-022` acceptance criteria and open the PR with `Closes #1`.

--------------------------------------------------------------------------------

*Drafted with EGM*
