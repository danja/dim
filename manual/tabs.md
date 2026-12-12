---
layout: page
title: The tabs
---

Every page has the same row of tabs along the top. Each tab is a separate part of the code with its own named graph in the store, but they link to each other freely. Most of the names are inherited from older projects of mine that got folded in.

**GnamGnam** is the bookmarks. It started with about 5,000 links from an old Workflowy outline and has picked up more since (an old Delicious export, Joplin notes). When you save a link, DIM fetches the page in the background, writes a summary and works out what kind of thing it is: a GitHub repo, an arXiv paper, a Wikipedia article and so on. It also notices when a link has died and can find a copy on the Wayback Machine.

**Trestle** is an outliner. Bullets in bullets, editable in the browser. My old Workflowy outline lives here, and an item can link to bookmarks, tasks or pages.

**Farelo** is tasks, on a Kanban board (Backlog, To do, Doing, Done). It has two ways of helping you choose what to do. One is [Getting Things Diced](https://web.archive.org/web/20230321045154/https://hyperdata.it/blog/2015/05/11/getting-things-diced/), a method I wrote up in 2015: the top eleven tasks get the numbers 2 to 12 and you roll two dice. Priority 1 sits on 7, so it comes up one roll in six. Sounds daft. It gets me moving. The other is **What next?**, which scores the ready tasks and shows its reasons ("+3.0 priority 1", "+2.6 due in 2 days"). Tell it how much time you have and where you are and it adjusts. Pick something other than its first choice and it learns a little.

Farelo also has **Projects**, which can be matched to the git clones on the machine.

**Wiki** is plain wiki pages in Markdown. `[[Title]]` links to another page, every edit is kept, and you can diff revisions.

**News** is a feed reader for RSS, Atom and JSON Feed, polled politely. An item can become a bookmark or a task in one click, and **For you** pulls out the items closest to what I've been saving.

**Blog** turns wiki pages or outline items into posts, with an Atom feed and a static export.

**Calendar** is appointments I need to remember. It's only visible when logged in.

**Archive** is old writing that lives elsewhere, read only: my current blog, danny.ayers.name, plus the old dannyayers.com (2003 to 2010, 5,530 posts) and the 2023 hyperdata.it blog. It's in DIM so search and Related can find it.

**Squirt** is the phone view. It has its own page: [On the phone](phone.html).

The command-line side of each tab is documented in the repo, `docs/commands-<tab>.md`.
