# TODO

## From INBOX.md

- [x] Need an easy way of deleting tasks
- [x] Understand hashtags in content - maybe use a SKOS vocab?

## From DIM's task list (Farelo, To do, #dim)

- [x] A button to create a wiki page and/or Trestle outline item from a Farelo task, linked in both directions
- [x] Allow editing of tasks (inline Edit on each board card; the task page keeps the full form)
- [x] Import bookmarks from browsers (marked "doing" in Farelo)
- [x] Make a neater Wiki landing page with recent items
- [x] Allow notes to become Todo items and vice versa (note → task: **Move to a task** on a wiki page or outline item; task → note was already the Make buttons)

Not added: three "make it easy to remove tasks" tasks, now done by the Archive button
(they can be archived in DIM).

## Graph RAG follow-ups

- [x] Intent, first steps (`docs/intent.md`): vocabulary and shape; rules → 943 interests in
      graph:alignment/intent; a model trial on 50 bookmarks → data/intent-review.md
- [x] Intent: model over all 4,512; review queue at /gnamgnam/why; accepted reasons in Ask
- [x] Intent: pass 3 (784 post reasons), the advisor's "To hand", dates on post reasons
- [ ] Intent next: "serves" edges in a private graph view; prov: runs; a "Why written"
      section on Archive post pages
- [x] `ingest.js --embed-only` used too much memory (OOM-killed at 930 MB, 2026-12-12). The cause
      was not the bookmarks' text (about 130 MB) but faiss-node: `toBuffer()` and `fromBuffer()`
      leak a copy of the index on every save and load, in the server too. Now `write()` and
      `read()`: a full run peaks at 339 MB, not 1,954 (2026-12-23)
- [ ] Judge `bin/ask.js` on 10–20 real questions; tune `RAG_CONFIG`
- [x] Hashtag edges in expansion (shared `#tags` through the links graph)
- [x] Similarity edges and community summaries, as options (`docs/rag.md`)
- [ ] Try the options on live data (`bin/communities.js`, then `bin/ask.js --similar --communities`); settle the defaults
- [x] Similarity edges as input to community detection (`bin/communities.js --similar`; judge the result on live data, see HUMANS.md)

## ELFQuake (priority project)

Added 2026-12-12. A priority project: index it more thoroughly than usual.

- [x] Get a working clone of danja/elfquake ("Exploring the potential for earthquake
      prediction", ~1.9 GB, default branch `main`, last push 2026-10-07). The copy in
      `~/github/elfquake` is empty: `master` with no commits, so the clone didn't finish.
      `git fetch origin && git checkout main` there, or clone again (check for large files / LFS first).
- [x] Make it a Farelo project (priority 1), claimed by the clone (`/farelo/projects`), so the
      advisor and Related favour it
- [x] Thorough indexing of the repo, beyond the usual clone scan: README and docs as wiki pages
      (or an Archive collection), notebooks and code comments summarised, data sources and papers
      it cites as bookmarks, its TODOs as tasks under the project. Decide what's worth keeping
      before loading (the repo is mostly data, presumably)
      Done 2026-12-12: partial clone (history, current files only); Archive collection
      `elfquake` (103: docs, code map, scripts, history); 38 cited sources bookmarked; project
      with 15 tasks from docs/next-actions.md. Left: link the key docs to the project once the
      app is rebuilt; data the collectors gathered may be on an old drive (a task)
- [x] Earlier material from the expired elfquake.org and elfquake.wordpress.com: look for
      (2026-12-13: the blog isn't gone after all: loaded from WordPress.com's API,
      `--wordpress-com`, 50 posts and pages, Archive `elfquake-blog`)
      (elfquake.org: done 2026-12-12 from the server's 2024 checkout, Archive `elfquake-org`)
      (2026-12-12: elfquake.org has one capture, the 2024 front page. The blog has ~30 posts
      2016–2023 in the Wayback Machine; `archive-load.js elfquake-blog --wayback
      elfquake.wordpress.com` is ready, but the Wayback Machine was rate-limiting this machine
      after the dead-link lookups: run it again later. 2026-12-13: still 429 for every page
      fetched from Node, though single curl requests get through; not worked around (that
      would be evading the limit). Options for Danny: wait a few days and retry, or save the
      ~50 pages from a browser into a folder, and add a way to load saved pages (not built))
      Wayback Machine snapshots (and a WordPress export, if one survives anywhere), and load
      the posts as Archive collections, tagged `elfquake`
- [ ] Links worth bookmarking from Twitter, @danja (elfquake and in general). The API is paid,
      so this needs the account's data export (X → Settings → Your account → Download an archive
      of your data; HUMANS.md). Import the tweets' links as bookmarks tagged `twitter` (and
      `elfquake` where relevant), the tweet text as context, then link-check them

