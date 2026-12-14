# Public Ask

A public "ask my notes" page, at `danny.ayers.name/ask/` (live 2026-12-13): anyone can ask, no
login. DIM answers from material that is public already, in Danny's voice
(`docs/danify.md`, condensed in `src/ask/publicVoice.js`), and links to the
posts it used.

## What it may use

- **Searches** only the Archive collections in `ASK_CONFIG.public.collections`
  (`config/preferences.js`): the blogs (danny.ayers.name, dannyayers.com,
  hyperdata.it, the ELFQuake sites) and the repositories (all checked public
  on GitHub, 2026-12-13). An item counts as public when its IRI starts with
  one of those collections' sites. Tasks, notes, bookmarks, the wiki, the
  calendar and cluster summaries are never searched, quoted or named.
  Add a collection only when everything in it may be shown to anyone: a
  private repository loaded into `repos` would become public (the `repos`
  site is all of `github.com/danja/`).
- **Answers** with local models only (`remote: false` in `ASK_PROVIDERS`), so
  a visitor's question never leaves the two machines. No history, nothing
  stored; the request log (`LOG_REQUESTS`) has the path, not the question.
- **Leaves out** items whose IRI contains one of `ASK_CONFIG.public.exclude`
  (`/docs/danify.md`: the voice guide names most projects, so it matched
  every question).
- **Reads more of each source** than the owner's Ask (1,200 characters, 6,000
  in all), with images and link addresses dropped first, for both Asks
  (`readable` in `src/common/rag/retrieve.js`): a post's point is often past
  its first paragraph.
- **One question at a time** (the model is one CPU), `maxWaiting` (2) queued,
  the rest get "busy" (503). Questions are cut at 500 characters.

## In DIM

| | |
|---|---|
| `GET /ask/public/` | the page: a form, works without JS; standalone (no tabs, no login link) |
| `POST /ask/public/` | form → the page with the answer; JSON (`Accept: application/json`, `{ q }`) → `{ answer, sources: [{ n, title, url }], by, error }` |
| `GET /ask/public/style.css` | its stylesheet (light and dark) |

It works with `DIM_PRIVATE=1` (the paths are in `PUBLIC_PATHS`). Links on the
page are relative, so it works under any prefix ending in `/`. Through the
tailnet: `https://office.tail3d2e53.ts.net/ask/public/`.

## On the server (nginx)

The site's server reaches DIM over the tailnet. Use office's tailnet address,
not its name: nginx looks names up when it starts, and if Tailscale were down
then, the whole site would fail to start.

In `/etc/nginx/conf.d/dim-ask.conf` (the `http` level):

```nginx
limit_req_zone $binary_remote_addr zone=dimask:1m rate=4r/m;
```

In `/etc/nginx/sites-enabled/danny.ayers.name.conf`, inside the `server`
block with `listen 443 ssl`:

```nginx
    location = /ask { return 301 /ask/; }
    location /ask/ {
        limit_req zone=dimask burst=3 nodelay;
        limit_req_status 429;
        client_max_body_size 4k;
        proxy_pass https://100.120.187.27/ask/public/;   # office on the tailnet
        proxy_set_header Host office.tail3d2e53.ts.net;
        proxy_ssl_server_name on;
        proxy_ssl_name office.tail3d2e53.ts.net;
        proxy_connect_timeout 5s;
        proxy_read_timeout 300s;
        proxy_intercept_errors on;
        error_page 502 503 504 /ask-asleep.html;
    }
    location = /ask-asleep.html { root /home/www/danny.ayers.name; internal; }
```

and `/home/www/danny.ayers.name/ask-asleep.html`, for when office is off:

```html
<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ask: asleep</title></head>
<body><p>The machine that answers questions is switched off or busy at the moment. Try again later.</p>
<p><a href="/">Back to the blog</a></p></body></html>
```

Then `sudo nginx -t && sudo systemctl reload nginx`. The intercept also
replaces DIM's own "busy" page (503) with this one.

Rate limit: 4 questions a minute per address, a burst of 3; more get 429.
DIM's queue is the second line of defence.

## The graph

`/ask/public/graph/` (behind nginx: `danny.ayers.name/ask/graph/`) draws the
same public material as a graph. Nodes are Archive items, coloured by
collection; edges are links between them, either way (solid), nearest by
meaning (dashed) and shared small topics or tags (dotted), each kind
switchable. Links and tags come from an index of the whole public Archive
(`src/ask/graph/corpus.js`, rebuilt every 30 minutes, under a second):
Markdown and bare links resolved against each item's address, Danny's
`#:hashtags`, and the WordPress categories and tags. A tag on more than 30
items is too general to draw; the rest take turns, rarest first. It starts
from a search (`?q=`) or, without one, from the hubs in
`ASK_CONFIG.public.graph.hubs`. A search also gets a written answer, shown
first, above the graph: a question is asked as it is, a few words as "What
have I written about …?". The page's script fetches it from the public Ask
(so the strict limit applies: never built into the graph page, whose limit
is looser); without JS it's a link to the Ask form, filled in. The answer's
sources are ringed in the graph, and added to it if they weren't there.
Clicking a node opens it in a panel and asks
for its neighbours, which join the drawing; "Ask about this" sends
"Tell me about "<title>"" to the public Ask and shows the answer there.

Without JS the page is a list: the start nodes, their neighbours, links to
the originals and an "Ask about this" link (the public Ask's form, filled
in from `?q=`). The canvas is hidden from screen readers; the list is the
accessible way in, and "Open in graph" on each item does what a click does.

| | |
|---|---|
| `GET /ask/public/graph/?q=` | the page, with the start graph as a JSON data block |
| `GET …/graph.json?q=` | the start graph: `{ query, nodes, edges }` |
| `GET …/node.json?iri=` | one node and its neighbours: `{ node, nodes, edges }`; 404 for anything not public |
| `GET …/graph.js`, `layout.js`, `pointers.js`, `graph.css` | the page's files (no library) |

A node is `{ iri, title, collection: { id, label }, date, url, snippet }`
(`url`: the original, or its Internet Archive copy for a gone site); an
edge `{ from, to, kind, label?, score? }`. No model is used: the graph needs
the indexes only (an embedding per opened node, cached), so it can take
more requests than Ask. The landing graph is kept for 10 minutes.

### nginx

The `/ask/` block allows 4 requests a minute, right for questions but too
few for clicking around a graph. Give the graph its own block, with its own
zone; nginx picks the longer prefix, so questions ("Ask about this" posts
to `/ask/`) keep the strict limit.

In `/etc/nginx/conf.d/dim-ask.conf`, beside the first zone:

```nginx
limit_req_zone $binary_remote_addr zone=dimgraph:1m rate=60r/m;
```

In the danny.ayers.name `server` block, beside `location /ask/`:

```nginx
    location /ask/graph/ {
        limit_req zone=dimgraph burst=30 nodelay;
        limit_req_status 429;
        limit_except GET { deny all; }
        proxy_pass https://100.120.187.27/ask/public/graph/;   # office on the tailnet
        proxy_set_header Host office.tail3d2e53.ts.net;
        proxy_ssl_server_name on;
        proxy_ssl_name office.tail3d2e53.ts.net;
        proxy_connect_timeout 5s;
        proxy_read_timeout 60s;
        proxy_intercept_errors on;
        error_page 502 503 504 /ask-asleep.html;
    }
```

Then `sudo nginx -t && sudo systemctl reload nginx`.
