# MCP: DIM for agents

`POST /mcp` on the app (default `http://localhost:4110/mcp`) is an
[MCP](https://modelcontextprotocol.io) server over Streamable HTTP, so an agent
can do in DIM whatever the owner can do in the browser. Code: `src/mcp/`.

## Connect

Needs `DIM_WRITE_TOKEN` (the same token as the web login), sent as a Bearer token:

```sh
claude mcp add --transport http dim http://localhost:4110/mcp \
  --header "Authorization: Bearer $DIM_WRITE_TOKEN"
```

```sh
claude mcp add --transport http --scope user dim http://localhost:4110/mcp \
  --header "Authorization: Bearer $DIM_WRITE_TOKEN"
```

Any MCP client that speaks HTTP works the same way. Behind a proxy use the
`DIM_ORIGIN` address.

From another machine on the tailnet (`tailscale serve` proxies the whole app,
`/mcp` and the JSON API included; tailnet only, not public), with that
person's own account token:

```sh
claude mcp add --transport http --scope user dim https://office.tail3d2e53.ts.net/mcp \
  --header "Authorization: Bearer <their DIM_TOKEN_…>"
```

### An account of its own

Better than the owner's token: give the agent an account (docs/security.md),
so the change log says it was the agent, and it can't delete anything or see
the calendar. In `.env`:

```sh
DIM_ACCOUNTS=claude:editor
DIM_TOKEN_CLAUDE=<openssl rand -base64 24>
```

Restart DIM, then connect with `Authorization: Bearer $DIM_TOKEN_CLAUDE`
instead. A refused write comes back as the tool's error (403, with why).

## Tools

| Tool | What |
|---|---|
| `dim_endpoints` | Lists read paths and write endpoints, with body fields (`method`, `filter` narrow it, `maxChars` cuts it). Start here. |
| `dim_search` | `q`, optional `facet`, `limit` (default 10), `format`, `maxChars`: one ranked list across bookmarks, wiki, tasks, outlines, news, blog. |
| `dim_context` | `q`, optional `options`, `format`, `maxChars`: cited passages on a question (below). |
| `dim_get` | `path`, optional `maxChars`, `from`: any page or data endpoint. `.json` / `.md` forms come back as such; other pages as text, links as `label (path)`. |
| `dim_add_task` | `title`, optional `note`, `project`, `priority`, `due`, `tags`. |
| `dim_move_task` | `task`, `status` (backlog, todo, doing, blocked, done). |
| `dim_save_note` | `title`, `content`, optional `tags`: a new wiki page. With `slug` and `revision`, replaces the text of that page. |
| `dim_write` | `path`, `body`: the POST endpoint behind any form (new task, edit a page, annotate a bookmark, capture, link, subscribe, publish, delete…). |

`format: "text"` on `dim_search` and `dim_context` gives label, link and passage
per item, for agents with a small context. JSON is the default and is the one
to use when an IRI is needed, e.g. to link two things. Code: `src/mcp/compact.js`.

`maxChars` (200 or more) caps an answer from any reading tool. Search and
context leave out whole results from the end, and the text form says how many
were kept (the JSON has `omitted`). Other answers stop at a heading, paragraph or
line and end with `(cut: characters … to … of …)`. From `dim_get` that note also
gives the `from` to pass to read on, with nothing repeated or missed. That includes a `.json`
path read with `dim_get`, which is then no longer valid JSON. Code: `src/mcp/cut.js`.

The three tools after `dim_get` do one thing each, so an agent's user can allow
"add a task" without also allowing "publish a post". They use the same routes as
the forms, ignore any field they don't name, and answer in one line. A task may
be given as its id or its `/farelo/task/…` link. `dim_save_note` refuses to
overwrite a page changed since the revision given, a page that already exists when
no revision is given, and text that ends with the cut note below. Code:
`src/mcp/writeTools.js`.

On connecting, each caller is told which account it is and what that may do: only
the owner's token is told that it acts as the owner.

Wiki pages come back from `dim_get` with `Title:` and `Revision:` lines above
their Markdown; `.md` gives the text alone and `.json` every field.

Archive pages come back from `dim_get` as Markdown under their title and date,
which is easier to read and to cut. Add `.json` to the path for the IRI and the
other fields.

There is no separate agent API. Each tool makes the request a browser would,
to the same server over loopback, carrying the agent's token, so validation
(SHACL), the change log, link syncing and `DIM_PRIVATE` behave exactly as for a
person. A new route needs no MCP work for reading, and a new *write* route must
be added to `src/mcp/catalog.js`: `tests/mcp` fails until it is.

## Limits

- Stateless: one JSON-RPC message per POST, JSON replies; no sessions, SSE or
  batches. `GET /mcp` answers 405. Only tools are offered (no resources or prompts).
- Refused: a session cookie (Bearer or Basic only), a browser `Origin` that isn't
  DIM's own, and `/login`, `/logout` and `/mcp` itself as paths.
- Answers are cut at 60,000 characters.
- Writes are real, acted as the token's account. With the owner's token the
  change log can't tell an agent from the person: give agents an account.

## dim_context (graph RAG)

`dim_context { q }` calls `GET /context.json?q=`: the hybrid search (meaning +
words) gives the seeds, which are spread up to two hops along links
(`partOf`, `resource`, `related`, `mentions`) and through small shared
topics, decaying per hop and summing converging paths. The top items come
back with their text (from each facet's optional `passage(iri)` hook; outline
nodes carry their path of parent titles), the path that reached them (`via`)
and the links between them (`edges`), within a character budget. DIM
generates no answer; the caller does, citing the `href`s. Two options (similarity edges, community summaries) and every setting are in `docs/rag.md`. Tunables are
`RAG_CONFIG` in `config/preferences.js`; `bin/ask.js "question"` shows what
retrieval finds.