## GitHub repos

- [x] Skim every repo under github.com/danja: mostly old archive material, so a light pass
      over the READMEs is enough. One short entry each in DIM (what it is, when, live or
      archived), tagged by topic; the few still alive get the clone treatment (bin/clones.js)
      Done 2026-12-12: 296 repos as bookmarks (197 own, 99 forks), the README's opening as
      context; tags `github`, `mine`/`fork`, `active` (pushed since 2025)/`old`, language and
      topic. Not yet link-checked (enrich --only-new)

- [x] Further indexing of the local clones (2026-12-12): downspout as its own collection (396
      docs and plugin READMEs, plus a catalogue of its 109 plugins from their profile.ttl);
      ten more clones in the `repos` collection (473 docs and histories). Left out: JUCE
      (third party), dim itself, and the site sources danny.ayers.name and hyperdata-static
      (thousands of pages, overlapping the blog collections: decide separately)

## Claude and other machines

Added 2026-12-12. Claude Code on this machine is connected (`claude mcp add --scope user dim
http://localhost:4110/mcp` with the write token: docs/mcp.md).

- [ ] claude.ai / Claude phone app as a DIM connector. They connect from Anthropic's servers, so
      DIM's `/mcp` needs a public https address (Tailscale Funnel, or a Cloudflare tunnel like the
      one in front of semem.tensegrity.it) and OAuth: claude.ai connectors can't send a fixed
      Bearer token. A small OAuth 2.1 server in DIM (PKCE, dynamic client registration, a consent
      page where the owner enters the write token), limited to `/mcp`. Security review first
      (docs/security.md): it puts DIM on the internet, behind that login
- [ ] Claude Desktop, if wanted: `mcp-remote` bridge in its config, same URL and token (local)
- [x] Accounts and a minimal ACL, so agents write as themselves (Claude as `claude`, not
      `owner`). Sketch: `config.json` `accounts`, each `{ id, label, token: "${DIM_TOKEN_<ID>}",
      role }`, tokens in `.env` like DIM_WRITE_TOKEN (which stays: it is `owner`). Roles:
      `owner` everything; `editor` reads and writes, no deletes, no settings or backups, no
      owner-only pages (calendar); `reader` reads only (useful with DIM_PRIVATE). Optionally a
      facet list per account. `Auth` maps a token or session to its account; `writeRoute()`
      checks the role; the change log's actor (prov:wasAssociatedWith, already there) becomes
      the account id, shown as "by claude" in history and Lately. `/mcp` takes any account's
      token. Tests: each role against a read, a write, a delete and an owner-only page.
      Done as `DIM_ACCOUNTS=claude:editor` + `DIM_TOKEN_CLAUDE` in .env (no facet lists);
      owner-only is the calendar and the journal (/day, /week)
- [ ] Connect the remote server to the system: one Ubuntu host (Linode, 139.162.251.111,
      nginx) serving hyperdata.it, strandz.it, danny.ayers.name and plugin-universe.com
      (checked 2026-12-12: all four answer over https); danny.ayers.name is the main
      live site. SSH works (`ssh linode`); the plan, and the Tailscale steps, are in
      docs/remote-server.md. To settle first: what
      "connected" means here: DIM reaching it (its sites, repos or services indexed, its
      health on a page), it reaching DIM (tools or agents there using `/mcp`), or both. Likely
      route either way: put it on the tailnet, so nothing new is public. If it should host the
      public end of the claude.ai connector, that and the item above are one job

## Goals and dependencies (docs/goals.md)

- [x] The Goals outline as a `prj:helps` graph, and utility in "What next?" (2026-12-23)
- [x] Rescan the clones (2026-12-23), with a timer to install (HUMANS.md); the jigdaw project's
      repository is now danja/jiggy
- [x] Go through the "someday" projects imported from the outline with Danny, and archive the
      ones that were only headings (show the list first)
- [x] Suggested `dependsOn` and `helps` links from task titles, notes and READMEs, to accept or
      reject at /farelo/suggested (`bin/suggest-links.js`, 2026-12-23)
- [x] Suggest tasks from the clones' TODO files, at /farelo/suggested/tasks (2026-12-23)
