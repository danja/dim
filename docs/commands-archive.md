# Archive — Commands and use

Writing that lives outside DIM, read only. For now: the posts of
danny.ayers.name, read from that blog's own dataset in DIM's Fuseki.
Background: `docs/plan-detail.md` (Phase 16, "Blog store").

## Where the posts come from

The blog repo (`~/github/danny.ayers.name`) is built by transmissions
(`build.sh`): `md-to-sparqlstore` loads its Markdown into the
`danny.ayers.name` dataset (`config/fuseki/assembler-blog.ttl`), in the graph
`<http://danny.ayers.name>`, one `schema:Article` per post (headline, dates,
slug, folder, the Markdown body). DIM only reads it
(`sparql/queries/archive/blog-posts.sparql`); load or reload posts with the
blog's `build.sh`. The dataset is rebuilt from the Markdown at any time, so
`bin/backup.js` leaves it out.

md-to-sparqlstore inserts without deleting, so a post loaded twice has two
bodies: DIM shows the longest. A post's date is the one its file name starts
with (`2024-05-30_fuseki-time.md`); the stored dates are the files' times,
which a fresh clone sets to the day of the clone, so a post with no date in
its name is listed as undated. Its `.md-to-sparqlstore-cache.json` skips files it has
already loaded; move it aside to load everything into an empty dataset.

## Pages

| URL | What |
|---|---|
| `/archive/` | the posts by year (`.json`: the list without bodies, and any store error) |
| `/archive/blog/<folder>/<slug>` | one post, with **On the site** and Related (`.json`, `.md`) |

## Everywhere else

- **Search** (`/find`) matches every word in a post's title or text.
- **Related:** the posts are documents in the related index; run
  `node bin/related.js` after loading them.
- **Ask** can quote them (`passage`).
- **The day view** shows a post on the day it was written.
- **Links:** a bookmark or link to a post's URL (http or https, with or
  without `.html`) resolves to it, and danny.ayers.name's domain page counts
  the posts.

## Settings

`config/config.json` → `archive.blog`: the label, the posts' IRI prefix
(`site`), the graph, and the endpoint (DIM's `SPARQL_URL_BASE`, user and
password, dataset `danny.ayers.name`). `ARCHIVE_CONFIG.cacheMinutes` in
`config/preferences.js`: how long the posts are held in memory before the
store is read again (10). A store that can't be read shows its error on
`/archive/` and `/health`; nothing else fails.
