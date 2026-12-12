---
layout: page
title: Tools, agents and backups
---

## Command-line tools

The tools are in `bin/`, run from the repo folder with `node bin/<name>.js`. Each has its usage at the top of the file. The ones I use most:

```sh
node bin/search.js "modular synth DIY"     # search from the terminal
node bin/enrich.js --only-new              # fetch and summarise new bookmarks
node bin/deadlinks.js --wayback            # dead links, with archived copies
node bin/related.js                        # embed everything for Related
node bin/validate.js                       # check the store against the shapes
node bin/backup.js                         # a backup now
```

And for getting stuff in: `bookmarks-import.js` (browser exports, old Delicious), `trestle-import.js` (Workflowy), `farelo-import.js` (tasks from an outline's TODO bits), `wiki-import.js` and `joplin-import.js` (pages), `news.js` (feeds, OPML), `archive-load.js` (old blogs).

The full list is in [`docs/tools.md`](https://github.com/danja/dim/blob/main/docs/tools.md). Remember to restart the server after a tool writes to the store.

Embedding everything takes hours on a CPU. The tools save as they go, so you can stop one and run it again later and it carries on.

## Agents

The running app is also an [MCP](https://modelcontextprotocol.io) server, at `/mcp`. An AI agent with the write token can search, read any page and make the same changes I can in the browser. For Claude Code:

```sh
claude mcp add --transport http dim http://localhost:4110/mcp \
  --header "Authorization: Bearer $DIM_WRITE_TOKEN"
```

Start with the `dim_endpoints` tool, which lists what's there. More in [`docs/mcp.md`](https://github.com/danja/dim/blob/main/docs/mcp.md).

## Backups

The store has things that exist nowhere else, so this matters. Three layers:

1. A snapshot every night on the same machine (`bin/backup.js`, from a systemd timer).
2. A check of that snapshot every night (`bin/restore.js latest --check`).
3. An encrypted copy somewhere else, with restic.

The first two cover mistakes, like a bad import. Only the third survives a dead disk. I learned that one the hard way.

A backup is a gzipped TriG file of every graph plus the vector indexes, so any RDF tool can read it, no DIM needed. It doesn't include `.env`, which holds the passwords. Keep that in a password manager.

Details in [`docs/backup.md`](https://github.com/danja/dim/blob/main/docs/backup.md).
