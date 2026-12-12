---
layout: page
title: Finding things
---

The point of having everything in one store is that you can find it all from one place.

**Search** (`/find?q=`) looks through every tab at once. For bookmarks it combines word matching with embeddings, so "modular synth DIY" finds pages that never use those exact words. Each tab's own page has a narrower search too.

**Related** is the panel at the bottom of most pages. It lists the nearest things by meaning, from any tab: a task might show a couple of bookmarks, a wiki page and an old blog post from 2005. This needs the embedding model running. If the model is slow, the page shows up without Related rather than hanging.

**Links** join any two things. On a page, the links panel lets you attach a bookmark to a task, a task to an outline item, and so on, and the other end shows it under **Used by**. Writing `[[Some page]]` in a wiki page or pasting a DIM URL does the same.

**Tags and topics.** Tags are yours: `/tags/<tag>` shows everything with that tag. Topics are worked out by DIM from page keywords, GitHub topics and arXiv categories, at `/topics/<topic>`.

**Today and this week** (`/day`, `/week`) list what happened across the tabs: tasks done, pages edited, bookmarks saved, posts written. Old archive posts turn up on their day too, which is a nice way to find out what I was going on about twenty years ago.

**Any resource**, whatever tab it's from, has a page at `/r/<type>/<slug>`. Most pages also come as `.json`, and some as `.md` or `.ttl`, by adding that to the URL.
