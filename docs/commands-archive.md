# Archive — Commands and use

Writing that lives outside DIM, read only, in collections
(`config/config.json` → `archive.collections`):

| id | What | Where the posts are |
|---|---|---|
| `blog` | danny.ayers.name | that blog's own dataset, built by transmissions |
| `dannyayers` | dannyayers.com, 2003–2010 (5,530 posts) | `graph:source/dannyayers`, loaded from the old blog's store dump |
| `elfquake` | the ELFQuake repository: its docs, a code map and its commit history (103 posts) | `graph:source/elfquake`, loaded from a clone |
| `hyperdata-blog` | hyperdata.it/blog, 2023 (30 posts) | `graph:source/hyperdata-blog`, loaded from its makesite folder |

Background: `docs/plan-detail.md` (Phase 16, "Blog store").

## Old blogs: bin/archive-load.js

```sh
node bin/archive-load.js dannyayers --knobot ~/github/hyperdata-static/makesite/content/blog/main_backup-cleaner.zip
node bin/archive-load.js hyperdata-blog --makesite ~/github/hyperdata-static/makesite/content/blog
# --dry-run lists the posts without writing
```

Each run replaces the collection's graph. The collection must be in
`archive.collections` with `graph: graph:source/<id>`.

- **Knobot dump** (`src/archive/sources/knobot.js`, the old dannyayers.com
  store): posts are the `rss:item`s at `<site>YYYY/MM/DD/slug`; comments
  (`…/comment-on-…`, mostly spam) are left out, and a post recorded with and
  without a trailing slash is kept once. The day comes from the address
  (many early posts have an empty or 1970 `dc:date`). The HTML becomes
  Markdown (`src/archive/htmlToMarkdown.js`), and text that was UTF-8 read
  as Latin-1 (`Ã©` for `é`) is repaired where it decodes cleanly; 14 posts
  keep some of it. Topics aren't kept.
- **A git repository** (`--git-repo <clone>`; `src/archive/sources/gitDocs.js`,
  `gitRepoMap.js`): every Markdown file under `--docs` (default
  `README.md,docs`), titled by its first heading, dated by front matter, a
  date in its name or the commit that added it; links between them are made
  absolute, and the Archive sends them to its own pages. With `--package
  src/x`, one page per Python package: each file's docstring and its
  public functions and classes with their first docstring line. With
  `--scripts <folder>`, a list of the scripts. Always the commit history by
  month. Addresses are the forge's (`<site>blob/main/docs/x.md`). A partial
  clone is enough (`git clone --filter=blob:none`); `git log` per path needs
  no file contents.

  ```sh
  node bin/archive-load.js elfquake --git-repo ~/github/elfquake \
    --docs README.md,MISTAKES.md,docs --package src/elfquake --scripts scripts
  ```

  With `--profiles plugins` (downspout), one more page: a catalogue of the
  plugins from each `plugins/<name>/profile.ttl` (a `trn:PluginProfile`),
  grouped by role, each linked to its README:

  ```sh
  node bin/archive-load.js downspout --git-repo ~/github/downspout \
    --docs README.md,MISTAKES.md,docs,plugins --scripts scripts --profiles plugins
  ```

  `--git-repos a,b,c` puts several repositories in one collection whose
  site is the owner's (`https://github.com/danja/`): each one's README,
  `docs/` and history, at its own GitHub address. The `repos` collection is
  ten of the clones (jigdaw, jig-essentials, melogen, plugin-universe,
  reaper-mcp, sp-midi, trans-apps, transmission, transmissions, valis);
  re-run with the same list to refresh it. Paths are percent-encoded once
  (`handover-doc%20(1).md`).

  A doc's own path may end in `.md`: `/archive/elfquake/blob/main/docs/x.md`
  is its page, and `….md.md` its Markdown.
- **makesite** (`src/archive/sources/makesite.js`): `YYYY-MM-DD-slug.md`
  files with `<!-- title: … -->`; published at `<site><slug>/`.
