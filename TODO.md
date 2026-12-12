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

- [ ] Judge `bin/ask.js` on 10–20 real questions; tune `RAG_CONFIG`
- [x] Hashtag edges in expansion (shared `#tags` through the links graph)
- [x] Similarity edges and community summaries, as options (`docs/rag.md`)
- [ ] Try the options on live data (`bin/communities.js`, then `bin/ask.js --similar --communities`); settle the defaults
- [x] Similarity edges as input to community detection (`bin/communities.js --similar`; judge the result on live data, see HUMANS.md)

## ELFQuake (priority project)

Added 2026-12-12. A priority project: index it more thoroughly than usual.

- [ ] Get a working clone of danja/elfquake ("Exploring the potential for earthquake
      prediction", ~1.9 GB, default branch `main`, last push 2026-10-07). The copy in
      `~/github/elfquake` is empty: `master` with no commits, so the clone didn't finish.
      `git fetch origin && git checkout main` there, or clone again (check for large files / LFS first).
- [ ] Make it a Farelo project (priority 1), claimed by the clone (`/farelo/projects`), so the
      advisor and Related favour it
- [ ] Thorough indexing of the repo, beyond the usual clone scan: README and docs as wiki pages
      (or an Archive collection), notebooks and code comments summarised, data sources and papers
      it cites as bookmarks, its TODOs as tasks under the project. Decide what's worth keeping
      before loading (the repo is mostly data, presumably)
- [ ] Earlier material from the expired elfquake.org and elfquake.wordpress.com: look for
      Wayback Machine snapshots (and a WordPress export, if one survives anywhere), and load
      the posts as Archive collections, tagged `elfquake`
- [ ] Links worth bookmarking from Twitter, @danja (elfquake and in general). The API is paid,
      so this needs the account's data export (X → Settings → Your account → Download an archive
      of your data; HUMANS.md). Import the tweets' links as bookmarks tagged `twitter` (and
      `elfquake` where relevant), the tweet text as context, then link-check them
