---
layout: page
title: On the phone
---

Squirt (`/squirt/`) is DIM's front page for a phone. It's after an older project of mine, [squirt](https://github.com/danja/squirt). Search first, one box to capture things, and what changed lately.

The capture box works out where things go from what you type:

| You type | It becomes |
|---|---|
| `todo call Ann`, `task: ...` or `- [ ] ...` | a task in To do |
| a URL, with or without words | a bookmark, the words as its title |
| anything else | a note: a wiki page, with an entry in the Trestle outline **Inbox** |

You can also pick **Save as** yourself. Everything captured gets the tag `squirt`.

It's also installable as an app, and then it shows up in the phone's share menu, so sharing a page from the browser saves it as a bookmark. Pages you've opened can be read offline.

## Getting to it

DIM only listens on the machine it runs on. For a phone you need an https proxy in front of it, because browsers won't install an app or run its offline worker without https. The easiest is Tailscale, which keeps it to your own devices:

```sh
tailscale serve --bg 4110
```

Caddy on a public host works too. Read [`docs/security.md`](https://github.com/danja/dim/blob/main/docs/security.md) before putting it anywhere public, and set `DIM_PRIVATE=1` if you don't want reads open either.
