# The remote server

Notes and a plan, 2026-12-12. Nothing here is built yet except SSH access.

## The two machines

| | office (this one) | hyperdata (Linode) |
|---|---|---|
| Up | when Danny is working; not always | always |
| CPU, memory | 20 cores, 30 GB | 2 cores, 3.8 GB (about 1.5 GB spare) |
| Disk free | 627 GB | 11 GB of 79 (86% full) |
| Public | no: loopback, plus Tailscale (`office.tail3d2e53.ts.net`) | yes: nginx with certbot, 18 sites |
| Runs | DIM (Docker: Fuseki, llama.cpp, the app), the ELFQuake collectors | the sites (hyperdata.it, strandz.it, danny.ayers.name, plugin-universe.com, tensegrity.it, subdomains such as semem, solid, sparql, mcp), two Fuseki (Java), node services under PM2 |

Access: `ssh linode` (key `~/.ssh/id_ed25519`, made 2026-12-12; `~/.ssh/config`).
The server's host key is `SHA256:22blhSXOEpkYdaIc5hVVy9l5Vzr+Fgfoei7bPyE95Gg`.

## Tailscale on the server

Installed 2026-12-13: `hyperdata` (100.92.29.127) is on the tailnet. From
office it is relayed (DERP, London, ~100 ms), not direct: the Linode
firewall likely blocks UDP 41641; fine for backups. The address answers
http with nginx's 404: no site is set up for that name, as intended.

How it was installed (sudo asks for Danny's password):

```sh
ssh linode
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up --ssh          # prints a login link: same account as office and the phone
```

Then, in the admin console (login.tailscale.com/admin/machines), **Disable key
expiry** for `hyperdata`: a server that drops off after 180 days fails
quietly. Check with `tailscale status` on both machines. After that:

- the server is `hyperdata.tail3d2e53.ts.net` (MagicDNS: plain `hyperdata`);
- `--ssh` was a mistake for this server: the tailnet's default SSH rule is
  "check", which asks for a browser login, so an unattended job (restic at
  night) can't log in. Turn it off, so the tailnet address reaches the normal
  sshd and its key: `sudo tailscale set --ssh=false` on the server. Office then
  uses `ssh hyperdata-ts` (in `~/.ssh/config`, the same host key as `linode`);
- nothing public changes: the tailnet is a private path between the machines,
  no ports opened.

## What goes where

The rule: **what can't be fetched again later runs on the server; what is heavy
or private runs here.** Office being off must never lose data, only delay
work.

**On the server (always on, light):**

1. **ELFQuake VLF capture.** vlf.it shows only the latest spectrogram, so
   every capture missed while office is off is lost for good (as the months
   after the old machine died were). The capture loop is small: one 225 KB
   image every 30 minutes, about 4 GB a year. Move `elfquake.service` there
   (a venv with numpy and Pillow; the capture needs nothing heavier), and have
   office pull the captures (`rsync` over the tailnet, from a timer and when
   it starts). The INGV, space-weather and Japan jobs stay on office: their
   sources keep archives, so a gap is backfilled, and Japan alone wants 30 GB.
   Disk: 4 GB a year is too much for 11 GB free; prune captures on the server
   once office has them.
2. **A watchdog.** The collectors have failed silently before (2026-08-27).
   A timer on the server checks, say hourly: the newest VLF capture is under
   an hour old; office's ELFQuake files and DIM's `/health` (backups) are
   fresh when office is up. It sends a message (ntfy.sh, or mail: the server
   runs Postfix) when not. A machine can't report its own death, so
   this belongs on the one that is always up.
3. **The copy of DIM's backups off this machine.** restic over SFTP to the
   server (`RESTIC_REPOSITORY=sftp:linode:/home/danny/restic/dim` in
   `~/.config/dim/backup.env`; docs/backup.md). The store is 6 MB and restic
   deduplicates, so it fits even on 11 GB. It runs at 03:17 only if office is
   on; the timer is `Persistent`, so a missed night runs at the next start.
4. **What DIM publishes.** The blog facet exports a static site
   (`bin/blog-export.js`); rsync it to danny.ayers.name. Static files on nginx
   are as cheap as hosting gets, and readers never need office.
5. **A phone inbox, later, if wanted.** Captures from the phone (Squirt: tasks,
   notes, bookmarks) fail while office is off. A tiny append-only endpoint
   on the server, behind the tailnet, could take them and DIM drain it on
   start. First check whether Squirt's own offline queue is enough.

**On office (heavy, private, fine to be intermittent):**

- DIM itself: the store, embeddings, llama.cpp, Ask. A replica on the server
  isn't worth it: no room for the models, and 2 cores would take days to
  embed what office does in hours.
- The ELFQuake modelling, the Japan VLF catch-up, INGV and space weather.
- Link checks and enrichment (bursty; the server's IP also hosts sites, so
  better not to get it rate-limited, as office was by the Wayback Machine).

**Both ways over the tailnet:**

- The server reaching DIM (an agent or tool there using `/mcp`) works only
  while office is up; anything on the server that talks to DIM must cope
  with it being away.
- The claude.ai connector (TODO.md) needs a public https address. The server
  has nginx and certificates, so it could be the public end, proxying to
  office over the tailnet: connected only while office is up, which may be
  fine for a connector. It is still a security decision: DIM behind OAuth on
  the internet.

## Order

1. Tailscale on the server (done 2026-12-13; turn its SSH off, above).
2. restic to the server: a small step, and the backups stop being on one disk.
3. Move the VLF capture, with pruning, and office pulling the captures.
4. The watchdog.
5. Then the rest as wanted: blog publishing, the phone inbox, the connector.

Before 3: the server's disk. At 86% it is the tightest resource; find what
fills it (`sudo du -xh / --max-depth=2 | sort -h | tail`).
