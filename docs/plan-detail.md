# DIM — Detailed Plan & Work Record

Derived from [`docs/plan.md`](plan.md). That file holds the vision; this
one breaks it into phases with concrete tasks, acceptance criteria and a
running log. **Update it as work lands** — tick boxes, fill in dates and
commit refs, and add a line to the [Work log](#work-log).

Status keys: `[x]` done · `[~]` in progress / partial · `[ ]` not started ·
`[-]` dropped (say why).

---

## Guiding constraints

These apply to every phase; a task isn't done if it breaks one.

| # | Constraint | Source |
|---|---|---|
| C1 | Modern vanilla HTML, CSS, ESM JS. No framework, no bundler unless forced. | plan.md |
| C2 | Data is Turtle/RDF; content is Markdown. | plan.md |
| C3 | One directory per facet under `src/<facet>`; shared code in `src/common`. | plan.md |
| C4 | One named graph (or graph family) per facet; maximal cross-linking between them. | plan.md |
| C5 | Every facet has its own mobile-first page; a tab row across the top links all facets. | plan.md |
| C6 | Maximally modular; large files refactored. Working rule: split any source file over ~200 lines. | plan.md |
| C7 | Node ≥ 20.11 + Vitest. Core tests run offline (`npm test`); store tests need live services (`npm run test:store`). | plan.md, package.json |
| C8 | Runs in Docker on localhost; services published on loopback only. | plan.md, docs/deployment.md |
| C9 | No silent defaults for config — a missing value is an error. | docs/deployment.md |
| C10 | Every triple lives in a registered graph with provenance and licence (`GraphRegistry`). | src/store/GraphRegistry.js |

### Namespace & graph conventions (to be fixed in Phase 1)

- Vocabulary: `dim:` = `http://purl.org/stuff/dim/`; facet-specific terms
  go in `vocabs/<facet>.ttl` with the same base, shapes in
  `vocabs/shapes/<facet>.ttl`.
- Graphs: keep the existing `graph:source/*`, `graph:system/*` kinds, and add a
  `facet` kind: `graph:facet/<facet>` (e.g. `graph:facet/farelo`). The
  shared cross-link graph is `graph:facet/links`.
- Resource IRIs are minted by `src/common/rdf/URIMinter.js`, one path
  segment per facet: `…/dim/bookmark/<slug>`, `…/dim/task/<slug>`,
  `…/dim/note/<slug>`, `…/dim/post/<slug>`, `…/dim/feed/<slug>`,
  `…/dim/item/<slug>`.

---

## Phase overview

| Phase | Name | Depends on | Status |
|---|---|---|---|
| 0 | Starter: core port + first dataset | — | `[~]` mostly done |
| 1 | Restructure into `common` + `gnamgnam` | 0 | `[x]` |
| 2 | Shared shell: facet registry, tabs, mobile-first UI kit | 1 | `[x]` |
| 3 | GnamGnam completion (live probe, enrichment, full index) | 1 (2 for UI) | `[~]` 3a code done; 3b local runs |
| 4 | Write path & cross-linking foundation | 2 | `[x]` |
| 5 | Trestle outliner | 4 | `[x]` (local check pending) |
| 6 | Farelo (Kanban + Getting Things Diced) | 4 | `[x]` (local check pending) |
| 7 | Wiki (from foowiki) | 4 | `[x]` (local check pending) |
| 8 | Newsmonitor (RSS) | 4 | `[x]` (local check pending) |
| 9 | Blog engine | 7 | `[x]` (local check pending) |
| 10 | Squirt — mobile view of everything | 5–9 (incrementally) | `[x]` (phone check needs https) |
| 11 | "What next?" advisor | 6, 3, 4 | `[x]` (local check pending) |
| 12 | Operations: backup, auth, deploy hardening | runs alongside | `[x]` |
| 13 | Cross-facet contact | 3–11 | `[x]` (people later) |
| 14 | Calendar | 4 | `[x]` |
| 15 | Projects as first-class things | 13.5 | `[~]` waiting-for to do |
| 16 | Signals: clones, GitHub, Claude sessions | 15 | `[~]` clones done |
| 17 | "Where was I?" per project | 16 | `[ ]` |
| 18 | Next best action, on a Today page | 11, 16, 17 | `[ ]` |

Phases 5–8 are independent of each other once Phase 4 is done and can be
taken in any order; the order above puts the todo graph (Farelo) and the
outliner (Trestle, closest to the Workflowy source) first because they
carry the "ultimate aim".

---

## Phase 0 — Starter (core port + first dataset)

**Goal:** a working SPARQL + embedding core over the Workflowy bookmarks,
in Docker on localhost.

### Tasks

- [x] Identify core features of `~/github/plugin-universe` and port them:
      Fuseki TDB2 store, named graph per source, SHACL validation,
      persisted FAISS index, Ollama embeddings, hybrid lexical+vector
      search, read-only API + UI.
- [x] Docker Compose: `fuseki` (:3031), `ollama` (:11434), `app` (:4110),
      loopback only.
- [x] Parse `data/workflowy.md` → 5,121 `dim:Bookmark`s in
      `graph:source/workflowy` (5,136 unique URLs, 15 non-http rejected), CC0.
- [x] First-pass SKOS typing from URL heuristics: `dim:bookmark-types`,
      14 concepts (webpage 2989, github-repo 991, wikipedia-article 398,
      docs 235, arxiv-paper 170, …).
- [x] Second-pass enricher implemented (`src/enrich/*`, `bin/enrich.js`,
      docs/enricher.md): fetch → extract → summarise → write, pluggable
      stages, cache, `--reembed`.
- [x] `bin/pipeline.sh` one-shot run.
- [x] Docs: `README.md`, `docs/tools.md`, `docs/deployment.md`, `docs/enricher.md`.
- [~] Live GET probing (`bin/retrieve.js --live`) — implemented, **not run
      over the full set**; titles/descriptions still null.
- [~] Full vector index — converging via `ingest --only-new`.

### Acceptance

- `/health` reports 5121 bookmarks. ✔
- `npm test` green. (re-verify at start of Phase 1)
- Remaining `[~]` items move to Phase 3.

---

## Phase 1 — Restructure into `src/common` + `src/gnamgnam`

**Goal:** the current codebase becomes the first facet (GnamGnam) sitting on
a shared core, with no behaviour change.

### 1.1 Decide the split

| Goes to `src/common/` | Goes to `src/gnamgnam/` |
|---|---|
| `Config.js` | `harvest/BookmarkHarvester.js`, `BookmarkNormaliser.js`, `BookmarkSerialiser.js`, `WorkflowyParser.js`, `IngestPipeline.js` (bookmark-specific parts) |
| `store/*` (SPARQLClient, SPARQLHelper, QueryService, GraphRegistry, ShapeValidator) | `enrich/*` (Enricher and plugins are bookmark-driven; move generic fetch/extract helpers to common if another facet needs them — Newsmonitor will) |
| `rdf/*` (NamespaceManager, URIMinter) | bookmark API routes + search page from `api/server.js` |
| `embeddings/EmbeddingService.js`, `vectors/*` | `sparql/queries/bookmark/*` → `src/gnamgnam/queries/` or keep `sparql/` with per-facet subdirs |
| `search/LexicalIndex.js`, `SearchService.js` (made document-type agnostic) | |
| `harvest/Harvester.js`, `HttpSource.js`, `TurtleReader.js` (generic) | |
| generic parts of `api/server.js` (negotiation, send helpers, `/health`, `/ns`) | |

### 1.2 Tasks

- [x] Run `npm test` and record the baseline — 6 files, 43 tests, all pass.
- [x] Create `src/common/` and `src/gnamgnam/`; `git mv` files per 1.1 so
      history follows. `TurtleReader` went to `common/rdf/` (ShapeValidator
      needs it); `src/api/server.js` became `src/server.js`.
- [x] Update all imports in `src/`, `bin/`, `tests/`, `config/`.
      `Config` and `QueryService` project-root paths adjusted for the new depth.
- [x] Make `SearchService` generic: it now requires an `adapter`
      (`{ id, queries: { textView, filter, facets, count }, subject,
      facetNames, toDocument(row, provenance), filterConditions(facets) }`).
      GnamGnam supplies `src/gnamgnam/BookmarkSearch.js`. `LexicalIndex`
      was already field-generic and is unchanged. Bookmark text composition
      (`textView`, `composeText`) moved from `EmbeddingService` to
      `src/gnamgnam/BookmarkText.js`; `EmbeddingService.embedBookmark/embedBatch`
      (unused) replaced by `embedText(text)`.
- [x] Split `src/api/server.js` (243 lines) into
      `src/common/http/{Router,negotiate,respond}.js`, `src/server.js`
      (common routes `/health`, `/ns`) and
      `src/gnamgnam/api/{routes,searchPage,bookmarkData}.js`. URLs unchanged.
      `Router` pulled forward from Phase 2.
- [x] Refactor other files over ~200 lines (C6):
  - `enrich/Summarisers.js` (248) → `enrich/summarise/{Summariser,text,ExtractiveSummarisers,OllamaSummariser}.js`
  - `enrich/Fetchers.js` (216) → `enrich/fetch/{Fetcher,HttpFetcher,ApiFetchers}.js`
  - The old files remain as re-export barrels so importers are unchanged.
  - `vectors/VectorIndex.js` (233) **left whole**: one cohesive class
    (add/search/compact/save/load over one FAISS index plus its IRI map);
    splitting would scatter shared private state for no gain.
  - Also extracted `common/store/GraphWriter.js` (batched grouped writes,
    Turtle-file loading) from `IngestPipeline`, so every facet writes the
    same way.
- [x] Move `tests/` to mirror the new layout (`tests/common/…`,
      `tests/gnamgnam/…`); `tests/store/` stays the live-store suite.
      New tests: SearchService + adapter, Router, GraphWriter, facet graph
      kind, common routes (`/health`, `/ns/*.ttl`, 405 on writes).
- [x] `bin/*` scripts: names/flags unchanged; imports updated.
      `bin/retrieve.js` smoke-tested offline: 5,136 URLs classified.
- [x] Add `facet` kind to `GRAPH_KINDS` (`graph:facet/<id>`, user precedence).
- [x] Update `README.md` layout and `docs/enricher.md` paths
      (`docs/tools.md` had no source paths to change).

### Acceptance

- [x] `npm test` passes: 10 files, 62 tests (baseline 43 + 19 new).
- [x] `node bin/serve.js` serves the same results as before — confirmed
      by hand against the live store on 2026-09-26 (branch checked out
      locally, server restarted). Also covered by stub-backed server and
      SearchService tests.
- [x] No file in `src/` over ~200 lines, except `VectorIndex.js` (reason above).

### Behaviour notes

- A non-GET request to an **unknown** path now returns 404 (was 405);
  to a known path it is still 405.
- The `domain` facet filter now uses `literal()` escaping instead of
  stripping quotes — same results for real domains, and safer.

---

## Phase 2 — Shared shell: facet registry, tabs, UI kit

**Goal:** one server hosts every facet; each facet has a mobile-first page
with the tab row on top.

### 2.1 Facet contract (as built)

A facet is a plain object (`src/common/facets/FacetRegistry.js`):

```js
{
  id: 'gnamgnam',             // path segment: /gnamgnam/…
  label: 'GnamGnam',          // tab text
  description: '…',           // one line
  routes (router, { tabs, facet }) { … },  // registers /<id>/… routes
  health () { … }             // optional: status for /health
}
```

`src/facets.js` builds the list explicitly, in tab order (no autoload):
GnamGnam (real, `src/gnamgnam/index.js`) then stubs for Trestle, Farelo,
Wiki, News, Blog, Squirt (`src/common/facets/stubFacet.js` — a page saying
what the facet will be and which phase builds it). A facet's graphs,
vocab, shapes and search adapter will join the contract when a second
real facet needs them (Phase 4+), rather than being guessed now.

### 2.2 Tasks

- [x] `src/common/http/Router.js` — tiny path router on `node:http`
      (method + pattern → handler), with content negotiation reused.
      (Done in Phase 1.)
- [x] `src/common/facets/FacetRegistry.js` — validates facets (id, label,
      routes, no duplicates), mounts their routes, exposes the tab list,
      collects per-facet health.
- [x] `src/common/ui/`:
  - [x] `layout.js` — HTML shell: viewport + `color-scheme` meta, shared
        stylesheet, tab row (`<nav aria-label="Facets">` with
        `aria-current="page"` on the active facet), `<main>`.
  - [x] `public/css/base.css` — colour tokens with a dark set via
        `prefers-color-scheme`, mobile-first layout (16px gutter, 44px
        touch targets), sticky tab row that scrolls sideways on narrow
        screens, search form and result cards.
  - [x] `public/js/tabs.js` — progressive enhancement only: scrolls the
        current tab into view. Pages work without JS.
  - [x] Static serving for `/static/*` (`src/common/http/staticFiles.js`):
        known types only, path-traversal safe, 1h cache.
- [x] `/` redirects (302, query kept) to `app.defaultFacet`
      (new `config/config.json` key, required — no silent default).
      Each facet at `/<id>/`.
- [x] GnamGnam moved under `/gnamgnam/` on the shell; search page
      restyled as cards, keeps the selected type. Old URLs (`/search`,
      `/facets`, `/bookmarks`, `/bookmark/<slug>`) 301 to the new ones.
- [x] `bin/serve.js` boots via `createFacets()` + `createServer({ facets })`.
- [x] `/health` now reports `facets: { <id>: status }`; GnamGnam's entry
      holds the bookmark and vector counts (they were top-level before).
- [x] Tests: router, registry validation/tabs/health, layout (active tab,
      escaping, viewport), static root containment, redirects, stub
      pages, stylesheet serving. 12 files, 76 tests.
- [x] README, `docs/tools.md`, `docs/deployment.md` updated.

### Acceptance

- [x] At 375px (Playwright, stub data): GnamGnam search usable, tab row
      visible and scrollable, no horizontal page scroll; stub tabs for
      all planned facets. Checked light and dark, and at 1024px.
- [x] axe-core 4: no violations on the search page or a stub page, light
      and dark.
- [x] Re-checked against the live store locally on 2026-09-26: search,
      `/health`, old bookmark links redirecting — all working.

---

## Phase 3 — GnamGnam completion

**Goal:** finish the Phase 0 leftovers so bookmarks are genuinely
useful: real titles, summaries, complete vectors.

Split in two: **3a** is code, built and tested in the cloud sandbox
(which cannot reach the web — its proxy refuses GitHub, arXiv, Wikipedia,
archive.org and ordinary sites); **3b** is the long network/Ollama runs,
done locally.

### 3a Tasks (code)

- [x] Richer cataloguing: auxiliary info per type, one table in
      `src/gnamgnam/Catalogue.js` driving serialisation, enrichment patch,
      text view, lexical search and the detail page.
  - URL-derived at ingest: `dim:githubOwner`, `dim:githubRepo`,
    `dim:arxivId`, `dim:wikipediaLanguage`, `dim:wikipediaTitle`.
    On the real corpus: 991 GitHub repos, 169/170 arXiv, 397/398 Wikipedia.
  - API-derived at enrichment (enricher-owned, replaced on each patch):
    `dim:githubLanguage`, `dim:githubStars`, `dim:githubTopic`,
    `dim:arxivAuthor`, `dim:arxivCategory`.
  - Terms went into `vocabs/dim.ttl` rather than a separate
    `vocabs/gnamgnam.ttl` (the vocabulary is still small and shared);
    SHACL constraints in `vocabs/shapes.ttl`.
  - Authors score like a vendor name in lexical search; topics,
    categories and language as body text; all added to the embedding
    text only when present (unchanged text for everything else).
  - `GITHUB_TOKEN` (optional) lifts the GitHub API limit from 60 to 5000
    requests/hour — needed for the ~1k repos.
- [x] Topic concepts (`dim:bookmark-topics` SKOS scheme + facet) — built
      2026-09-26 (after Phase 12): `bin/topics.js` clusters enrichment
      keywords, GitHub topics, arXiv categories and tags (the outline
      contexts stay out: the Workflowy file nests links under links, not
      under topic headings). Terms on ≥ 8 bookmarks and ≤ 25% of them,
      spellings merged, plurals merged only when the singular is used too,
      domains excluded, nesting by 80% containment, most specific topics per
      bookmark; `--dry-run` to review; GnamGnam **Topic** filter and topic
      links on bookmark pages. Checked in the sandbox with synthetic
      keywords (30 topics, 22% of bookmarks). **Run it locally on the real
      keywords.**
- [x] Dead-link handling:
  - Link status derived, not stored (`src/gnamgnam/LinkStatus.js`):
    last status seen (enrichment fetch, else first-pass probe) →
    `ok` / `dead` (404, 410) / `blocked` (401, 403, 429, 451) / `error` /
    `unchecked`. A search facet and filter (`?linkStatus=`), computed in
    memory via new optional adapter hooks `documentFilter` /
    `documentFacets` on `SearchService`.
  - `bin/deadlinks.js`: report by status; `--wayback` looks up the
    Wayback Machine availability API (1 req/s, answers cached in
    `data/cache/wayback.json`) and writes `schema:archivedAt`.
- [x] Bookmark detail page (`/gnamgnam/bookmark/<slug>`, HTML by default,
      JSON/Turtle by suffix or Accept): title, URL, link-status badge with
      HTTP code and archived copy, domain/type links into search, summary,
      key terms, catalogue table, outline context and source line.
      Search cards link to it and flag dead/blocked/error links.
      Inbound cross-links wait for Phase 4.
- [x] **Bug fix — re-ingest lost all enrichment.** `ingest` drops and
      reloads the source graph; `enrich` then found its cache "fresh" /
      "unchanged" and wrote nothing, so `bin/pipeline.sh` silently
      removed every summary for up to 30 days. The enricher now restores
      a cache hit when the store row has no enrichment (status
      `restored`). Reproduced and verified against a real Fuseki: 6
      fetch statuses → 0 after re-ingest → 6 after enrich.
- [x] Every named SPARQL query is now parsed in a test (`sparqljs` as a
      dev dependency).
- [x] Shared CSS: long unbroken titles wrap instead of widening the page.

### 3b Tasks (local runs)

- [~] Set `GITHUB_TOKEN`, then run `bin/retrieve.js --live` over the full
      set — **ran locally, 118 min.** Record the status distribution
      (2xx/3xx/4xx/5xx/timeouts) in the log.
- [x] **Bug fix — ingest halted by a non-standard status.** LinkedIn
      answers crawlers with HTTP 999; the SHACL shapes allowed only
      100–599, so the whole ingest refused. Now any three-digit code is
      recorded (`dim:httpStatus` / `dim:fetchStatus` 100–999), codes ≥ 600
      count as `blocked`, 999 joins the refusal set (one shared set; the
      harvester's duplicate is gone), and the normaliser drops anything
      that is not a three-digit code instead of failing the run.
      Reproduced and verified on the sandbox Fuseki: same error before,
      5,310 bookmarks ingested after.
- [ ] Re-ingest with live data; titles/descriptions and URL catalogue
      details populated. Then `bin/enrich.js` (restores any earlier
      enrichment from cache) and `bin/deadlinks.js --wayback` (restores
      archived copies from cache).
- [ ] Enricher: `--limit 50` sample → manual review (manual gate from
      docs/enricher.md) → full run with `--reembed`. **Local Ollama
      (`qwen2.5:3b`) is too slow on this CPU — every call timed out at
      120s.** Added `--summariser remote` (any OpenAI-compatible API, e.g.
      OpenCode Zen) plus a circuit breaker for both LLM summarisers; the
      sample/full run will use the remote one.
- [ ] Vector index complete (`index.size` == bookmark count, minus logged
      embed timeouts).
- [ ] Re-evaluate `minSimilarity` (currently 0.58) once summaries exist;
      record the nonsense-query score used to justify the new value.
- [ ] `bin/deadlinks.js` report: record dead/blocked/error counts; run
      `--wayback` over the dead ones.
- [ ] Topic concepts: run `node bin/topics.js --dry-run`, then write (see 3a).

### Acceptance

- [ ] ≥ 90% of reachable bookmarks have `dim:summary`. (3b)
- [ ] 10 hand-picked queries: relevant result in top 5 for ≥ 8 (record them). (3b)
- [x] `bin/validate.js` clean on all graphs — verified on a real Fuseki
      5.6 in the sandbox after ingest, enrichment and a Wayback patch;
      re-check after 3b.
- [x] Code: 15 test files, 114 tests; detail page, dead-link search and
      a GitHub detail page at 375px (light/dark) with no horizontal scroll
      and no axe violations.

### Notes

- `bin/pipeline.sh` does not run `deadlinks --wayback`; after a
  pipeline re-ingest, run it once to restore archived copies.
- Real Fuseki in the sandbox: Apache Jena Fuseki 5.6 with the project's
  own assembler (`config/fuseki/assembler-tdb2.ttl`), started from the
  scratchpad — useful for future store-level checks.

---

## Phase 4 — Write path & cross-linking foundation

**Goal:** facets can create/edit data safely, and anything can link to
anything.

Decisions (2026-09-26): links live in one shared graph (Q1); writes are
protected by one token from `.env` plus a browser session with CSRF (Q5).
Proved on GnamGnam: the owner's tags and notes on bookmarks, and links
from the bookmark detail page.

### 4.1 Write path

- [x] `src/common/store/Repository.js` — validated writes into a facet's
      own graph (`graph:facet/<id>`, registered on first write, licence
      `personal-data`). `replace` (owned properties of one resource),
      `add`, `remove`. The resource's current triples are read, the change
      applied in memory and SHACL-validated **before** anything is written;
      a rejection is a 422 with readable reasons. User data never goes in
      a source graph (an ingest reloads those) — verified: notes, tags and
      links survive a full re-ingest.
- [x] HTTP writes: `POST` routes (not PUT/PATCH/DELETE — HTML forms only
      speak GET/POST, and one verb keeps both clients on the same path).
      `src/common/http/write.js`: forms get a 303 back to a local page
      (`_return`, open-redirect safe); JSON clients get JSON. Bodies are
      forms or JSON, size-capped (`body.js`).
- [x] Auth (`src/common/http/auth.js`): `DIM_WRITE_TOKEN` (16+ chars) in
      `.env`. Scripts send it as `Bearer` or the Basic password; browsers
      log in at `/login` → HttpOnly, SameSite=Strict session cookie (30
      days, in memory — a restart logs you out) and a per-session CSRF
      token checked on every form write. No token → read-only, and writes
      say why. Constant-time comparison; a failed login waits 750 ms.
- [x] Change log (`src/common/store/ChangeLog.js`): each write is a
      `prov:Activity` in `graph:system/changes` — who, when, action,
      resource, graph, properties, a one-line summary.

### 4.2 Cross-linking

- [x] Link vocabulary in `vocabs/dim.ttl`: `dim:relatedTo` (symmetric),
      `dim:resource`, `dim:mentions`, `dim:partOf`; plus `dim:note` and the
      change-log terms. SHACL: `TaggedShape`, `NotedShape`, `LinkShape`
      (target by property, since facet graphs carry no `rdf:type`).
- [x] Links stored in **`graph:facet/links`** (Q1) — `src/common/links/LinkStore.js`;
      one query reads both directions; `related` shows once on both ends.
- [x] Markdown references (`src/common/links/mentions.js`): `[[type/slug]]`,
      `[[Title]]` (resolved by the facets), `/r/…` paths and DIM page URLs
      become `dim:mentions` on save; references inside code are ignored.
      Pasted URLs of bookmarked pages resolve to the bookmark.
- [x] Resolver: `/r/<type>/<slug>` and `/r?iri=` → the owning facet's page
      (facets declare `types`). Content negotiation per resource stays
      with the facet (bookmarks: HTML / `.json` / `.ttl`).
- [x] Links panel (`src/common/ui/linksPanel.js`), grouped by kind and
      direction (Related, Resources / Used by, Part of / Contains,
      Mentions / Mentioned by), remove buttons, add form. On the bookmark
      detail page now; reusable by every facet.
- [x] Cross-facet search: `/find` (page) and `/find.json`, via the new
      facet hooks `find`, `lookup`, `lookupUrl`, `lookupTitle`.
      (`/search` was taken by a permanent redirect from Phase 2.)
- [x] Link picker (`/static/js/linkpicker.js`): type-ahead over `/find.json`,
      keyboard-operable combobox; without JS the field takes a URL, IRI or
      `[[type/slug]]`.
- [x] Safe Markdown (`src/common/ui/markdown.js`): raw HTML shown as text,
      only http(s)/mailto/local link targets, `[[…]]` linked.
- [x] Also: search falls back to lexical-only when Ollama is unreachable,
      instead of failing.

### Acceptance

- [x] Edit through the UI (Playwright, 375 px): log in (wrong token shows
      an error), save tags + a note, add a link with the picker, remove
      one, log out. Raw HTML in a note is escaped. axe clean on the
      detail, find and login flows; no horizontal scroll.
- [x] SHACL rejects invalid writes with a readable error (upper-case tag
      → 422 "Tags are short and lower-case."), nothing written.
- [x] A link added on one resource shows on the other as "Mentioned by" /
      "Used by" (verified on the live store).
- [x] Store tests cover Repository and LinkStore round-trips
      (`tests/store/writes.test.js`, 5 tests, sandbox Fuseki 5.6).
- [x] `bin/validate.js`: every graph conforms, including
      `graph:facet/gnamgnam`, `graph:facet/links`, `graph:system/changes`.
- [x] 174 core tests.
- [x] Re-checked on the local machine with `DIM_WRITE_TOKEN` set (2026-09-26).

### Notes

- Sessions are in memory: restarting the server logs you out.
- Deleting a *resource* waits for a facet that owns resources (Trestle,
  Farelo); bookmarks come from the outline, so they are not deleted in DIM.
- History view of the change log is not built yet (task pages in Phase 6
  are the first consumer).

---

## Phase 5 — Trestle outliner

**Source:** [danja/trestle](https://github.com/danja/trestle) (reviewed read-only).
**Graph:** `graph:facet/trestle`. Command reference: `docs/commands-trestle.md`.

### Review of danja/trestle

What carried over: the model (title, Markdown description, parent,
sibling order, created), Workflowy keys (Enter / Tab / Shift-Tab /
arrows), zooming into a node with breadcrumbs, a card (detail) view, and
the goal of a Workflowy-like outliner over RDF. What did not: the Vite
bundle, the browser-side RDF model (rdf-ext in the page), the EventBus
MVC and its 600–950-line files, the `ts:`/`prj:` vocabularies and the
node-type selector (Project/Task/Node — tasks belong to Farelo), drag and
drop (keyboard, buttons and the touch toolbar cover moving). Rebuilt on
DIM's shared parts instead: server-rendered pages, the Phase 4 write path,
links and shapes.

### Tasks

- [x] Review trestle (above).
- [x] Model: `dim:Outline`, `dim:OutlineNode`; `dim:partOf` parent (a node,
      or the outline at top level); `dim:inOutline`; title `dcterms:title`
      (inline Markdown); note `dim:note` (the plan said `dim:content` — the
      shared note term already exists); `dim:collapsed`;
      `dcterms:created` / `modified`; `dim:sourceLine` from imports. SHACL
      `OutlineShape`, `OutlineNodeShape`.
- [x] **Ordering (Q2): `dim:position`, a fractional `xsd:decimal`** — an
      insert or move takes the midpoint of its neighbours and rewrites one
      node; siblings are respread (1, 2, 3 …) only when a gap drops below
      1e-6. An `rdf:List` would rewrite list cells on every move and is
      awkward to query.
- [x] Workflowy parser fix: a shared `src/common/outline/OutlineParser.js`
      joins wrapped link titles (`[` / title / `](url)`), nests by
      indentation, repairs a title missing its `[`. The bookmark harvester
      now uses it: same 5,325 URLs, 76 more with link text, and contexts
      are real ancestors ("Software Projects / Seki") instead of fragments.
- [x] Import `data/workflowy.md` (`bin/trestle-import.js`): 8,118 items,
      128 top level, SHACL-validated as a whole, 12 s; 5,819 `dim:resource`
      links to existing bookmarks (joined by minting the bookmark IRI from
      the URL — more exact than `dim:sourceLine`). Parents start collapsed.
      Refuses to overwrite without `--replace`.
- [x] Outliner UI (`src/trestle/`, `/static/js/outliner.js`): server-rendered
      tree; zoom + breadcrumbs; ▸/▾ collapse; ⌗ to the linked bookmark.
      Logged in: click a title to edit; Enter new item, Tab / Shift-Tab,
      ↑/↓, Alt+↑/↓, Backspace on empty deletes, Esc; a touch toolbar with
      the same actions; every action also has a no-JS form on the item
      page. Links panel on item pages; notes' `[[references]]` become
      mentions.
- [x] Saving: each edit goes through the Phase 4 write path immediately
      (on Enter/blur/move, not a debounced PATCH); after a structural
      change the visible tree is re-fetched, so the page never drifts.
- [x] Export: Markdown (outline and subtree) and Turtle (outline).
- [x] Cross-facet: `/find` searches outline items; a bookmark's page shows
      the outline items using it (**Used by**).
- [x] Tests: outline parser, tree moves, import plan, decimal literals and
      node shapes (offline); OutlineStore create/edit/move/delete/reload and
      renumbering against the store.

### Acceptance

- [x] Workflowy outline browsable with bookmarks one click away (⌗ on each
      item; the item's title keeps its own link).
- [x] Edit → reload → edits persist (Playwright: Enter, Tab, Shift-Tab,
      Alt+↑, Backspace, note, collapse; reload shows the same tree).
- [x] Export round-trips: the Markdown export of the imported outline parses
      back to the same 8,118 items, 0 differences; the Turtle export parses
      to the same 57,834 triples.
- [x] axe clean, no horizontal scroll at 375 px (outline, item, editing).
- [x] `bin/validate.js` clean including `graph:facet/trestle`.
- [x] 190 core tests, 7 store tests.
- [ ] Local check: import on your machine, then edit in the browser.

### Notes

- Outlines are cached in memory by the server: restart it after
  `bin/trestle-import.js`.
- Re-importing with `--replace` drops web edits to that outline.
- The old outline context for bookmarks changed with the parser fix; it
  refreshes on the next `bin/ingest.js`.

---

## Phase 6 — Farelo (Kanban + Getting Things Diced)

**Graph:** `graph:facet/farelo`. This is the todo graph at the heart of
the ultimate aim.

### Tasks

- [x] Read the "Getting Things Diced" post — local copy at
      [`docs/Getting Things Diced – hyperdata.it.html`](Getting%20Things%20Diced%20–%20hyperdata.it.html)
      (Danny Ayers, hyperdata.it, 2015-05-11). Method summarised in 6.1.

### 6.1 Getting Things Diced — the method

A chance-based way to pick the next task that still respects priorities.

1. List about 11 tasks.
2. Give each a relative priority, 1 (high) … 11 (low). Fewer than 11 tasks →
   leave out the higher numbers; more than 11 → the lowest-priority tasks
   stay unnumbered (not in the draw).
3. Map priority → target (the sum of two dice), so the most likely sums go
   to the highest priorities:

   | Priority | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 |
   |---|---|---|---|---|---|---|---|---|---|---|---|
   | Target (2d6 sum) | 7 | 6 | 8 | 5 | 9 | 4 | 10 | 3 | 11 | 2 | 12 |
   | P(target) | 16.67% | 13.89% | 13.89% | 11.11% | 11.11% | 8.33% | 8.33% | 5.56% | 5.56% | 2.78% | 2.78% |

4. Roll two dice; do the task whose target equals the sum.
5. Afterwards, whichever suits: replace that task/target with another, ignore
   that target on the next roll (re-roll if hit), or write a whole new list.

If a sum hits an empty target (fewer than 11 tasks), roll again. The
target order works out to 7, then alternating either side of 7
(6, 8, 5, 9, …), which gives each successive priority the same or a lower
probability.

- [x] Model (`vocabs/dim.ttl`, `src/farelo/rdf.js`): `dim:Task`, `dim:Project`
      (a task others are `dim:partOf`); `dcterms:title`, `dim:note`,
      `dim:status` → SKOS concepts in `dim:task-states` (backlog, todo,
      doing, blocked, done; written to `graph:alignment/task-states`),
      `dim:priority` 1–5, `dim:due`, `dim:estimate` (minutes),
      `dim:dependsOn`, `dim:position` (column order), `dim:doneAt`.
      **Contexts are tags** (`dim:tag`, e.g. `@home`) rather than a
      separate SKOS scheme — the same mechanism as bookmark tags.
      `TaskShape` in SHACL. Every write rewrites the task's whole
      description, so a task is always valid as a unit.
- [x] Board (`/farelo/`): five columns; on a phone one column at a time
      (scroll-snap + column chips); drag by the ⠿ grip (pointer events, so
      touch works without hijacking scroll), Alt+←/→/↑/↓ on a focused card,
      and a no-JS **Move** menu. **Projects are a filter, not swimlanes** —
      swimlanes don't fit a phone. Moves into Doing/Done are refused while
      a dependency is unfinished (409, message shown on the board).
- [x] Dice (`src/farelo/dice.js`, pure; RNG injected):
  - [x] `diceList` numbers up to 11 eligible tasks — To do or Doing, not a
        project, no unfinished dependency — sorted by priority, due date,
        age (`rankForDice` in `tasks.js`).
  - [x] `roll`, `pick` (re-rolls empty or skipped numbers), `probability`,
        and a seeded generator for tests.
  - [x] After-pick policies *replace*, *skip*, *new* (`nextState`). The
        round's state travels in the form, so the server stays stateless.
  - [x] Page: numbered list with targets and chances, Roll (tumbling dice,
        off under reduced motion), result with **Start it**, policy choice,
        **Print the list** (print stylesheet).
  - [x] Each roll recorded as a `dim:Roll` / `prov:Activity` in
        `graph:system/rolls` (dice, sum, picked task, rank, policy, list
        size). Rolling needs a login, since it writes.
- [x] Task page: state buttons, meta, waits-on list, project's tasks, note,
      links panel (resources one click away), edit form, delete, history
      from the change log.
- [x] Import (`bin/farelo-import.js`): items under TODO headings in the
      outline → 144 tasks (40 projects) from the Workflowy outline, each
      linked to its outline item; link-only items skipped; re-runs add only
      new ones and relink by title (safe after `trestle-import --replace`).
      Tasks start in Backlog (old to-dos are candidates; the dice draw from
      To do and Doing).
- [x] Also: the outline parser now treats a `# heading` between bullets as
      a top-level item (the Workflowy file has two); ordering helpers moved
      to `src/common/store/positions.js`, shared by Trestle and Farelo.
- [x] Tests: target table and chances; **36,000 seeded rolls within 1% of
      the 2d6 odds**; re-roll on empty/skipped; each policy; eligibility
      (blocked, waiting, backlog, done, project never offered); transition
      refusal; ordering; TODO-section planning; the dice route with a
      seeded RNG; TaskStore round-trip against the store.

### Acceptance

- [x] Board usable on phone and desktop; moving a card persists (Playwright:
      drag to Doing, Alt+→, refusal message, reload keeps the order; axe
      clean, no horizontal page scroll at 375 px and 1280 px).
- [x] Dice pick never returns a blocked or dependency-pending task (unit
      tests + route test over 20 live rolls).
- [x] Pick frequencies match the 2d6 distribution (36k rolls, all within 1%).
- [x] `bin/validate.js` clean including `graph:facet/farelo`,
      `graph:system/rolls`, `graph:alignment/task-states`.
- [x] 208 core tests, 9 store tests.
- [ ] Local check: `bin/farelo-import.js`, then the board and a few rolls.

### Notes

- `trestle-import --replace` drops links to the old outline items; run
  `farelo-import` again to relink tasks.
- Tasks are cached in memory by the server: restart after an import.

---

## Phase 7 — Wiki (from foowiki)

**Source:** `~/github/foowiki` (danja/foowiki). **Graph:** `graph:facet/wiki`.

### Tasks

- [x] Review foowiki: a client-side wiki over a SPARQL store. Page IRI per
      title; `dc:title`, `sioc:content` (Markdown), `dc:date`,
      `foaf:maker`, tags; links between pages are relative
      `[text](Page Title)`; no history, no server. Ported: the vocabulary
      (`sioc:content`), Markdown bodies, title-based linking. Not ported:
      the client-side store access (DIM writes through the server).
- [x] Model: `dim:WikiPage` (slug IRI `dim:page/<slug>`; `dcterms:title`,
      `sioc:content`, `dim:tag`, created/modified, `dim:revisionNumber`,
      `dim:currentRevision`). Every save also writes a full-text
      `dim:PageRevision` (`prov:Entity`; `dim:revisionOf`, number,
      `prov:wasRevisionOf` the previous one, author). SHACL shapes for both.
      Tags are plain `dim:tag` literals, as in GnamGnam and Farelo, not SKOS
      — one tag vocabulary across facets is a later clean-up.
- [x] Rendering: the shared safe Markdown renderer, now with a `titleHref`
      option — `[[Title]]` goes to that wiki page, or (dashed red) to a
      "no page yet — create it" page; `[[type/slug]]` goes to anything.
      Fixed on the way: `[[…]]` inside inline code was being linked.
- [x] Edit UI: title, text, tags; **Preview** rendered by the server (no JS
      needed); conflict detection by revision number — a stale save is a
      409 page that keeps your text, rebases the form on the latest
      revision and shows what the other save changed.
- [x] Mentions: every save syncs `dim:mentions` (wiki titles first, then
      any facet's titles); creating a page links the earlier `[[Title]]`s
      that were waiting for it. Backlinks show as **Mentioned by** in the
      links panel.
- [x] History (every revision, author, time), any revision's text, and a
      line diff between revisions (LCS, `src/common/text/diff.js`; long
      unchanged runs folded).
- [x] Facet hooks: `/find` (title, text, tags), `lookup`, `lookupTitle`,
      `/r/page/<slug>`; exports `.md`, `.ttl` (page + revisions), `.json`.
- [x] Import (`bin/wiki-import.js`): a foowiki Turtle dump or a folder of
      `.md` files (front matter / `# heading` / file name for the title);
      links between imported pages become wiki links; a re-run adds a
      revision only where the text changed.
- [x] `/find` no longer fails outright when one facet's search throws
      (e.g. Ollama down): that facet shows "search unavailable".
- [x] Tests: link parsing and create-on-follow hrefs, sanitisation, inline
      code, revision numbering and 409, SHACL for page and revision, diff
      and folding, import rewriting (foowiki and Markdown), routes
      (preview, conflict form, login, mention sync, `/find`), and the
      store round-trip (revisions, reload, delete).

### Acceptance

- [x] Create/edit/link pages; backlinks shown; history viewable
      (Playwright: follow a missing `[[Title]]` → create → preview → save;
      backlinks; two editors → conflict page → save; history; diff;
      delete. axe clean, no horizontal scroll at 375 px light/dark and
      1280 px).
- [x] `bin/validate.js` clean including `graph:facet/wiki`.
- [x] 223 core tests, 10 store tests.
- [ ] Local check: `bin/wiki-import.js` on the foowiki dump (or a notes
      folder), then create and edit a page.

### Notes

- Pages are cached in memory by the server: restart after an import.
- Renaming a page keeps its slug (the IRI is stable); `[[New title]]`
  finds it by title.

---

## Phase 8 — Newsmonitor (RSS)

**Source:** `~/github/NewsMonitor` (danja/NewsMonitor). **Graphs:**
`graph:facet/news` (subscriptions, poll status, your read/starred flags) +
`graph:source/news` (items; `proprietary-linkout`) — one source graph for
all feeds rather than one per feed: every feed's items have the same
standing (third-party, link out, expire).

### Tasks

- [x] Review NewsMonitor: a Java (OSGi/Stanbol-era) aggregator — RSS 1/2,
      Atom and OPML parsers, a poller, feeds and entries as RDF
      (`nm:` vocabulary, entry bodies as Markdown), preset keyword "topics"
      scoring relevance, feed discovery by crawling pages; plus a 2023
      Node feed-grabber and the curated feed lists. Ported: the feed model,
      formats, discovery, OPML, the feed lists (importable as-is). Not
      ported: the keyword topic scoring (the advisor, Phase 11, can use
      embeddings instead) and link-crawling discovery.
- [x] Model: `dim:Feed` (URL, title, site, tags, format, poll status, ETag /
      Last-Modified, failures, next poll) and `dim:FeedItem` (feed, title,
      link, guid, published, first seen, text, author, categories); SHACL
      shapes. Read/starred are `dim:read` / `dim:starred` on the item IRI in
      the facet graph. Subscription edits go through the Repository
      (validated, change-logged); poll status and flags are written directly
      (operational, not worth a change-log entry each).
- [x] Parsing (`fast-xml-parser`, the one new dependency): RSS 2.0, RSS 1.0,
      Atom, JSON Feed; CDATA, HTML titles, relative links, missing guids;
      the fuller of description/content; HTML → text (`src/common/text/html.js`);
      IRI-safe links; empty items dropped; charset from header/XML
      declaration.
- [x] Fetching lifted to `src/common/http/fetch.js` (a real streaming byte
      cap, charset decoding, status/content-type helpers; the enricher
      re-exports them).
- [x] Poller: conditional GET, honest user-agent, one request per host at a
      time with a pause, 4 hosts in parallel, doubling back-off (up to a
      day), Retry-After, 410 stops polling, refusals recorded, 100 items per
      poll, first poll marks items older than 14 days read, one run at a time.
- [x] Scheduling: `bin/news.js poll` one-shot; `NEWS_POLL_MINUTES` runs it
      in the server (and prunes daily). Off by default.
- [x] Reader UI: river (unread/starred/all, by feed or tag, paging), read/star
      in place (JS) or by form, opening an item marks it read, mark page
      read; item page (text, original, links); feeds page (subscribe by
      site or feed URL with discovery, import pasted OPML/URL list, poll,
      OPML export); feed page (status, last error, next poll, settings,
      items, unsubscribe). JSON: `/news/items.json`, `.json` on items/feeds.
- [x] Save as bookmark (→ `graph:facet/gnamgnam`, survives re-ingest,
      searchable at once via a new `refresh` facet hook and
      `SearchService.loadDocument`) and make task (→ Farelo To do); both
      star the item and link it both ways.
- [x] OPML import/export; plain URL lists (NewsMonitor's `feedlists/*.txt`).
- [~] Items searchable: `/find` matches titles and text lexically. Not
      embedded: item volume and churn make vectors poor value now; saved
      bookmarks get vectors the usual way. Summarisation left out likewise.
- [x] Retention: `prune` (90 days, starred kept), daily when polling in the
      server.
- [x] Tests: fixtures for each format, HTML-to-text, discovery, OPML
      round-trip, SHACL for feeds/items, poller (conditional GET, first-poll
      read marking, back-off, 410, Retry-After, network errors, due/force,
      single run), routes (discovery subscribe, flags, paging, OPML,
      bookmark, task, import, find, health), store round-trip on Fuseki.

### Acceptance

- [~] 20+ feeds polling reliably: verified against a local feed server
      (RSS + Atom + 410 + malformed; conditional GET answered 304 on the
      second run). This sandbox has no internet access, so real feeds are
      part of the local check.
- [x] Unread counts correct (route + browser checks, mark-all → 0).
- [x] One-click bookmark/task creation works, linked both ways (Playwright).
- [x] `bin/validate.js` clean including `graph:facet/news`, `graph:source/news`.
- [x] 243 core tests, 11 store tests; Playwright + axe clean, no horizontal
      scroll at 375 px (light/dark) and 1280 px.
- [ ] Local check: `bin/news.js import` a real feed list, `poll`, read in
      the browser; optionally `NEWS_POLL_MINUTES`.

### Notes

- Changes from `bin/news.js` need a server restart to show (cached in
  memory); polls run by the server don't.
- Duplicate stories across feeds are kept apart (dedupe is per feed, by
  guid, else link).

---

## Phase 9 — Blog engine

**Graph:** `graph:facet/blog`. Depends on Wiki (Markdown pipeline).

### Tasks

- [x] Model: `dim:BlogPost` (title, `sioc:content` Markdown, `dim:slug`,
      `dim:postStatus` draft/published, `dcterms:issued` set on first
      publishing and kept thereafter, optional abstract, tags,
      `prov:wasDerivedFrom` its source); SHACL shape. Rendering reuses the
      shared Markdown renderer, which gained `localHref` (map or unlink
      local links), `titleHref` → null (plain text), and relative hrefs.
- [x] Authoring: new drafts by title; **Draft a blog post** on wiki pages
      and outline items (outline: note + subtree as a Markdown list); a
      `related` link back to the source. Editor with server-rendered
      preview; publish / unpublish / delete.
- [x] Public views: index, `/blog/YYYY/MM/DD/slug` (wrong date → 301),
      prev/next, tag pages, Atom feed (20 latest). Drafts: owner only —
      404 for anyone else, never in the feed, `/find` or the export.
- [x] Static export (`bin/blog-export.js`): index, dated post dirs, tag
      pages, `feed.atom`, `style.css`; relative links; links into the rest
      of DIM become text; replaces only a directory it made (marker file).
- [x] Also: a handler's thrown 4xx (e.g. "No such post") now answers with
      that status instead of 500 — this also fixes the wiki's history,
      revision and diff routes for unknown pages.
- [x] Tests: date paths, slug uniqueness, publish date kept across
      unpublish/republish, link mapping (public vs app), feed well-formed
      (XML validator) and readable by our own feed parser, drafts excluded
      everywhere, export file set and relative links, routes (draft 404,
      publish, redirects, tags, feed, draft from wiki page), relative/mapped
      links in the renderer, store round-trip.

### Acceptance

- [x] Drafts invisible publicly (route tests + browser logged out: 404,
      absent from index, feed and find).
- [x] Export produces a valid static site + feed (feed parses as XML and
      as Atom; site browsed over HTTP: relative links work; axe clean, no
      horizontal scroll at 375 px and 1280 px, light and dark).
- [x] 252 core tests, 12 store tests.
- [ ] Local check: draft from a wiki page, publish, export, preview.

---

## Phase 10 — Squirt: mobile view of everything

**Source:** `~/github/squirt` (danja/squirt).

### Tasks

- [x] Review squirt: a vanilla-JS plugin-based PWA "for posting information
      to the web" — post creation with metadata, wiki, chat, SPARQL,
      Excalidraw; installable, a GET share target (url/title/text), a
      bookmarklet, a network-first service worker. Ported: the share
      target, bookmarklet, manifest and network-first worker, and the idea of
      one place to post from. Not ported: its own wiki/SPARQL/drawing
      views (DIM's facets are those) and the plugin system (the facet
      registry plays that part).
- [x] Unified timeline ("Lately"): the latest change to each resource from
      the change log (every facet writes there; link bookkeeping and the
      poller left out; deleted things skipped) plus a new facet hook
      `recent()` (News: newest unread items). Logged in only — it would
      otherwise show drafts' titles.
- [x] Quick capture: one box; `todo …` → Farelo task, a URL → GnamGnam
      bookmark (searchable at once), else a note at the top of the wiki
      Inbox; **Save as** overrides. Bookmark creation shared with News
      (`src/gnamgnam/saveBookmark.js`).
- [x] Web App Manifest (icons 192/512/maskable/SVG, shortcuts), service
      worker at `/squirt/sw.js` with scope `/` (network first, last copy of
      each opened page kept, 300 max, offline page, never login/logout/
      writes), cleared on logout; share target `/squirt/share` (GET) and a
      bookmarklet, both opening a pre-filled capture form with a guess.
- [x] Cross-facet search as the first control on the page.
- [x] Tests: classification (tasks, URLs in text as Android shares them,
      notes, overrides), captures into each facet (Inbox newest first),
      manifest, worker headers, share page (guess, login return), timeline
      hidden from strangers.

### Acceptance

- [x] Installable: Chrome's own check (`Page.getInstallabilityErrors`) is
      empty and the manifest has no errors; the worker controls the page;
      with the server stopped, opened pages still read and unopened ones
      show the offline page (Playwright, persistent profile).
- [x] Capture from the share target lands in the right facet (share URL →
      bookmark; tasks and notes from the box) — browser checks; axe clean,
      no horizontal scroll at 375 px.
- [x] 259 core tests, 12 store tests.
- [ ] Local check on a real phone: needs DIM behind https (Phase 12); then
      install, and Share → DIM from another app.

### Notes

- A phone on the LAN over plain http gets the pages but not install or
  offline: browsers require a secure context.

---

## Phase 11 — "What next?" advisor

**Goal:** the system tells me what to do next to make best use of my
time/resources.

### Tasks

- [x] Inputs: ready tasks (Farelo's dice eligibility), priority, due date,
      estimate vs time available, `@context` tags vs where I am, whether
      it's under way, how many tasks wait on it, linked resources, age,
      recent skips. Device/location are covered by the `@context` choice
      rather than sensed.
- [x] Scoring v1 (`src/advisor/score.js`, pure): Σ weight × feature, every
      suggestion lists its reasons with points; ties broken by the board
      order (priority, due, age); a close call (top two within 5%) offers
      the dice.
- [x] Related resources for the top suggestion: its links, plus other
      facets' matches for its topic words (two thirds of them, whole words;
      verbs such as "write", "fix" ignored) — plain search was too loose.
- [x] Optional LLM pass: "Ask an LLM to talk it through" sends the top five
      titles and reasons to the enrichment LLM settings; advisory only,
      shown under the list.
- [x] Feedback in `graph:facet/advisor`: "Not now" records a skip that
      pushes the task down for a few days; "Do this now" moves it to Doing
      and, if it wasn't the top, nudges the weights toward where it beat the
      ones above (perceptron step, weights kept within 0.1–6); weights
      shown and resettable.
- [x] Shown at `/farelo/next` (linked from the board) and as **Next up** on
      Squirt.

### Acceptance

- [x] Given a seeded fixture, suggestions are deterministic and explained
      (exact order, reasons and points asserted); a skip changes later
      ordering (fixture + live: the skipped top task drops to second).
- [x] 272 core tests, 13 store tests; Playwright + axe clean at 375 px and
      1280 px.
- [ ] Local check: tag tasks with `@contexts` and estimates, try a few days
      of "Do this now" / "Not now", see the weights move.

---

## Phase 12 — Operations (ongoing)

- [x] Backups (`bin/backup.js`): the whole store as gzipped TriG from the
      Graph Store endpoint, the vector index, optionally `data/cache`;
      timestamped directories with a checksummed manifest; keeps the newest
      14. `bin/restore.js` verifies the checksum, saves the current state
      first, replaces the dataset. Nightly via host cron (compose bind-mounts
      `./backups`). **Restore drill done** on the sandbox store: dropped a
      graph, restored, per-graph triple counts identical (17 graphs).
- [x] Healthchecks: Fuseki, Ollama and now the app in compose; `/health`
      checks the store and every facet, answering 503 "degraded" on a
      failure (verified with the store stopped).
- [x] Structured logging: `LOG_FORMAT=json` (one object per line, fields +
      stack), `LOG_LEVEL`, `LOG_REQUESTS=1` for an access line per request.
- [x] CI: `.github/workflows/ci.yml` runs `npm test` (offline suite) on
      push and pull request.
- [x] Security review (`docs/security.md`): added `DIM_PRIVATE=1`
      (owner-only reads), strict CSP + framing/sniffing/referrer headers
      (checked against every page in a browser), `private, no-cache` on all
      responses, `Secure` cookie behind https, a link-injection fix in
      Squirt, status-only health for strangers. Fuseki stays on loopback;
      no raw SPARQL from requests.
- [x] Docs in step: `docs/deployment.md` (settings, https for the phone via
      Tailscale or Caddy, backups and the drill, health and logs),
      `docs/tools.md`, README status.
- [x] CI's first runs on GitHub passed, including the native `faiss-node` build (2026-09-26).

## Phase 13 — Cross-facet contact

**Goal:** the facets recognise each other's data, not only at the moment
something is imported, saved or drafted. Seven kinds of overlap
(2026-09-27 review): URLs and domains, meaning (text), topics and tags,
projects, the flow of work, time, people.

### Tasks

- [x] 13.1 **URL matching everywhere:** "already bookmarked" on news items
      and captures; a feed shows your bookmarks from its site, and a
      bookmark shows (or offers) its site's feed; dead-link warnings for URLs
      in wiki pages and blog posts, and from the blog export.
      *Done:* registry hooks `aboutDomain(host)` and `urlStatus(url)`
      (GnamGnam, News); news river/item/feed pages; bookmark page (its feed,
      or "Look for this site's feed"); Squirt share; `Links to check` on wiki
      pages, blog posts and the blog preview (owner); export warnings.
- [x] 13.2 **Close the one-way gaps:** blog posts record their `[[…]]`
      mentions; bookmark pages say where a bookmark came from
      (`dcterms:source`, e.g. the news item). *Done.*
- [x] 13.3 **One vector index for every facet:** wiki pages, tasks, outline
      items, posts and news items embedded beside bookmarks (as they're
      saved; news on arrival, pruned with it); "Related" across facets on
      detail pages; news ranked by interest; the advisor's "to hand" uses it.
      *Done:* `RelatedIndex` (second FAISS index beside the bookmarks',
      state file of text hashes, sync embeds only changes and forgets what
      went, news interest = nearest of your own things); facet hook
      `documents()` (published posts only); **Related** on bookmark, wiki,
      task, outline-item, post and news-item pages; News **For you**;
      advisor "to hand" by meaning first; `bin/related.js` + server sync
      every `RELATED_SYNC_MINUTES`; quiet for 5 min when Ollama is down.
      Composition moved to `src/app.js` (server and tools share it). Sandbox
      run with a stand-in embedder: 5,781 items, 10 s; rerun embeds nothing.
- [x] 13.4 **Topics as the shared vocabulary:** topics assigned beyond
      bookmarks; tags aligned to topics; a topic hub page.
      *Done:* topic code moved to `src/common/topics/`, graph renamed
      `graph:alignment/topics` (not yet run on real data, so nothing to
      migrate); `assignByText` gives topics to other facets by whole-word
      names (title counts double; score ≥ 2); `TopicStore`; `/topics` tree
      and `/topics/<slug>` hub grouped by facet; tag pages link the topic of
      the same name; Related panels list topics. Sandbox: 29 topics, given to
      1,414 outline items, 12 tasks, 15 news items.
- [x] 13.5 **Project hub:** a Farelo project gathers its tasks and the
      pages, outline items, bookmarks, feeds and posts linked `partOf` it.
      *Done:* project pages show progress, last activity, everything linked
      *part of* it by facet, the resources its tasks use, and an **Add** box
      (links a picked item *part of* the project); the advisor gains a
      *Quiet project* reason (no activity for 14+ days).
- [x] 13.6 **Day view:** what was saved, read, written and done on a day,
      from the change log; a weekly review. *Done:* `/day[/date]` (changes
      collapsed per resource, by facet, plus a facet `day()` hook — news
      arrivals), `/week[/date]` (Monday start; counts and highlights read
      from change summaries); owner only; linked from Squirt.
- [ ] (later) People: authors across papers, repositories and feeds.

### Acceptance

- Each contact is visible from both ends, and is covered by tests and a
  browser check.

---

## Phase 14 — Calendar

A simple appointment-remembering tab. Not a full calendar: no recurrence,
invitations or sync with other calendars.

- `src/calendar/`: `EventStore` (in memory, written through `Repository`),
  `rdf.js`, `render.js`, `api/`; `graph:facet/calendar`; `dim:Event` and
  `dim:EventShape`; query `sparql/queries/calendar/events.sparql`.
- An appointment is a title, a day, an optional `HH:MM` and place, and notes.
  Day and time are kept as written (no timezone).
- Private to the owner: every route needs a login (or the Bearer token), and
  the facet offers no public hooks (find, tags, related, day).
- Appointments due today and in the next two days appear in a **Coming up**
  panel on Squirt's home page, owner only, through an optional `upcoming`
  facet hook (so Squirt never imports the calendar).
- Written up in `docs/commands-calendar.md`; covered by core tests, a live
  store test and a browser check.

---

## Phases 15–18 — DIM as a pre-emptive planner

**Aim (2026-12-12):** DIM as memory, with the emphasis on project
management, so that at any moment it can say what the next best action
is. Many projects: software ones on GitHub, real-world ones documented in
DIM itself.

**Decisions (Danny, 2026-12-12):**
- Real-world projects live in DIM: a project record with a wiki page for
  its description. No outside signals for those; their state comes from
  tasks, appointments, "waiting for" items and reviews.
- The prompt is a **page you open**, not notifications.
- Claude Code session history goes into DIM. Privacy isn't a concern,
  except for secrets: passwords and keys never enter the store.

**Ground rules:** DIM suggests and you decide; nothing creates or changes
tasks by itself, and every suggestion carries its reasons. The ranking
stays deterministic (Phase 11's scorer); the local LLM writes summaries
and phrasing, never the order. Cheap signals (git, dates) before the LLM.
GitHub is read-only.

Context: the old machine died (2026-12-11) and its store is on a drive
that can't yet be read. Phase 16 rebuilds most of the software-project
picture from GitHub and the clones without retyping.

## Phase 15 — Projects as first-class things

Builds on the project hub (13.5), where a project is a task with
sub-tasks.

### Tasks

- [x] A project record: kind (software | real-world), status (active,
      paused, someday, done), the current goal or milestone, why it
      matters, how often to review it (days), and for software its
      repository URL and local clone path. `dim:` properties and shape;
      existing projects (`isProject`) carry over with status active.
      *Done:* `src/farelo/projects/` (`ProjectStore` owns its own
      predicates on the project resource, so task writes never touch them;
      `dim:ProjectShape`); unset cadence falls back to `PROJECT_CONFIG`.
- [~] Real-world projects: a wiki page as the description, linked
      `partOf`; appointments linked to a project show on its page.
      *So far:* kind real-world, and the hub already gathers linked pages;
      appointments not yet.
- [ ] "Waiting for" items: something or someone you're waiting on, since
      when, and when to chase. Kept on the project page; overdue ones count
      as actions (Phase 18).
- [x] Projects page: every project by status, with its goal, last activity
      and when it's next due a review.
- [x] Review page: projects due a review, one at a time. Still active?
      Goal still right? Anything stuck or waiting? Marking one reviewed
      records the date (change log).

### Acceptance

- Create, edit and review a project of each kind through the UI; old
  projects still work; core + store tests; browser check at 375 px.

## Phase 16 — Signals: clones, GitHub, Claude sessions

Gathered by a tool (`bin/signals.js`, also on a server timer like the
related sync), each source into its own `graph:source/*`, replaced on each
run (rebuildable, so not hand-edited).

### Tasks

- [x] **Local clones** (a configured root, e.g. `~/github`): per repo, the
      branch, uncommitted changes, unpushed commits, the last commits
      (message, date), and the open items in its `TODO.md` and `INBOX.md`.
      A repo with no project offers "Make a project" (prefilled).
      *Done:* `bin/clones.js` (`--dry-run`), `src/signals/`; shown on project
      pages, the projects page and reviews. Not yet on a server timer.
      Clones whose remote owner isn't in `PROJECT_CONFIG.owners` (JUCE)
      are listed apart as other people's code.
- [x] **Blog store** (`danny.ayers.name`, built by `transmissions`, which
      expects a SPARQL store that isn't wired up): point it at DIM's Fuseki,
      its own dataset or a registered `graph:source/blog-…` graph, so the
      blog's posts join search and Related. Found: `build.sh` runs four
      transmissions (`md-to-sparqlstore`, `postcraft-statics`,
      `sparqlstore-to-html`, `sparqlstore-to-site-indexes`) against
      `postcraft/system/endpoints.json`, which names
      `localhost:3030/danny.ayers.name/{query,update}` with admin login.
      DIM's Fuseki is on 3031 with one dataset. Likely shape: a second
      dataset `danny.ayers.name` in DIM's Fuseki (its own assembler, so the
      blog's triples stay out of DIM's graph rules), endpoints.json pointed
      at 3031 with credentials from the environment, then a DIM facet hook
      reading posts from it.
      *Done:* `config/fuseki/assembler-blog.ttl`; the blog's login in its
      `.env` (transmissions fills `${NAME}` in endpoints.json); an Archive
      facet (`src/archive`) reads the posts into search, Related, Ask, the
      day view and link lookups, with `/archive/` pages. Not yet run
      against the live dataset.
- [ ] **Historical sites** (`hyperdata-static`; its Joplin notes are imported, 2026-12-12): archive material, so a
      summary per site or section in the Archive (what it was, when, how
      big), plus any pages with useful information worth indexing whole.
- [ ] **GitHub** (`GITHUB_TOKEN`, read only): per repo, open issues and pull
      requests (who is waiting on whom, and since when), the CI state of the
      default branch, the last release, the last push.
- [ ] **Claude Code sessions** (`~/.claude/projects/*/*.jsonl`): per session,
      its project (from the entries' `cwd`, not the folder name, which loses
      dashes), start and end, the user's messages, Claude's replies and the
      compaction summaries. Tool calls and their output are left out: they
      are bulky, and that's where secrets turn up.
- [ ] **Secrets filter** on everything above before it's stored: known key
      shapes (`ghp_`, `github_pat_`, `sk-`, `AKIA`, private key blocks, JWTs,
      `Bearer …`), `NAME=value` where the name says TOKEN, KEY, SECRET or
      PASSWORD, and the literal values in `.env`. A match is replaced with
      `[redacted]` and counted in the tool's report.
- [ ] Sessions and commits join the one vector index (13.3), so Ask and
      Related find "what did I decide about X".

### Acceptance

- Fixture repos, a canned GitHub API and sample transcripts give exact
  triples; the secrets filter has its own test corpus (no false negatives
  on the listed shapes); reruns change nothing when the sources haven't.
- Live: run on `~/github` and this machine's sessions; spot-check that no
  secret got through (search the store for `.env` values).

## Phase 17 — "Where was I?" per project

### Tasks

- [ ] A resume card on each project page: what changed last (commits,
      edits, sessions), what's half done (uncommitted work, Doing tasks,
      open TODO items), what's waiting (on you: pull requests, issues; on
      others: waiting-for items), and the last session's loose ends.
- [ ] An LLM summary of that card in two or three sentences (local model,
      `ASK_PROVIDERS`), cached against the card's inputs so it's only
      rewritten when something changed; the card shows without it.
- [ ] The projects page (15) shows each project's one-line state.

### Acceptance

- Deterministic card from fixtures; the summary is optional and never
  blocks the page; judged on five real projects (HUMANS.md).

## Phase 18 — Next best action, on a Today page

### Tasks

- [ ] **Derived actions** besides tasks, each linked to its project and
      source: push unpushed commits; commit or tidy old uncommitted work;
      fix failing CI; answer a pull request or issue someone is waiting on;
      chase an overdue waiting-for; review a project that's due; prepare for
      an appointment in the next two days; pick up a quiet project's
      smallest ready task.
- [ ] **New scoring features** (Phase 11 scorer, same reasons and learning):
      momentum (the project you worked on today; switching costs),
      someone waiting (others' time counts double), calendar fit (time to
      the next appointment), time of day (learnt from when you finish
      things), project status (paused and someday projects drop out).
- [ ] **Today page** (`/today`, the page to open): the top three actions
      with reasons and the resource to start with, today's appointments,
      what's waiting on you, projects due a review, and yesterday at a
      glance (13.6). "Do this now" and "Not now" as on `/farelo/next`.
- [ ] **Outcomes:** for each suggestion, whether you took it and whether
      it got done; a page with how often the top pick was taken, so the
      weights can be judged on evidence.
- [ ] Phone: the Today page fits Squirt (link from its home).

### Acceptance

- Fixture day (tasks, signals, calendar, clock) gives an exact, explained
  list; derived actions disappear when their cause does; browser check;
  two weeks of real use, then retune weights from the outcomes.

---

## Open questions

| # | Question | Raised | Decision |
|---|---|---|---|
| Q1 | Links in a shared `graph:facet/links` or in the owning facet's graph? | Phase 4 | Shared `graph:facet/links` (2026-09-26). |
| Q2 | Outline ordering: `dim:position` numbers or `rdf:List`? | Phase 5 | Fractional `xsd:decimal` `dim:position`; renumber a sibling list only when a gap < 1e-6 (2026-09-26). |
| Q3 | Source repos (trestle, NewsMonitor, foowiki, squirt) are not in this sandbox — add them to the session / vendor snapshots when those phases start. | 2026-09-26 | Resolved: read-only clones of the public repos for each review. |
| Q4 | Getting Things Diced method — needs a local copy of the post. | 2026-09-26 | Resolved: copy in `docs/`, method in 6.1. |
| Q5 | Write auth model for localhost: token vs Basic vs none-on-loopback. | Phase 4 | `DIM_WRITE_TOKEN` as Bearer/Basic; browser session + CSRF (2026-09-26). |

---

## Work log

Newest last. One line per meaningful step: date · phase · what · ref.

| Date | Phase | Entry | Ref |
|---|---|---|---|
| 2026-09-08 | 0 | Core port, 5,121 bookmarks stored, hybrid search live. | 8adb9d9 |
| — | 0 | Second-pass enricher. | d06e4fb |
| — | 0 | Docs. | 7a44995 |
| 2026-09-26 | — | Created this detailed plan from `docs/plan.md`. | bcd0263 |
| 2026-09-26 | 6 | Getting Things Diced post added to `docs/`; method written into Phase 6. | 6273a99 |
| 2026-09-26 | 1 | Baseline `npm test`: 6 files, 43 tests pass. | |
| 2026-09-26 | 1 | Moved code into `src/common` + `src/gnamgnam`, imports fixed, 43/43. | c4a9cb1 |
| 2026-09-26 | 1 | SearchService adapter, server split + Router, GraphWriter, Summarisers/Fetchers split, `facet` graph kind, docs. 62/62 tests. Live-store check pending. | e93f90d |
| 2026-09-26 | 1 | Live check: search on the restructured branch works as before. Phase 1 done. | |
| 2026-09-26 | 2 | Facet registry, shared shell with tabs, `/static`, GnamGnam at `/gnamgnam/` with redirects, stub facets. 76/76 tests; 375px screenshots and axe clean. Live check pending. | f96f490 |
| 2026-09-26 | 2 | Live check: shell, search, `/health` and redirects work against the live store. Phase 2 done. | |
| 2026-09-26 | — | Found the Phase 2 "done" commit missing from `main` (pushed after the merge); re-applied. | |
| 2026-09-26 | 3 | 3a: catalogue details, link status + `bin/deadlinks.js` (Wayback), bookmark detail page, fix for re-ingest losing enrichment, query-parse tests. 114/114 tests; verified on a local Fuseki 5.6 (ingest 5,121, SHACL clean). Topics deferred. | 52ca784 |
| 2026-09-26 | 3 | 3b: `retrieve --live` ran locally (118 min). Ingest then halted on LinkedIn's HTTP 999 (SHACL max 599); fixed — any three-digit status recorded, ≥600 = blocked. 116/116 tests. | 7aa6657 |
| 2026-09-26 | 3 | 3b: host Ollama answered 404 (model not pulled), then timed out on every call (CPU too slow). Added `--summariser remote` (OpenAI-compatible: `LLM_BASE_URL`/`LLM_API_KEY`/`LLM_MODEL`), LLM circuit breaker, LLM limits in `ENRICH_CONFIG`. 124/124 tests. | 4520101 |
| 2026-09-26 | 3 | 3b: OpenCode Zen didn't work out; trying Gemini via its OpenAI-compatible endpoint. Added `LLM_MAX_TOKENS` (thinking models), a cut-off-reply message, and `--llm-only` (no offline fallback; stop when the quota runs out). 127/127 tests. | 22471e9 |
| 2026-09-26 | 3 | 3b: Gemini answered 503 "high demand". Remote summariser now retries 429/500/502/503/504 and network errors with capped exponential backoff (5s, 10s, 20s, 40s; 4 retries) or Retry-After. 131/131 tests. | 98df377 |
| 2026-09-26 | 3 | 3b: Gemini kept answering 503, Mistral 429 "rate limit exceeded". Added provider rotation (`LLM_PROVIDERS`, peasant's key names and measured profiles): per-provider cool-down on 429/5xx, drop on 401/402/403, next provider on a bad reply. 142/142 tests. | af504f6 |
| 2026-09-26 | 3 | 3b: rotation sample 34/50 enriched (Groq answering), 13 refused, 3 failed; overnight `--only-new --llm-only --reembed` loop started. Added `docs/commands-gnamgnam.md`; `pipeline.sh` accepts `--summariser remote`. | |
| 2026-09-26 | — | Command-reference commit had landed after the merge; re-applied. | |
| 2026-09-26 | 4 | Write path (Repository + SHACL, token/session/CSRF auth, change log), links (shared graph, mentions, /r resolver, links panel, picker), /find, bookmark tags + notes. 174 core + 5 store tests; Playwright + axe; survives re-ingest. | 2672317 |
| 2026-09-26 | 4 | Local check: writes, notes, tags and links work. Phase 4 done. | |
| 2026-09-26 | 5 | Trestle: shared outline parser (fixes bookmark contexts), Workflowy import (8,118 items, 5,819 bookmark links), outliner UI with keys + touch toolbar, exports that round-trip. 190 core + 7 store tests; Playwright + axe. | e698cec |
| 2026-09-26 | 6 | Farelo: tasks, board (drag, keys, no-JS menu), Getting Things Diced (pure dice, policies, roll log, print), task pages, outline TODO import (144 tasks); outline parser treats `#` headings as items. 208 core + 9 store tests; 36k-roll distribution; Playwright + axe. | 0c96281 |
| 2026-09-26 | 7 | Wiki: pages with full revisions, `[[Title]]` create-on-follow, mentions/backlinks, preview, 409 conflict page, history + diff, find/lookup, import from foowiki Turtle or Markdown files; `/find` tolerates a failing facet; inline code no longer linked. 223 core + 10 store tests; Playwright + axe. | 67d5304 |
| 2026-09-26 | 8 | News: RSS/RDF/Atom/JSON Feed parsing, discovery, OPML/URL-list import, polite conditional-GET poller with back-off, river/item/feed pages, read/star in place, save as bookmark / make task (linked, starred), `bin/news.js`, optional server polling + pruning; fetch helpers lifted to `src/common/http/fetch.js`; `/find` + `refresh` hook. 243 core + 11 store tests; local feed server; Playwright + axe. | cf557e2 |
| 2026-09-26 | 9 | Blog: posts (drafts owner-only), drafts from wiki pages / outline items, dated URLs, tags, Atom, static export with relative links; Markdown renderer gains local-link mapping + relative hrefs; thrown 4xx keep their status. 252 core + 12 store tests; exported site browsed; Playwright + axe. | 3b32548 |
| 2026-09-26 | 10 | Squirt: search-first phone page, capture routed to task / bookmark / wiki Inbox, timeline from the change log + facet `recent()`, manifest + icons, service worker (network first, offline copies, cleared on logout), share target + bookmarklet. Chrome reports it installable; offline verified with the server stopped. 259 core + 12 store tests; Playwright + axe. | 5793270 |
| 2026-09-26 | 11 | What next? advisor: transparent weighted scoring with reasons, time/@context inputs, skip penalty, learning from accepts, related resources, close-call dice, optional LLM second opinion; on /farelo/next and Squirt. 272 core + 13 store tests; Playwright + axe. | c9cfdfd |
| 2026-09-26 | 12 | Operations: backup/restore (drill: identical counts across 17 graphs), app healthcheck + degraded /health, JSON logging, CI workflow, security review (private mode, CSP, cache headers, Secure cookie, link fix), deployment/security docs; CI workflow. 276 core + 13 store tests. | fbd08b6 |
| 2026-09-26 | 3 | Topics from keywords (`bin/topics.js`, GnamGnam Topic filter); tags across facets (`/tags`, `/tags/<tag>`); links helper and panel shared by every facet; news item views split out. 282 core tests. | 833b881 |
| 2026-09-26 | — | Review of the whole branch: fixed a malformed cookie crashing the server (uncaught before the handler's try), Done-column drag/keys placing cards the wrong way round, and a poll whose items failed to store not being recorded (feed never backed off). 284 core + 14 store tests. | 8600042 |
| 2026-09-27 | 13 | Cross-facet contact: URLs as a join key (bookmarked/feeds/site/dead-link warnings), blog mentions, bookmark source; one related vector space (Related on every detail page, News For you, advisor to-hand); topics shared across facets with hubs; project hubs + quiet-project reason; day and week views. 301 core tests; sandbox checks with a stand-in embedder; Playwright + axe. | bfedc37 |
| 2026-09-27 | 13 | Related sync: Ollama batch embedding (16 per request, falls back to one at a time), a lock so the server and `bin/related.js` never sync at once (the other picks up what was saved instead of redoing it), CLI shows the total and time left. 303 core tests. | 8e22770 |
| 2026-09-27 | 12 | Backups revisited: the related index and its state are now backed up (rebuilding took hours); `bin/restore.js --check` (checksum, parse, per-graph counts beside the live store), `--graph <name>` (restore one facet's graphs, leave the rest), `latest`; backup age on `/health`; `docs/backup.md` with restic for an encrypted off-machine copy. Drill: wiki restored alone, later task kept. 307 core tests. | 770f052 |
| 2026-09-28 | 8 | News river ordered by feed rather than date: `Date.parse` can't read timezone abbreviations (BST, CET, CEST, AEST…), so those items were undated and sorted by poll time, in feed-sized blocks. Feed dates now understand them; a later poll fills in a missing date; dates over a day ahead count as none; `poll --all --refetch` skips the conditional GET to repair existing items. 310 core + 14 store tests. | 52d6b74 |
| 2026-09-28 | 8 | Manage feeds (`/news/admin`, linked from the river; `/news/feeds` redirects): add, import, and two lists — being read, and failing ones set aside — with reread / set aside / return / delete for what is ticked, select all. Failing feeds are parked (refused or gone at once, else after 3 failures in a row), not polled by the server, `poll` or `poll --all`; a successful retry returns them. CLI `park`/`unpark`, `poll --include-failing`. 312 core + 14 store tests; 375px, axe clean light and dark. | d867912 |
| 2026-09-28 | 12 | Mobile kept showing the login page: sessions were in memory (every restart or rebuild logged devices out) and the cookie was SameSite=Strict (dropped when DIM is opened from another app). Sessions now persist in `data/sessions.json` (hashed ids, 600, void on a token change); cookie SameSite=Lax (CSRF tokens still guard writes); the login page offers **Ignore — continue read-only** when reads are public, and says why when `DIM_PRIVATE` is on. Link-button CSS de-duplicated into base.css. 314 core tests; 375px, axe clean. | f59d4e8 |
| 2026-09-28 | 3 | Bookmarks saved in DIM (Squirt capture/share, News save) are fetched (link check), summarised and embedded straight away in the background (`AutoEnricher`, via GnamGnam's `refresh` hook; same enricher as `enrich --reembed`); index written a few seconds later and on shutdown, only when changed; `ENRICH_SUMMARISER` (ollama/remote/extractive, offline fallback), `AUTO_ENRICH=0` off; the bookmark page says it's in progress; queue on `/health`. 317 core tests; sandbox: captured page enriched (HTTP 200, summary, keywords) and embedded. | 6db43f5 |
| 2026-09-28 | 8 | Feed inbox: a bookmarked web page's feeds (found as the page is fetched for enrichment, via an enricher observer wired in app.js) become suggestions in graph:facet/news (`dim:FeedSuggestion`; one per feed, every bookmark it was on; not ones already read or dismissed; no comment feeds or GitHub commit feeds), listed on Manage feeds with Subscribe (read at once; failing ones parked) / Dismiss. `bin/feed-scan.js` for existing bookmarks: polite per-site scan, head only, ≤3 pages per site stopping at the first feed, known sites skipped, resumable, `--dry-run`. Admin routes split out. 324 core tests; sandbox: capture → suggestion → subscribe; 375px, axe clean. | 9fe2a81 |
| 2026-09-28 | 13 | Search everything (`/find`, Squirt's search box; `/find.json?ranked=1`): one ranked list by meaning (related + bookmark indexes) and by words (each facet's find), both-ways hits first, filter by facet, words-only fallback when Ollama is down; the link picker keeps the fast words-only `/find.json`. The related index now takes every kept news item (not a month), every task, and outline items from 12 characters. 326 core tests; 375px, axe clean. | 96a1af6 |
| 2026-09-28 | 13 | Shared bookmark index: `VectorIndex` records this process's changes since it last read or wrote the file; `save()` takes a short lock (stale by age, so it works across containers), reloads and re-applies them if another process saved in between, and writes whole files (temp + rename). The server reloads the index and bookmark texts within a minute of a tool's save. So the server's auto-enrich and `enrich --reembed` / `ingest` no longer overwrite each other, and no restart is needed after them. 329 core tests; live: a server and a tool saving the same index kept both's vectors. | b21370f |
| 2026-09-28 | 3 | `enrich` stopped mid-run ("Detected unsettled top-level await" after 402/4720): a fetch stalled without failing, and request timeouts don't keep Node alive, so the process just ended. Each bookmark now has a deadline (`ENRICH_CONFIG.bookmarkDeadlineMs`, 5 min) on a timer that does; a stuck one is reported failed (timed out) and the run carries on. Also protects the server's auto-enrich queue. 330 core tests; reproduced with a never-settling fetch. | 208157d |
| 2026-09-30 | 10 | Squirt offline: the 10 newest news summaries kept in localStorage, offline notes on them and offline capture queued on the device and synced in order when back online; cleared on logout (`offline.js`, `offlineQueue.js`). Core tests + lint; not yet checked in a real browser. | cb13174 |
| 2026-09-30 | 10 | Squirt offline, browser check (Playwright, 375px, dark, offline mode): news stored, notes and captures queued offline and synced in order, logout clears. Found and fixed a double send (concurrent syncs); sync now runs one at a time and only while online. No horizontal scroll, tap targets ≥44px; axe not run. | uncommitted |
| 2026-09-30 | 10 | Squirt offline: axe on /squirt/ (news panel open, 375px), light and dark: 0 violations, no horizontal scroll. | uncommitted |
| 2026-09-30 | 13 | MCP: `POST /mcp` (Streamable HTTP, stateless JSON-RPC; `src/mcp/`) with `dim_endpoints`, `dim_search`, `dim_get`, `dim_write`. Tools call the app's own routes over loopback with the caller's Bearer token, so an agent can do everything the owner can, through the same validation and change log. Token required (no session cookie, cross-origin refused). A test fails when a write route is missing from the catalog. docs/mcp.md. 343 core tests (7 new); lint clean; not run against live Fuseki. | uncommitted |
| 2026-10-01 | 13 | Hashtags: `#tag` and `#parent/child` in notes, pages, tasks, outline nodes and posts link to `/tags/<tag>` and are kept as SKOS (`dim:hashtags` scheme, a concept per tag, nesting as `skos:broader`, `dim:hashtag` from the resource; `graph:facet/links`, synced on save by `LinkStore.syncHashtags`). `/tags` and the tag page merge them with facet tags (and show broader/narrower). docs/hashtags.md. 361 core tests; live store test (`tests/store`) passes; lint unchanged. No backfill of existing text yet. | uncommitted |
| 2026-10-03 | 10 | Offline bookmarks: capture/share now try the server first and queue on the device when it is unreachable (not only when `navigator.onLine` is false), including proxy 5xx and expired sessions; retry every 30s and on focus; share target works from the offline copy, filled from the address. 369 core tests (4 new); not yet checked in a real browser. | uncommitted |
| 2026-10-03 | 13 | Boot: `deploy/dim.service` (systemd; docker compose up fuseki+ollama, then `node bin/serve.js`), README install/run section, docs/deployment.md "Starting at boot". Unit passes `systemd-analyze verify`; not installed (needs sudo, see HUMANS.md). | uncommitted |
| 2026-10-03 | 13 | Bookmark page: **Subscribe** button (replaces "Look for this site's feed"): posts the bookmarked page's URL to `POST /news/feeds`, which discovers and adds its feed; shown whenever logged in, not only when the site has no feed yet. contact tests updated; core suite passes. | uncommitted |
| 2026-10-03 | 10 | Browser check (Playwright, 375px, light and dark, axe): /squirt/ and /squirt/share 0 violations, no horizontal scroll, tap targets ok. Offline queue verified with `/squirt/capture` blocked (network error and a 502 both queue, sync on reload, share page filled from the address). Bookmark page + Subscribe not checked: the page waits on a saturated host Ollama (related). | uncommitted |
| 2026-10-03 | 13 | Bookmark page checked in the browser (375px, light and dark, axe 0 violations, no horizontal scroll) after moving to the compose Ollama (page 0.45 s). Subscribe was 36px; `.inline-buttons button` is now 44px (shared by wiki, task, outline and bookmark pages). The links panel's "remove" buttons are still 32px. | uncommitted |
| 2026-10-03 | 10 | Share target: Save on `/squirt/share` closes the window (`window.close()`, falling back to the "Saved" page after 400 ms where the browser refuses); a save queued offline says so, then closes. `/squirt/` capture unchanged. Checked in Playwright with `/squirt/capture` stubbed (script-opened window closes, plain tab falls back, home page stays); not tried on a real phone. | uncommitted |
| 2026-10-06 | 10 | Squirt: **Sync now** button, shown while captures or notes wait on the device; sends the queue at once and reports when DIM is still unreachable. Test for the markup. Browser check (Playwright, 375px, light and dark, axe): button hidden until something is queued, 44px tall, 0 axe violations, no horizontal scroll; with `/squirt/capture` aborted it reports "still waiting", with it stubbed it syncs and hides. Not tried on a real phone. | uncommitted |
| 2026-10-06 | 8 | News tests no longer age out: fixtures are dated around 2026-09-26 and a Poller on the real clock marks items older than `firstPollUnreadDays` read, which broke two route tests. `NEWS_NOW` in `tests/news/memoryNews.js` is now the one test clock; every news Poller in the tests (routes, inbox, poller, contact/urls) uses it. Core suite also run with the system date set to 2027-10-06: news and contact tests pass. 365 core tests. | uncommitted |
| 2026-10-06 | 14 | Calendar tab: simple appointments (title, day, optional HH:MM, place, notes) in `graph:facet/calendar`; `dim:Event` + `dim:EventShape`; `EventStore`, routes, pages; private to the owner (login or Bearer; no find/tags/related hooks); added to `createFacets`, `buildApp`, the MCP catalog and docs (`docs/commands-calendar.md`). 376 core tests (11 new); live-store test passes against Fuseki (`calendar-test` graph, dropped); browser check (Playwright, 375px, light and dark, axe): 0 violations, no horizontal scroll, tap targets ≥44px (fixed date/time inputs and list links). Not tried on a real phone; the running server needs a restart to show the tab. | uncommitted |
| 2026-10-06 | 12 | `docs/deployment.md` is self-contained: no longer defers to plugin-universe. Added Memory (DIM's container limits, why Fuseki and Ollama get no swap, host swap setup), the backups-directory chown and the `DIM_WRITE_TOKEN` login step to first run, and the full memory settings; the compose header comment no longer points at plugin-universe. Docs only. | uncommitted |
| 2026-10-06 | 12 | `docs/deployment.md`: a "Deploying DIM" section at the top: five numbered steps from clone to a logged-in app (settings, store and embedder, backups directory, app, health check), then updating, the host/systemd alternative, and what to do before exposing it. Docs only; the steps are the existing First run commands in order, not re-run on a clean machine. | uncommitted |
| 2026-10-06 | 10 | Squirt offline: the app stuck on its opening screen on a dead link (a server that accepts the connection but never answers, e.g. wifi with no route or a VPN down), because the service worker waited on the network with no limit. Reproduced in Playwright by freezing the server (SIGSTOP): the page was still waiting after 12 s. The worker now shows the saved copy after 4 s (`WAIT_MS`) and lets the request finish in the background; it also keeps the offline scripts and styles from install. Captures and the news refresh time out after 15 s so a capture is queued instead of hanging and a stuck sync cannot block later ones. Re-run with the frozen server: page from the saved copy in 4.0 s, capture queued in 15.1 s, Sync now sends it after reconnect. A slow (not dead) server also gets the saved copy after 4 s. Not tried on a real phone. | uncommitted |
| 2026-10-06 | 14 | Calendar: a "Coming up" panel at the top of Squirt for the owner: appointments today and the next two days, today's already-started ones greyed, hidden when empty. New optional facet hook `upcoming({ days })` (documented in `FacetRegistry`, gathered by `registry.upcoming`), `EventStore.between`/`addDays`/`clockTime`. 379 core tests (3 new); browser check (Playwright, 375px, light and dark, axe): 0 violations, no horizontal scroll, targets ≥44px; reworked the row layout after the screenshot showed a long title splitting from its time. Needs a server restart; not tried on a real phone. | uncommitted |
| 2026-10-10 | 3 | GnamGnam: a "Recently saved" list (20 newest) under the search form when no search or filter is active. Bookmarks have no created date, so the time comes from the change log (`bookmark/recent` query, first `add` per bookmark): only bookmarks saved inside DIM appear, not the bulk import. 380 core tests; checked against the live store. Needs a server restart; no 375px/axe browser check yet. | uncommitted |
| 2026-10-10 | 4 | Farelo: archive instead of delete. Tasks get `dim:archivedAt` (vocab, shape, query); archived ones vanish from the board, dice, search and tags but stay in the store. Archive button on each card (under Move) and on the task page (replaces Delete); `/farelo/archived` lists them with Restore. Archiving releases tasks that waited on it or belonged to it (as delete does). Routes `POST …/archive` and `…/restore` are in the MCP catalog; `…/delete` remains API-only. 382 core tests (2 new), store test for the round trip passes (it timed out once on a slow store run). Needs a server restart; no 375px/axe browser check (Playwright not installed). | uncommitted |
| 2026-10-19 | 3 | GnamGnam: `bin/bookmarks-import.js` imports a browser's HTML bookmark export (Chrome/Edge/Firefox/Safari) via `saveBookmark`; folders become tags, non-http links and duplicates dropped, `--dry-run`. Parser `harvest/BrowserBookmarks.js`, 4 tests; not run against the live store. Documented in `docs/commands-gnamgnam.md`. | uncommitted |
| 2026-10-19 | 4 | Farelo: **Make wiki page** / **Make outline item** buttons on the task page (`POST /farelo/task/<id>/make`). New optional facet hook `create({ title, note, actor })` (wiki reuses a page of the same title; Trestle adds a node to the "Tasks" outline), `registry.create`; the task is linked to the result with a `resource` link, shown on both ends. Route test; MCP catalog and `commands-farelo.md` updated. No 375px/axe browser check; Trestle path not run against the live store. | uncommitted |
| 2026-10-19 | 13 | Hashtags: `bin/hashtags-backfill.js` (`--dry-run`) reads tags from existing wiki pages, tasks, outline nodes and blog posts and syncs them via `LinkStore.syncHashtags`; planner `src/common/hashtags/backfill.js` with 2 tests. Bookmark notes not backfilled. Not run against the live store. The SKOS model itself was already done (2026-10-01). | uncommitted |
| 2026-10-22 | 13 | Graph RAG first slice: `src/common/rag` (hybrid seeds → expansion over links and small topics → ranked passages within a budget), `LinkStore.linksOfMany`, facet hook `passage(iri)` (wiki, tasks, outline with parent path, blog published only, bookmarks, news), `GET /context.json`, MCP `dim_context`, `bin/ask.js`. 396 core tests; not yet judged on real questions. | |
| 2026-10-22 | 13 | Graph RAG options: similarity edges (`similar`, per-query embedding neighbours) and community summaries (`bin/communities.js` → `data/communities.json`, label propagation + LLM summary, backed up), both off by default; every setting tunable per request (`/context.json` params, `dim_context` options, `bin/ask.js` flags; `docs/rag.md`). 401 core tests; not tried on live data. | |
| 2026-10-22 | 13 | Ask tab (`src/ask`, `/ask`): chat over graph RAG, answered by the first working model of `ASK_PROVIDERS` (hosted free tiers, Ollama, custom; rotation as in peasant) with [n] citations, per-turn sources with scores/hops/via, settings box, owner only, works without JS. `similarNodes` caps embedding lookups for similarity edges. Checked in Chromium at 375px, light and dark: no overflow, axe clean. Local qwen2.5:3b on this CPU is very slow (~10 prompt tokens/s). 410 core tests. | |
| 2026-10-22 | 13 | Ask: `ASK_PROVIDERS=mistral,groq,ollama` (`src/ask/providers.js`): ordered models with rotation (429/5xx/timeout cool off, 401/402/403 drop), keys and models shared with the bookmark summariser's provider profiles, `custom` endpoint, answer labelled with the model used, page lists hosted providers. Replaces the single `ASK_LLM_*` remote. Groq answered live in 1.4 s; OpenRouter's default model 404s. 414 core tests. | |
| 2026-10-22 | 13 | Graph RAG: hashtag edges in expansion (`hashtags`, `tagWeight`, `tagMembers`; resources sharing a small `#tag` join the walk; `HashtagStore.tagsOfMany`), on by default. 418 core tests. | |
| 2026-10-22 | 6 | Farelo board: inline **Edit** on each card (title, note, priority, due), saved in place with JS and by form without; 44px tap targets on the card menus. Checked in Chromium at 375px, light and dark: no overflow, axe clean. 420 core tests. | |
| 2026-10-25 | 10 | Squirt notes: optional Title field; each note is a new wiki page (title, or a random ten-digit number) plus an entry under the Trestle outline Inbox linking to it, with the same id. Replaces appending to the wiki page Inbox. `OutlineStore.createNode` takes an optional `id`. Not yet checked in a browser. 421 core tests. | |
| 2026-10-29 | 7 | Wiki landing page: recently changed pages as cards with a one-line excerpt, tags with counts, the A–Z list folded under “All pages”; `?tag=` view unchanged. 422 core tests (1 new); lint clean; not yet checked in a browser at 375px (Playwright not installed, see HUMANS.md). | uncommitted |
| 2026-10-29 | 13 | Graph RAG: similarity edges as input to community detection (`bin/communities.js --similar`; `buildCommunities({ similar })`; `neighbours()` moved to `src/common/rag/neighbours.js`). Not run on live data. 423 core tests (1 new); lint clean. | uncommitted |
| 2026-10-29 | 6 | Note → task, as a move: `POST /farelo/tasks/from { from }` turns a wiki page or outline item into a task (title, text, tags, links) and deletes the note; facet hooks `asTask` / `discard` (wiki, trestle) through `FacetRegistry.taskSource` / `discard`; **Move to a task** buttons on both, with a confirm; in the MCP catalog. Task → note keeps its non-moving **Make** buttons. 426 core tests (3 new); lint clean; buttons not yet checked in a browser. | uncommitted |
| 2026-12-11 | 13 | llama.cpp as an alternative to Ollama (`docs/llamacpp.md`): `EMBEDDING_PROVIDER`, `ASK_PROVIDERS`, `ENRICH_SUMMARISER` and `COMMUNITY_SUMMARISER` each take `llamacpp` (`LLAMACPP_URL`, `LLAMACPP_MODEL`); Ollama stays the default. Shared `src/common/llm/` (`local.js`, `chat.js`); router preset `config/llamacpp/models.ini`; compose service behind a profile; `bin/embedding-compare.js` to check the vectors before switching. `ASK_PROVIDERS` and `ASK_MODEL` now reach the Docker app. 438 core tests (12 new); lint clean. | 9e17fae |
| 2026-12-11 | 13 | GPU for the local models (`docs/llamacpp.md`): `docker-compose.gpu.yml` (CUDA image for llama.cpp, the card for Ollama; needs the NVIDIA Container Toolkit, see HUMANS.md), a Docker-free Vulkan route, and an optional `qwen4` preset (Qwen4-35B-A3B, Ora 2.6bpw, thinking off) for 12 GB cards. Embeddings stay on the CPU to leave room for it. Checked on the RTX 5070 with the Vulkan build: embeddings about 40 times faster than the CPU, same vectors (cosine ≥ 0.999996). The preset parses and resolves the right files; neither the Docker route nor Qwen 4 itself has been run yet. | uncommitted |
| 2026-12-12 | 13 | Nightly backups, automatic: `bin/backup-nightly.sh` (snapshot → `restore.js latest --check` → restic copy and prune if `~/.config/dim/backup.env` names a repository; each step only if the one before worked), `deploy/dim-backup.{service,timer}` (03:17, `Persistent=true` makes up missed nights), `bin/restore.js --where`; docs/backup.md "Every night, automatically", HUMANS.md. Checked against a stand-in store and restic: skip, copy, store down (stops, exit 1), corrupt backup (check fails); units pass `systemd-analyze verify`, and they and dim.service now point at this machine (/home/danny/github/dim, Node v26.15.0) after the old one died. Not installed. | afeab3c |
| 2026-12-12 | 15–18 | Planned DIM as a pre-emptive planner: projects first-class (software and real-world, review cadence, waiting-for), signals from clones, GitHub and Claude sessions with a secrets filter, a per-project "Where was I?" card, derived actions and a `/today` page. Decisions from Danny recorded with the phases. | a31fcd5 |
| 2026-12-12 | 15–16 | Projects page, reviews and project details (kind, status, goal, why, review cadence, repository, clone; `ProjectStore`, `dim:ProjectShape`, `PROJECT_CONFIG`); `bin/clones.js` scans local clones into `graph:source/clones` (branch, changed, unpushed, last commit, TODO/INBOX items), shown on projects and reviews, with Make a project for unclaimed ones. Base CSS: number/url/date/time fields and disclosures now 44px. 467 core tests (29 new); Chromium at 375 and 1280 px, light and dark: axe clean, no sideways scroll, new controls ≥44px. Dry run on ~/github: 6 clones in 0.9 s. Not run against a live store (none on this machine yet). | a31fcd5 |
| 2026-12-12 | 16 | Clones split by owner: `repoOwner()`, `isOwnClone()`, `PROJECT_CONFIG.owners` (danja); the projects page lists other people's clones in a closed "Other people's code" section, `.json` gives `others`. Planned: the blog's SPARQL store on DIM's Fuseki, hyperdata-static. | 013176c |
| 2026-12-12 | 16 | Archive facet: danny.ayers.name's posts from their own dataset in DIM's Fuseki (`assembler-blog.ttl`), read only, cached 10 min; `/archive/` by year and a page per post; find, documents, passage, lookup, lookupUrl, aboutDomain, day. Blog repo: endpoints.json at :3031, login from `.env`; transmissions: `${NAME}` in endpoint settings (uncommitted there). Code blocks in Markdown get `tabindex=0` (axe scrollable-region-focusable). 476 core tests; Chromium at 375 and 1280 px, light and dark: axe clean, no sideways scroll. Not run against a live store. | 9d3c2ec |
| 2026-12-12 | 13 | Compose: Ollama behind an `ollama` profile like llama.cpp; the app's dependency on each model server is `required: false`, so `COMPOSE_PROFILES` in .env decides what starts (here: llamacpp, with `EMBEDDING_PROVIDER=llamacpp`; no Ollama-built index existed). | c76b62b |
| 2026-12-12 | 16 | First live run: DIM up in Docker, the Archive reads 391 posts. Fixes: post dates from file names (a fresh clone stamps every file with today), 65 undated; a page waits at most `RELATED_CONFIG.pageWaitMs` (4 s) for Related's embedding, which carries on and is cached (pages hung for minutes while llama.cpp's Qwen 4 load was stuck and held up the embedding model). | e5f7bd5 |
| 2026-12-12 | 7 | Joplin import (`bin/joplin-import.js`, `src/wiki/joplin.js`; the save loop shared with wiki-import in `src/wiki/savePages.js`): hyperdata-static's Joplin sync folder → 199 wiki pages (197 notes, a title-only list, an index) and 122 bookmarks; the tutorial left out. The blog (transmissions 3ce83e3, danny.ayers.name 6025aaf): posts dated from file names or git, index sorted by created, HTML escaped for the store; rebuilt from an empty graph. | see git log |
| 2026-12-12 | 16 | From hyperdata-static: the Archive holds collections (`archive.collections`): danny.ayers.name, dannyayers.com 2003–2010 (5,530 posts from the old Knobot store dump, comments left out, HTML → Markdown, garbled UTF-8 repaired) and hyperdata.it/blog 2023 (30), loaded by `bin/archive-load.js` into `graph:source/*`; a collection page shows a year at a time. Delicious export (2,409) imported as bookmarks tagged `delicious` (`bookmarks-import.js` reads the .ttl); link check by enrich, dead ones by deadlinks. No WordPress export: `blog_wordpress` was only a link to the old server. Chromium on live data, 375/1280, light/dark: axe clean. | see git log |
| 2026-12-12 | docs | A short manual in `manual/` (Danny's voice, after docs/danify.md), published to GitHub Pages by `.github/workflows/pages.yml`: what DIM is, setup, the tabs, finding things, phone, tools/agents/backups. | see git log |
| 2026-12-12 | ops | New machine, empty store: loaded the Workflowy export of 2026-12-12 (0a1d1db; the old one's links plus 172). `ingest.js --no-fetch --skip-embeddings` → 5,482 bookmarks in `graph:source/workflowy` (embeddings to be built in the app container, whose index is in the app-data volume). `trestle-import.js` → outline `workflowy`, 8,340 nodes, 6,028 links to bookmarks. `farelo-import.js` → 150 tasks (42 projects) in Backlog, each linked to its outline item. Link check and summaries (`enrich.js --only-new --summariser extractive`) queued after the Delicious run. | see git log |
| 2026-12-12 | security | Accounts with a minimal ACL (`src/common/http/access.js`): `DIM_ACCOUNTS=claude:editor,guest:reader`, tokens in `DIM_TOKEN_<ID>`. Editors write but don't delete, change settings or see the calendar and journal; readers read and ask. The account id is the change log's actor; sessions belong to an account and end when its token changes (older sessions stay the owner's). MCP takes any account's token. | see git log |
| 2026-12-12 | 16 | ELFQuake (priority project) as an Archive collection: `bin/archive-load.js --git-repo` reads a repository's Markdown docs (git dates, front matter, links kept between them) plus a code map from Python docstrings, the scripts and the commit history. 103 posts in `graph:source/elfquake`. Archive: posts whose path ends in .md, links to the same collection open here, forges don't claim their whole domain. Chromium 375/1280, light/dark: axe clean. | see git log |
| 2026-12-12 | 16 | ELFQuake's sources as bookmarks: `bookmarks-import.js` reads a JSON list (url, title, description, context, tags). 38 links cited in the repo's docs and code (data portals, papers, background; raw data files and API queries left to the docs), tagged `elfquake` plus `data-source`/`paper`/`background`, context naming the citing docs: 32 new, 6 already in the Workflowy set tagged through MCP as `claude`. | see git log |
| 2026-12-12 | 16 | ELFQuake project in Farelo (priority 1, its clone claimed, goal and why from the README) with 15 tasks from the repo's Next Actions (7 To do, 8 Backlog), made through MCP as `claude`. Fixed on the way: the Archive's `lookupUrl` was async, so the registry took its Promise as "found" for every URL nothing else knew (links to outside URLs and pasted URLs failed with a 500); it now answers from the posts last read, and the registry accepts only strings. MCP catalog: the project routes were missing (the catalog test now builds Farelo with projects). | see git log |
| 2026-12-12 | 16 | Archive: `--wayback <host>` source for a lost WordPress blog (every `<article>` on post pages and listings, the fuller copy wins; pages cached in data/cache/wayback; backs off on 429/503); collection `elfquake-blog`, not loaded yet (rate-limited). GitHub: 296 danja repos bookmarked from their READMEs. Dead links after the Workflowy check: 594, of which 512 have Wayback copies. ELFQuake collectors set up on this machine (venv, unit paths, two script fixes; elfquake repo 3f47e11, e269f95); INGV backfilled from January, Japan events from 2024. | see git log |
| 2026-12-12 | 16 | Nightly backup for the Docker setup: `bin/backup-nightly.sh` with `DIM_DOCKER=1` runs the snapshot and check in a throwaway app container (so the indexes in the app-data volume are included); `deploy/dim-backup-docker.service` runs it as root. Store 6.2 MB, 355k triples: backup 1.2 s, check 0.5 s. | see git log |
| 2026-12-12 | 16 | Remote server: SSH key and access (`ssh linode`); docs/remote-server.md, what runs where with office not always up (VLF capture, a watchdog, restic and published sites on the server; DIM and the heavy jobs here). elfquake.org into the Archive (`--postcraft`, 13 pages) from the server's 2024 elfquake history, saved as ~/github/elfquake-2024 (36 commits not on GitHub). | see git log |
| 2026-12-12 | 16 | Clones in the Archive: downspout (`--profiles`: a plugin catalogue from 109 profile.ttl, plus 396 docs) and a `repos` collection of ten clones (`--git-repos`, 473 pages at their GitHub addresses); paths percent-encoded once. Link check of the new bookmarks done (3,427 looked at). | see git log |
| 2026-12-12 | 16 | `ingest.js --embed-only`: embed without re-harvesting. `--only-new` in the Docker app re-probed all 6,660 Workflowy URLs (its retrieval cache is on the host) and was OOM-killed at 384m; had it finished it would have dropped the Workflowy graph's enrichment, whose caches are on the host too. App memory raised in .env (NODE_HEAP 1024, APP_MEM 1536m). | see git log |
| 2026-12-12 | 16 | Ask: "Answer from" (`mode`: notes, mixed, general). General skips retrieval and answers as a plain chat; mixed cites the sources, then adds the model's own knowledge marked "Beyond your notes:". Checked in Chromium at 375px, light and dark, axe clean. | see git log |
| 2026-12-13 | 16 | Bookmark index complete (8,299 vectors, embed-only at ~8/s on llama.cpp); first nightly backup ran. Ask renders answers as safe Markdown (headings, lists, bold), citations linked only between tags. | see git log |
| 2026-12-13 | ops | The server joined the tailnet; its Tailscale SSH (check mode) would block unattended backups, to turn off. ssh alias hyperdata-ts. | see git log |
| 2026-12-13 | 16 | Public Ask (`/ask/public/`, docs/public-ask.md): no login, searches only the public Archive collections (IRI-prefix allowlist, `retrieve({ facet, allow })`), local models only, danify voice condensed, one question at a time; nginx steps for danny.ayers.name/ask/. Archive word search reads questions: common words dropped, plurals folded, ranked by words matched (most, not all). Checked in Chromium at 375px, light and dark, axe clean. | see git log |
| 2026-12-13 | ops | Public Ask live at https://danny.ayers.name/ask/ (nginx on hyperdata → office over the tailnet); checked from outside: page, style, redirect, a JSON answer in ~3 s. | see git log |
| 2026-12-13 | 16 | Gone sites (Archive `wayback` per collection): links to dannyayers.com (now redirecting to an unrelated site) and elfquake.org go to the Internet Archive's copy, nearest the post's date; also in public Ask sources. src/common/links/wayback.js. | see git log |
| 2026-12-13 | 16 | Archive `--wordpress-com <host>` (WordPress.com public API): the ELFQuake blog loaded, 50 posts and pages 2016–2023, no Wayback needed (the blog is still up). | see git log |
| 2026-12-13 | 16 | Public graph (/ask/public/graph/, danny.ayers.name/ask/graph/): canvas force layout, no library (layout.js, pointers.js, graph.js); nodes are public Archive items, edges links/similar/topic, click to expand (node.json), "Ask about this" via the public Ask; a list without JS. Privacy tests: nothing private as node or edge. Checked in Chromium at 375px and 1280px, light and dark, strict CSP, axe clean; tap, expand and ask against real data. | see git log |
| 2026-12-13 | 16 | Graph: a search gets a written answer first (questionFor; fetched from the public Ask by the page script, so the strict limit holds), its sources ringed and added. Public scope excludes the danify.md style guides; passages lose images and link addresses before the cut (both Asks); public sources 1,200 chars. The jam jar answer now gets the design right. | see git log |
| 2026-12-13 | 16 | Public graph live at danny.ayers.name/ask/graph/ (28 nodes, similar edges from the full index; graph rate limit separate). Fix: plural folding made "Transmissions" match "Transmission" equally; the exact word now outranks its singular (a fallback only). | see git log |
| 2026-12-14 | 16 | Graph edges from the whole public Archive (corpus.js): links both ways (relative ones resolved), #:hashtags and WordPress tags as dotted edges, taking turns. Registry documentsOf(facet). | see git log |
| 2026-12-14 | 16 | docs/intent.md: proposal for interest/intent as triples (dim:Interest, n-ary, proposed/accepted; rules from outline paths and attachments, then a model with evidence and a closed list, then review). Signals counted. | see git log |
| 2026-12-14 | 16 | Intent, first steps: dim:Interest vocabulary and shape; bin/intent.js rules (outline headings, context text, tags) → 943 interests on 831 bookmarks in graph:alignment/intent; bin/intent-model.js trial, 50 bookmarks via llama.cpp, all usable, for Danny to review. | see git log |
| 2026-12-14 | 16 | Intent: review queue /gnamgnam/why (Right/Wrong/all on page/Undo; owner only), IntentStore with decisions in graph:facet/gnamgnam and dim:savedFor/servesProject on accept; Ask passages carry accepted and rule reasons; intent-model --all/--write (resumable) running over 4,512. | see git log |
| 2026-12-14 | 16 | Intent model run done: 4,508 of 4,512 usable, written to graph:alignment/intent-model; with the rules 5,451 reasons on 5,339 bookmarks (64%). | see git log |
| 2026-12-14 | 16 | Intent pass 3: bin/intent-posts.js (motive sentences → model → kind of writing, project, reason; dated), 784 of 788 posts, graph:alignment/intent-posts; writing kinds and dim:writtenFor; queue from=writing; advisor To hand lists what was saved for the task's project. | see git log |
| 2026-12-14 | 16 | bin/qwen.sh stop/start/status: unload qwen4 from the GPU through the llama.cpp router (11 GB freed in 2 s, back in 11 s). | see git log |
| 2026-12-14 | 16 | llama.cpp on the LAN for peasant: docker-compose.lan.yml (LLAMACPP_LAN_ADDR), LLAMACPP_API_KEY set; bin/qwen.sh sends the key. Steps in HUMANS.md. | see git log |
| 2026-12-15 | 16 | Ask sees calendar appointments at once, owner only: ownerContext hook, calendar askMatch (day phrases, words, coming up), live from the in-memory event store. | see git log |
| 2026-12-15 | 16 | qwen4 to 256k context with a q8_0 cache (trained 1M; ~10 KB/token at q8_0: only 10 of 40 layers cache); peasant via SSH tunnel with LLAMACPP_THINKING (peasant branch llamacpp-thinking); LAN port closed again; qwen.sh status shows context. | see git log |
| 2026-12-15 | 16 | peasant on monokith: tunnel carries DIM's MCP (4110) too; a `peasant` editor account (DIM_TOKEN_PEASANT, passed in compose); songs made through valis/reaper/dim MCP from ~/peasant-songs there (outside this repo). | see git log |
| 2026-12-20 | 16 | Bookmark summaries check llama.cpp's model list first and use the offline summary when the model is unloaded or the server down, instead of the router loading qwen4 back (saves stuck for minutes after `bin/qwen.sh stop`). | see git log |
| 2026-12-22 | 16 | MCP for small contexts (peasant): `format: "text"` on dim_search and dim_context (label, link, passage; about a third of the JSON's size), and dim_search returns 10 results by default, not 30. JSON is still the default format. | not committed yet |
| 2026-12-22 | 16 | MCP `maxChars` on the reading tools (src/mcp/cut.js): search and context drop whole results, other answers stop at a heading, paragraph or line and say how much was cut. | not committed yet |
| 2026-12-22 | 16 | MCP `from` on dim_get: a cut answer ends with the number to read on from. | not committed yet |
| 2026-12-22 | 16 | dim_get reads archive pages as Markdown with title and date (Accept names Markdown first), so cuts land on headings and paragraphs; `.json` still gives JSON. | not committed yet |
| 2026-12-22 | 16 | `/farelo/projects?repository=<url>`: one repository's project and open tasks, for peasant's `/todo` (the full list is about 43,000 characters). | not committed yet |
| 2026-12-22 | 16 | MCP tools for one change each: dim_add_task, dim_move_task, dim_save_note (src/mcp/writeTools.js). dim_get gives wiki pages as Markdown with their revision. Shorter tool descriptions. The server instructions name the caller's account and role instead of always saying it is the owner. | not committed yet |
| 2026-12-22 | 16 | Project review tests given a fixed clock: they had started failing a week after their fixed dates. createFareloFacet takes `now`. | not committed yet |
| 2026-12-23 | 18 | Goals: a Trestle outline read as a `prj:helps` graph (`src/common/goals`, `graph:alignment/goals`, `docs/goals.md`); utility as a reason in What next, with its route; **Helps** on task pages; tasks of paused, someday and done projects left out of What next and the dice. Checked on live data and in Chromium at 375px, light and dark: no overflow, axe clean. 619 core tests. | this commit |
| 2026-12-23 | 18 | Suggested links: `bin/suggest-links.js` asks the local model which tasks wait on which and which projects help which; `/farelo/suggested` to accept, turn round or reject (`src/farelo/suggest`, `graph:alignment/suggested-links`). Clones rescanned (25), `deploy/dim-clones.timer` for the rest. 632 core tests. | this commit |
| 2026-12-23 | 18 | Tasks from TODO files: `/farelo/suggested/tasks` lists the open `TODO.md` items of active projects' clones, to add or wave away; the scanner reads wrapped items whole and skips "Definition of done". Archiving a project keeps the links of tasks archived before it, so a restore brings the group back; the old imported "someday" projects are archived. | this commit |
| 2026-12-23 | 13 | Backups copied to an external drive each night, after the check (`bin/backup-copy.sh`, `BACKUP_COPY_DIR`). `backups/` taken out of git and its history. | this commit |
| 2026-12-23 | 16 | Memory leak in the vector index: faiss-node 0.5.1's `toBuffer()` and `fromBuffer()` never free their copy, so each save or reload cost the size of the index (about 26 MB), in the server and in `ingest.js`. `VectorIndex` uses `write()` and `read()` instead; same file format. Embedding 8,347 bookmarks with stand-in vectors: peak 339 MB, was 1,954. | this commit |
| 2026-12-23 | 13 | `bin/feed-check.js` reads each feed waiting in the inbox once and notes its newest post or its error; Manage feeds lists those with a post in the last year first and folds the rest away. The decision on a suggested link is now `dim:linkDecision`: it had taken the feed inbox's `dim:suggestionStatus`, with other values, so store validation would have refused every feed suggestion. 643 core tests. | this commit |
| 2026-12-24 | 13 | Unsubscribe button on each item in the river, with Undo (`unsubscribe.js`; works without it too); unsubscribed feeds aren't suggested again. For many feeds: a feed removed during a poll no longer half comes back, posts past the retention age aren't stored (pruned ones used to return as unread), and feeds quiet for 30 days are asked daily. Checked in Chromium at 375px, light and dark, axe clean. 646 core tests. | this commit |
| 2026-12-27 | 13 | News dates and paging: **Older** carries on from the last item (date and id), not just its date, which skipped items sharing a date (258 of 4,154 unread could not be reached); posts a feed doesn't date take the feed's own date on the first read, else show "found". The poll timer is documented at 3 hours. 649 core tests. | this commit |
| 2026-12-31 | 16 | Basalt (Glimmer) and its Docker bridge installed as user services that start at login; they had been temporary units, lost at a reboot. Starting and stopping them is in `docs/glimmer.md`. | not committed yet |