- **A blog still on WordPress.com** (`--wordpress-com <host>`;
  `src/archive/sources/wordpressApi.js`): every published post and page,
  from WordPress.com's public API (no key, 100 a request), with categories
  and tags appended. Same post addresses as `--wayback`. Loaded this way:
  `elfquake-blog`, 50 posts and pages, 2016–2023 (2026-12-13).

  ```sh
  node bin/archive-load.js elfquake-blog --wordpress-com elfquake.wordpress.com
  ```
- **A lost WordPress blog** (`--wayback <host>`; for one that is no longer up; `src/archive/sources/wayback.js`,
  `wordpress.js`): the HTML pages the Wayback Machine holds for the host,
  each fetched as first served (no toolbar, links as they were), one every
  4 s, waiting when it answers 429 or 503. Pages are kept in
  `data/cache/wayback/<host>/`, so a re-run fetches only what's missing.
  Every `<article>` counts, on post pages and on month and "page 2"
  listings alike (posts that were never captured on their own are often
  there); the fuller copy of a post wins. A post's address is its
  permalink without the trailing slash. Tag, category and author listings
  are skipped as repeats.

  ```sh
  node bin/archive-load.js elfquake-blog --wayback elfquake.wordpress.com
  ```
- **A Postcraft site's source** (`--postcraft <folder>`;
  `src/archive/sources/postcraft.js`): the Markdown under `articles/`,
  `entries/` and `todo/` (`layouts/` and `public/` are the theme and the
  build). A page Postcraft built keeps its published address
  (`<site>home/entries/<name>.html`, when `public/home/entries/` has it);
  the rest get `<site><path>`. Dated as git docs are, when the folder is in
  git.

  ```sh
  node bin/archive-load.js elfquake-org --postcraft ~/github/elfquake-2024/elfquake.org
  ```

  elfquake.org's source came from the 2024 elfquake checkout on the server
  (`~/github/elfquake-2024`, from a bundle: 36 commits, 2024-08-03 to
  2024-09-19, no longer on GitHub; it has no remote, so nothing pushes it
  over the current repo).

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
with (`2024-05-30_fuseki-time.md`), else its stored created date (which
transmissions now takes from the file name or git, not the file's time). Its `.md-to-sparqlstore-cache.json` skips files it has
already loaded; move it aside to load everything into an empty dataset.

## Pages

| URL | What |
|---|---|
| `/archive/` | the collections, with counts, years and latest posts (`.json`) |
| `/archive/<id>/?year=YYYY` | one collection, a year at a time, newest year first (`.json`: that year's posts without bodies) |
| `/archive/<id>/<path>` | one post, with **Where it was published** and Related (`.json`, `.md`) |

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

`config/config.json` → `archive.collections`: for each, an `id` (its
pages' path), the label, the posts' IRI prefix (`site`), the graph, and the
endpoint (DIM's `SPARQL_URL_BASE`, user and password; dataset
`danny.ayers.name` for the blog, DIM's own for the others). `ARCHIVE_CONFIG.cacheMinutes` in
`config/preferences.js`: how long the posts are held in memory before the
store is read again (10). A collection whose store can't be read shows its
error on `/archive/` and `/health`; nothing else fails.

A collection whose site is gone gets `"wayback": "<date>"` (YYYY, YYYY-MM or
YYYY-MM-DD). Links to that site then go to the Internet Archive's copy: on a
post's page ("Where it was published", and links inside the post that don't
open a loaded post) the copy nearest the post's date; on the collection's
and the Archive's pages, and in the public Ask's sources, the copy nearest
the `wayback` date. Pick a date from before the domain lapsed: the newest
copy may be the next owner's page. Set for `dannyayers` (2010; the domain
now redirects to an unrelated site) and `elfquake-org` (2024; it no longer
answers), 2026-12-13.
